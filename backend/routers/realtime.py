import os
import asyncio
import json
import logging
from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from database import get_db
import httpx

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/realtime", tags=["realtime"])

# 豆包端到端实时语音大模型鉴权参数
VOLCENGINE_APP_ID = os.getenv("VOLCENGINE_APP_ID", "3367740905")
VOLCENGINE_ACCESS_KEY = os.getenv("VOLCENGINE_ACCESS_KEY", "mzt-mBdnmWLGB9g4peCjgCi3oRzSzA7_")
VOLCENGINE_RESOURCE_ID = os.getenv("VOLCENGINE_RESOURCE_ID", "volc.speech.dialog")
VOLCENGINE_APP_KEY = os.getenv("VOLCENGINE_APP_KEY", "PlgvMymc7f3tQnJ6")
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
    parts.append(
        "对话开始时，你必须主动发起第一句话，不要等待访客先开口。"
        "先用1-2句话介绍本次展览的基本信息（名称、地点、开放时间），"
        "然后提出1-2个引导性问题，邀请访客开始探索。"
    )
    return "\n".join(parts)


@router.get("/token")
async def get_realtime_token(tenant_id: str = Query(...)):
    """
    返回豆包端到端实时语音连接所需的 system_role。
    前端通过 /realtime/ws WebSocket 代理连接，无需直接连豆包。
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
        "system_role": system_role,
    }


@router.websocket("/ws")
async def websocket_proxy(websocket: WebSocket):
    """
    WebSocket 代理：前端连接此端点，后端透传到豆包实时语音服务。
    这样鉴权 header 由后端注入，绕过浏览器 WebSocket 不支持自定义 header 的限制。
    """
    await websocket.accept()
    tenant_id = websocket.query_params.get("tenant_id")
    if not tenant_id:
        await websocket.close(code=4001, reason="missing tenant_id")
        return

    # 查询展览信息构建 system_role
    with get_db() as conn:
        exhibition_row = conn.execute(
            "SELECT * FROM exhibitions WHERE tenant_id = ?", (tenant_id,)
        ).fetchone()
    if not exhibition_row:
        await websocket.close(code=4004, reason="exhibition not found")
        return

    exhibition = dict(exhibition_row)
    system_role = _build_system_role(exhibition)

    # 连接豆包 WebSocket，通过 HTTP header 鉴权
    try:
        import websockets
        upstream_headers = {
            "X-Api-App-ID": VOLCENGINE_APP_ID,
            "X-Api-Access-Key": VOLCENGINE_ACCESS_KEY,
            "X-Api-Resource-Id": VOLCENGINE_RESOURCE_ID,
            "X-Api-App-Key": VOLCENGINE_APP_KEY,
        }
        upstream = await websockets.connect(
            VOLCENGINE_WS_URL,
            additional_headers=upstream_headers,
        )
    except Exception as e:
        logger.error(f"Upstream connect failed: {type(e).__name__}: {e}")
        await websocket.close(code=4002, reason=f"upstream connect failed: {e}")
        return

    # 双向透传 + 注入 system_role
    async def client_to_upstream():
        """前端 → 豆包"""
        try:
            while True:
                data = await websocket.receive_bytes()
                await upstream.send(data)
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            await upstream.close()

    async def upstream_to_client():
        """豆包 → 前端"""
        try:
            async for message in upstream:
                if isinstance(message, bytes):
                    # DEBUG: print event id from binary frame
                    if len(message) >= 8:
                        import struct
                        event_id = struct.unpack(">I", message[4:8])[0]
                        print(f"[DEBUG] upstream event_id={event_id} len={len(message)}")
                    await websocket.send_bytes(message)
                else:
                    print(f"[DEBUG] upstream text: {message[:100]}")
                    await websocket.send_text(message)
        except Exception:
            pass
        finally:
            try:
                await websocket.close()
            except Exception:
                pass

    # 在首次前端消息到达前，先注入 StartConnection + StartSession
    # 等待前端的第一条消息（StartConnection），透传后注入 StartSession
    try:
        # 读取前端的 StartConnection 并透传
        print("[DEBUG] waiting for first message from client...")
        first_msg = await websocket.receive_bytes()
        print(f"[DEBUG] got first message: {len(first_msg)} bytes, sending to upstream...")
        await upstream.send(first_msg)
        print("[DEBUG] sent to upstream, building StartSession...")

        # 自动注入 StartSession (event=100)
        session_id = _generate_session_id()
        start_session_frame = _build_start_session_frame(session_id, system_role)
        await upstream.send(start_session_frame)
        print(f"[DEBUG] StartSession sent, session_id={session_id}")

        # 通知前端 session_id（通过特殊文本消息）
        await websocket.send_text(json.dumps({"type": "session_info", "session_id": session_id}))
        print("[DEBUG] session_info sent to client, starting relay...")

        # 启动双向透传
        t1 = asyncio.create_task(client_to_upstream())
        t2 = asyncio.create_task(upstream_to_client())
        done, pending = await asyncio.wait(
            [t1, t2], return_when=asyncio.FIRST_COMPLETED
        )
        for t in pending:
            t.cancel()
    except WebSocketDisconnect:
        pass  # 前端正常/异常断开，不记录错误
    except Exception as e:
        logger.error(f"Proxy error: {type(e).__name__}: {e}")
    finally:
        try:
            await upstream.close()
        except Exception:
            pass
        try:
            await websocket.close()
        except Exception:
            pass


def _generate_session_id() -> str:
    import uuid
    return uuid.uuid4().hex[:16]


def _build_start_session_frame(session_id: str, system_role: str) -> bytes:
    """构造 StartSession (event=100) 二进制帧"""
    payload = {
        "dialog": {
            "system_role": system_role,
            "speaking_style": "你说话亲切自然，像一位博学的艺术导览员。",
            "extra": {
                "model": "1.2.1.1",
            },
        },
        "tts": {
            "speaker": "zh_female_vv_jupiter_bigtts",
        },
        "asr": {
            "audio_info": {
                "format": "pcm",
                "sample_rate": 16000,
                "channel": 1,
            },
        },
    }
    payload_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    session_id_bytes = session_id.encode("utf-8")

    # optional: event(4B) + session_id_size(4B) + session_id(NB)
    optional_size = 4 + 4 + len(session_id_bytes)
    total_size = 4 + optional_size + 4 + len(payload_bytes)

    buf = bytearray(total_size)
    offset = 0

    # header (4 bytes)
    buf[offset] = 0x11  # version=1, header_size=1
    buf[offset + 1] = 0x14  # message_type=0001(full-client), flags=0100(has_event)
    buf[offset + 2] = 0x10  # serialization=0001(JSON), compression=0000(none)
    buf[offset + 3] = 0x00
    offset += 4

    # event id = 100 (big-endian)
    buf[offset] = 0
    buf[offset + 1] = 0
    buf[offset + 2] = 0
    buf[offset + 3] = 100
    offset += 4

    # session id size (big-endian)
    sid_len = len(session_id_bytes)
    buf[offset] = (sid_len >> 24) & 0xFF
    buf[offset + 1] = (sid_len >> 16) & 0xFF
    buf[offset + 2] = (sid_len >> 8) & 0xFF
    buf[offset + 3] = sid_len & 0xFF
    offset += 4

    # session id bytes
    buf[offset:offset + len(session_id_bytes)] = session_id_bytes
    offset += len(session_id_bytes)

    # payload size (big-endian)
    pl_len = len(payload_bytes)
    buf[offset] = (pl_len >> 24) & 0xFF
    buf[offset + 1] = (pl_len >> 16) & 0xFF
    buf[offset + 2] = (pl_len >> 8) & 0xFF
    buf[offset + 3] = pl_len & 0xFF
    offset += 4

    # payload bytes
    buf[offset:offset + len(payload_bytes)] = payload_bytes

    return bytes(buf)
