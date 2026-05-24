import base64
import json
import os
import uuid
import httpx
from datetime import date, datetime, timezone
from fastapi import APIRouter, HTTPException, Query, BackgroundTasks
from database import get_db
from models import TicketOut, ConversationAppend, ConversationMessage

router = APIRouter(prefix="/ticket", tags=["ticket"])

AUDIO_DIR = os.getenv("AUDIO_DIR", "./audio_files")
VOLCENGINE_APP_ID = os.getenv("VOLCENGINE_APP_ID", "")
VOLCENGINE_TOKEN = os.getenv("VOLCENGINE_TOKEN", "")
VOLCENGINE_ENDPOINT_ID = os.getenv("VOLCENGINE_ENDPOINT_ID", "")
VOLCENGINE_TTS_URL = "https://openspeech.bytedance.com/api/v1/tts"


def _ensure_audio_dir():
    os.makedirs(AUDIO_DIR, exist_ok=True)


async def _generate_summary(ticket_id: str, tenant_id: str, conversation: list[dict]):
    """后台任务：调用 AI 生成摘要文本，再调用火山引擎 TTS 生成音频。"""
    # 1. 构建摘要 prompt
    history_text = "\n".join(
        f"{m['role'].upper()}: {m['content']}" for m in conversation
    )
    summary_prompt = (
        f"请根据以下艺术导览对话，用中文生成一段 200 字以内的参观回顾摘要，"
        f"突出访客感兴趣的画作和亮点：\n\n{history_text}"
    )

    # 2. 调用 Volcengine 大模型生成摘要文本
    summary_text = f"您本次参观了 {len(conversation)//2} 件画作，感谢您的到来。"  # fallback
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
                headers={
                    "Authorization": f"Bearer {VOLCENGINE_TOKEN}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": VOLCENGINE_ENDPOINT_ID,
                    "messages": [{"role": "user", "content": summary_prompt}],
                    "max_tokens": 300,
                },
            )
            if resp.status_code == 200:
                summary_text = resp.json()["choices"][0]["message"]["content"]
    except Exception:
        pass  # 使用 fallback 文本

    # 3. 调用火山引擎 TTS 生成音频
    _ensure_audio_dir()
    audio_filename = f"{ticket_id}_summary.mp3"
    audio_path = os.path.join(AUDIO_DIR, audio_filename)
    audio_url = f"/audio/{audio_filename}"

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            tts_resp = await client.post(
                VOLCENGINE_TTS_URL,
                headers={"Authorization": f"Bearer {VOLCENGINE_TOKEN}"},
                json={
                    "app": {"appid": VOLCENGINE_APP_ID, "token": VOLCENGINE_TOKEN, "cluster": "volcano_tts"},
                    "user": {"uid": ticket_id},
                    "audio": {"voice_type": "zh_female_qingxin", "encoding": "mp3", "speed_ratio": 1.0},
                    "request": {"reqid": str(uuid.uuid4()), "text": summary_text, "operation": "query"},
                },
            )
            if tts_resp.status_code == 200:
                data = tts_resp.json()
                audio_bytes = base64.b64decode(data["data"]["audio"])
                with open(audio_path, "wb") as f:
                    f.write(audio_bytes)
    except Exception:
        audio_url = None  # TTS 失败时不提供音频

    # 4. 更新数据库
    with get_db() as conn:
        conn.execute(
            "UPDATE tickets SET summary_text = ?, summary_audio = ? WHERE id = ? AND tenant_id = ?",
            (summary_text, audio_url, ticket_id, tenant_id),
        )


@router.get("/{ticket_id}", response_model=TicketOut)
async def get_ticket(
    ticket_id: str,
    tenant_id: str = Query(...),
    background_tasks: BackgroundTasks = None,
):
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM tickets WHERE id = ? AND tenant_id = ?",
            (ticket_id, tenant_id),
        ).fetchone()

    if not row:
        # 首次访问：自动创建门票记录
        today_str = date.today().isoformat()
        with get_db() as conn:
            # 先检查该ticket_id是否已被其他租户使用
            existing = conn.execute(
                "SELECT tenant_id FROM tickets WHERE id = ?", (ticket_id,)
            ).fetchone()
            if existing:
                # ticket已被其他租户使用，返回404
                raise HTTPException(
                    status_code=404,
                    detail=f"Ticket '{ticket_id}' not found for your tenant"
                )
            # 创建新ticket
            conn.execute(
                "INSERT INTO tickets (id, tenant_id, visit_date) VALUES (?, ?, ?)",
                (ticket_id, tenant_id, today_str),
            )
            row = conn.execute(
                "SELECT * FROM tickets WHERE id = ? AND tenant_id = ?",
                (ticket_id, tenant_id),
            ).fetchone()

    if not row:
        raise HTTPException(
            status_code=500,
            detail="Failed to create ticket record"
        )

    ticket = dict(row)
    visit_date = date.fromisoformat(ticket["visit_date"])
    today = date.today()

    if visit_date == today:
        # 当日票：实时对话模式
        conversation = json.loads(ticket["conversation"] or "[]")
        return TicketOut(
            id=ticket["id"],
            tenant_id=ticket["tenant_id"],
            visit_date=ticket["visit_date"],
            mode="live",
            conversation=[ConversationMessage(**m) for m in conversation],
        )
    else:
        # 过期票：摘要模式
        if not ticket["summary_audio"]:
            # 懒生成：首次访问时触发后台任务
            conversation = json.loads(ticket["conversation"] or "[]")
            background_tasks.add_task(
                _generate_summary, ticket_id, tenant_id, conversation
            )
            return TicketOut(
                id=ticket["id"],
                tenant_id=ticket["tenant_id"],
                visit_date=ticket["visit_date"],
                mode="summary",
                audio_url=None,  # 生成中，前端轮询
            )
        return TicketOut(
            id=ticket["id"],
            tenant_id=ticket["tenant_id"],
            visit_date=ticket["visit_date"],
            mode="summary",
            audio_url=ticket["summary_audio"],
        )


@router.post("/{ticket_id}/conversation", status_code=204)
def append_conversation(
    ticket_id: str,
    body: ConversationAppend,
    tenant_id: str = Query(...),
):
    """前端实时对话结束后，将完整对话历史写入数据库。"""
    with get_db() as conn:
        row = conn.execute(
            "SELECT conversation FROM tickets WHERE id = ? AND tenant_id = ?",
            (ticket_id, tenant_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Ticket not found")
        existing = json.loads(row["conversation"] or "[]")
        new_messages = [m.model_dump() for m in body.messages]
        merged = existing + new_messages
        # 限制对话历史最多 500 条消息，防止无限增长
        if len(merged) > 500:
            merged = merged[-500:]
        conn.execute(
            "UPDATE tickets SET conversation = ? WHERE id = ? AND tenant_id = ?",
            (json.dumps(merged, ensure_ascii=False), ticket_id, tenant_id),
        )
