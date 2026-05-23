import os
from fastapi import APIRouter, HTTPException, Query
from database import get_db

router = APIRouter(prefix="/realtime", tags=["realtime"])

# 豆包端到端实时语音大模型鉴权参数
VOLCENGINE_APP_ID = os.getenv("VOLCENGINE_APP_ID", "3367740905")
VOLCENGINE_ACCESS_KEY = os.getenv("VOLCENGINE_ACCESS_KEY", "mzt-mBdnmWLGB9g4peCjgCi3oRzSzA7_")
# X-Api-Resource-Id 固定值（对话服务）
VOLCENGINE_RESOURCE_ID = os.getenv("VOLCENGINE_RESOURCE_ID", "volc.speech.dialog")
# X-Api-App-Key 固定值
VOLCENGINE_APP_KEY = "PlgvMymc7f3tQnJ6"
# WebSocket 连接地址
VOLCENGINE_WS_URL = "wss://openspeech.bytedance.com/api/v3/realtime/dialogue"


def _build_system_role(exhibition: dict) -> str:
    """构建注入到豆包 dialog.system_role 的展览背景信息"""
    parts = [f"你是「{exhibition['name']}」的专属 AI 艺术导览员。"]
    if exhibition.get("location"):
        parts.append(f"展馆位于 {exhibition['location']}。")
    if exhibition.get("open_hours"):
        parts.append(f"开放时间：{exhibition['open_hours']}。")
    if exhibition.get("description"):
        parts.append(f"展馆介绍：{exhibition['description']}")
    parts.append(
        "你的职责是用生动、亲切的口语为访客介绍展品，回答关于艺术作品的问题。"
        "请避免使用「请看」「可以看到」等视觉导向表达，语言简洁易懂。"
    )
    return "\n".join(parts)


@router.get("/token")
async def get_realtime_token(tenant_id: str = Query(...)):
    """
    返回豆包端到端实时语音 WebSocket 连接所需的鉴权参数和 system_role。
    前端使用这些参数直连豆包 WebSocket，无需经过后端转发音频流。
    """
    with get_db() as conn:
        exhibition_row = conn.execute(
            "SELECT * FROM exhibitions WHERE tenant_id = ?", (tenant_id,)
        ).fetchone()

    if not exhibition_row:
        raise HTTPException(status_code=404, detail="Exhibition not found for tenant")

    exhibition = dict(exhibition_row)
    system_role = _build_system_role(exhibition)

    return {
        "ws_url": VOLCENGINE_WS_URL,
        "app_id": VOLCENGINE_APP_ID,
        "access_key": VOLCENGINE_ACCESS_KEY,
        "resource_id": VOLCENGINE_RESOURCE_ID,
        "app_key": VOLCENGINE_APP_KEY,
        "system_role": system_role,
    }
