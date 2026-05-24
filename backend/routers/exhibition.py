import uuid

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from database import get_db
from models import ExhibitionUpdate, ExhibitionOut
from auth import get_current_tenant

router = APIRouter(prefix="/exhibition", tags=["exhibition"])


@router.get("", response_model=ExhibitionOut)
def get_exhibition(current: dict = Depends(get_current_tenant)):
    tenant_id = current["sub"]
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM exhibitions WHERE tenant_id = ?", (tenant_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exhibition not found")
    return ExhibitionOut(**dict(row))


@router.put("", response_model=ExhibitionOut)
def update_exhibition(body: ExhibitionUpdate, current: dict = Depends(get_current_tenant)):
    tenant_id = current["sub"]
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update")

    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    set_clause = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [tenant_id]

    with get_db() as conn:
        conn.execute(
            f"UPDATE exhibitions SET {set_clause} WHERE tenant_id = ?", values
        )
        row = conn.execute(
            "SELECT * FROM exhibitions WHERE tenant_id = ?", (tenant_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exhibition not found")
    return ExhibitionOut(**dict(row))


@router.post("", response_model=ExhibitionOut, status_code=status.HTTP_201_CREATED)
def create_exhibition(
    body: ExhibitionUpdate,
    current: dict = Depends(get_current_tenant),
):
    """创建展览信息"""
    tenant_id = current["sub"]
    exhibition_id = str(uuid.uuid4())
    with get_db() as conn:
        # 检查是否已存在展览
        existing = conn.execute(
            "SELECT id FROM exhibitions WHERE tenant_id = ?",
            (tenant_id,),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="展览已存在")

        now = datetime.now(timezone.utc).isoformat()
        # 确保字段不为None，使用空字符串作为默认值
        name = body.name or ""
        location = body.location or ""
        open_hours = body.open_hours or ""
        description = body.description or ""

        conn.execute(
            """INSERT INTO exhibitions (id, tenant_id, name, location, open_hours, description, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (exhibition_id, tenant_id, name, location, open_hours, description, now),
        )
        row = conn.execute(
            "SELECT * FROM exhibitions WHERE id = ?", (exhibition_id,)
        ).fetchone()
    return ExhibitionOut(**dict(row))
