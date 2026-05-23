import os
import httpx
from fastapi import APIRouter, HTTPException, Query
from backend.database import get_db

router = APIRouter(prefix="/realtime", tags=["realtime"])

VOLCENGINE_APP_ID = os.getenv("VOLCENGINE_APP_ID", "")
VOLCENGINE_TOKEN = os.getenv("VOLCENGINE_TOKEN", "")
# 火山引擎 Realtime API token 获取端点（根据实际文档调整）
VOLCENGINE_REALTIME_TOKEN_URL = "https://openspeech.bytedance.com/api/v1/realtime/token"


def _build_system_prompt(exhibition: dict) -> str:
    return (
        f"你是「{exhibition['name']}」的专属 AI 艺术导览员。"
        f"展馆位于 {exhibition['location']}，开放时间：{exhibition['open_hours']}。"
        f"展馆介绍：{exhibition['description']}\n\n"
        "你的职责是用生动、亲切的语言为访客介绍展品，回答关于艺术作品的问题，"
        "并在访客扫描画作 NFC 时提供该画作的详细解说。"
        "请始终保持专业、热情，语言简洁易懂。"
    )


@router.get("/token")
async def get_realtime_token(tenant_id: str = Query(...)):
    """
    返回火山引擎 Realtime API 的临时 token 和 system_prompt。
    前端使用 token 直连 Realtime WebSocket，无需经过后端转发音频流。
    """
    with get_db() as conn:
        exhibition_row = conn.execute(
            "SELECT * FROM exhibitions WHERE tenant_id = ?", (tenant_id,)
        ).fetchone()

    if not exhibition_row:
        raise HTTPException(status_code=404, detail="Exhibition not found for tenant")

    exhibition = dict(exhibition_row)
    system_prompt = _build_system_prompt(exhibition)

    # 向火山引擎换取临时 token
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                VOLCENGINE_REALTIME_TOKEN_URL,
                headers={
                    "Authorization": f"Bearer {VOLCENGINE_TOKEN}",
                    "Content-Type": "application/json",
                },
                json={
                    "appid": VOLCENGINE_APP_ID,
                    "expire": 3600,  # token 有效期 1 小时
                },
            )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=502,
                    detail=f"Volcengine token API error: {resp.text}",
                )
            token_data = resp.json()
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"Failed to reach Volcengine: {exc}")

    return {
        "token": token_data.get("token", VOLCENGINE_TOKEN),  # fallback for dev
        "app_id": VOLCENGINE_APP_ID,
        "system_prompt": system_prompt,
        "expires_in": token_data.get("expire", 3600),
    }
