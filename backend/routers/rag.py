from fastapi import APIRouter, HTTPException, Query
from backend.database import get_db
from backend.models import RAGSearchRequest, RAGSearchResult, ArtworkOut, ExhibitionOut
from backend.chroma_client import search_artworks, get_artwork_embedding_doc
from typing import List

router = APIRouter(prefix="/rag", tags=["rag"])


@router.get("/artwork/{artwork_id}", response_model=ArtworkOut)
def get_artwork_context(
    artwork_id: str,
    tenant_id: str = Query(..., description="租户 ID"),
):
    """供前端 NFC 触发时获取画作完整信息，无需 JWT（公开端点）。"""
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM artworks WHERE id = ? AND tenant_id = ?",
            (artwork_id, tenant_id),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Artwork not found")
    return ArtworkOut(**dict(row))


@router.post("/search", response_model=List[RAGSearchResult])
def search(body: RAGSearchRequest):
    """语义搜索画作，返回最相关的 n 条结果。"""
    raw = search_artworks(body.tenant_id, body.query, body.n_results)
    results = []
    for item in raw:
        meta = item["metadata"]
        results.append(
            RAGSearchResult(
                artwork_id=item["artwork_id"],
                title=meta.get("title", ""),
                artist=meta.get("artist", ""),
                description=item["document"],
                score=1.0 - item["distance"],  # cosine distance → similarity
            )
        )
    return results


@router.get("/exhibition/{tenant_id}", response_model=ExhibitionOut)
def get_exhibition_public(tenant_id: str):
    """公开获取展览信息，供 Realtime token 构建 system prompt 使用。"""
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM exhibitions WHERE tenant_id = ?", (tenant_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Exhibition not found")
    return ExhibitionOut(**dict(row))
