import csv
import io
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from database import get_db
from models import ArtworkCreate, ArtworkUpdate, ArtworkOut, ImageUploadResponse
from auth import get_current_tenant
from chroma_client import add_artwork_embedding, delete_artwork_embedding

router = APIRouter(prefix="/artworks", tags=["artworks"])

UPLOAD_DIR = Path("uploads/images")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def _embed_text(artwork: dict) -> str:
    return f"{artwork['title']} {artwork['artist']} {artwork['description']}"


def _upsert_embedding(artwork: dict):
    add_artwork_embedding(
        tenant_id=artwork["tenant_id"],
        artwork_id=artwork["id"],
        text=_embed_text(artwork),
        metadata={
            "title": artwork["title"],
            "artist": artwork["artist"],
            "location": artwork["location"],
            "image_url": artwork["image_url"],
        },
    )


@router.get("", response_model=List[ArtworkOut])
def list_artworks(current: dict = Depends(get_current_tenant)):
    tenant_id = current["sub"]
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM artworks WHERE tenant_id = ? ORDER BY created_at DESC",
            (tenant_id,),
        ).fetchall()
    return [ArtworkOut(**dict(r)) for r in rows]


@router.post("", response_model=ArtworkOut, status_code=status.HTTP_201_CREATED)
def create_artwork(body: ArtworkCreate, current: dict = Depends(get_current_tenant)):
    tenant_id = current["sub"]
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM artworks WHERE id = ? AND tenant_id = ?",
            (body.id, tenant_id),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="Artwork ID already exists")
        conn.execute(
            """INSERT INTO artworks (id, tenant_id, title, artist, location, description, image_url)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (body.id, tenant_id, body.title, body.artist, body.location, body.description, body.image_url),
        )
        row = conn.execute(
            "SELECT * FROM artworks WHERE id = ? AND tenant_id = ?", (body.id, tenant_id)
        ).fetchone()
    artwork = dict(row)
    _upsert_embedding(artwork)
    return ArtworkOut(**artwork)


@router.put("/{artwork_id}", response_model=ArtworkOut)
def update_artwork(
    artwork_id: str,
    body: ArtworkUpdate,
    current: dict = Depends(get_current_tenant),
):
    tenant_id = current["sub"]
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields to update")
    set_clause = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [artwork_id, tenant_id]
    with get_db() as conn:
        conn.execute(
            f"UPDATE artworks SET {set_clause} WHERE id = ? AND tenant_id = ?", values
        )
        row = conn.execute(
            "SELECT * FROM artworks WHERE id = ? AND tenant_id = ?", (artwork_id, tenant_id)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Artwork not found")
    artwork = dict(row)
    _upsert_embedding(artwork)
    return ArtworkOut(**artwork)


@router.delete("/{artwork_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_artwork(artwork_id: str, current: dict = Depends(get_current_tenant)):
    tenant_id = current["sub"]
    with get_db() as conn:
        row = conn.execute(
            "SELECT id FROM artworks WHERE id = ? AND tenant_id = ?", (artwork_id, tenant_id)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Artwork not found")
        conn.execute(
            "DELETE FROM artworks WHERE id = ? AND tenant_id = ?", (artwork_id, tenant_id)
        )
    delete_artwork_embedding(tenant_id, artwork_id)


@router.post("/import", status_code=status.HTTP_201_CREATED)
def import_artworks(
    file: UploadFile = File(...),
    current: dict = Depends(get_current_tenant),
):
    """批量导入画作，接受 CSV 文件，列：id,title,artist,location,description,image_url"""
    tenant_id = current["sub"]

    # Fix 1: Check file size limit
    MAX_CSV_SIZE = 10 * 1024 * 1024  # 10MB
    if file.size and file.size > MAX_CSV_SIZE:
        raise HTTPException(status_code=413, detail="File too large (max 10MB)")

    # Fix 2: Handle encoding errors
    try:
        content = file.file.read().decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be UTF-8 encoded")

    reader = csv.DictReader(io.StringIO(content))
    required_cols = {"id", "title"}
    if not required_cols.issubset(set(reader.fieldnames or [])):
        raise HTTPException(status_code=400, detail="CSV must have columns: id, title")

    imported = 0
    with get_db() as conn:
        for row in reader:
            artwork_id = row["id"].strip()
            if not artwork_id:
                continue

            # Fix 3: Tenant isolation in upsert - explicit check-then-insert-or-update
            existing = conn.execute(
                "SELECT id FROM artworks WHERE id = ? AND tenant_id = ?",
                (artwork_id, tenant_id),
            ).fetchone()
            if existing:
                conn.execute(
                    """UPDATE artworks SET title=?, artist=?, location=?, description=?, image_url=?
                       WHERE id = ? AND tenant_id = ?""",
                    (
                        row.get("title", "").strip(),
                        row.get("artist", "").strip(),
                        row.get("location", "").strip(),
                        row.get("description", "").strip(),
                        row.get("image_url", "").strip(),
                        artwork_id, tenant_id,
                    ),
                )
            else:
                conn.execute(
                    """INSERT INTO artworks (id, tenant_id, title, artist, location, description, image_url)
                       VALUES (?, ?, ?, ?, ?, ?, ?)""",
                    (
                        artwork_id, tenant_id,
                        row.get("title", "").strip(),
                        row.get("artist", "").strip(),
                        row.get("location", "").strip(),
                        row.get("description", "").strip(),
                        row.get("image_url", "").strip(),
                    ),
                )
            imported += 1
        rows = conn.execute(
            "SELECT * FROM artworks WHERE tenant_id = ?", (tenant_id,)
        ).fetchall()

    for r in rows:
        _upsert_embedding(dict(r))

    return {"imported": imported}


@router.post("/upload-image", response_model=ImageUploadResponse)
def upload_image(
    file: UploadFile = File(...),
    current: dict = Depends(get_current_tenant),
):
    """上传图片文件"""
    from models import ImageUploadResponse

    tenant_id = current["sub"]

    # 验证文件类型
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="仅支持图片文件")

    # 文件大小限制 (5MB)
    MAX_IMAGE_SIZE = 5 * 1024 * 1024
    contents = file.file.read()
    if len(contents) > MAX_IMAGE_SIZE:
        raise HTTPException(status_code=413, detail="图片过大 (最大5MB)")

    # 生成唯一文件名
    ext = os.path.splitext(file.filename)[1] or '.jpg'
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    filename = f"{tenant_id}_{timestamp}{ext}"
    filepath = UPLOAD_DIR / filename

    # 保存文件
    with open(filepath, "wb") as f:
        f.write(contents)

    # 返回访问URL
    return ImageUploadResponse(url=f"/api/uploads/images/{filename}")
