import os
import chromadb
from chromadb.config import Settings

CHROMA_PATH = os.getenv("CHROMA_PATH", "./chroma_data")

_client: chromadb.ClientAPI | None = None


def get_chroma_client() -> chromadb.ClientAPI:
    global _client
    if _client is None:
        _client = chromadb.PersistentClient(
            path=CHROMA_PATH,
            settings=Settings(anonymized_telemetry=False),
        )
    return _client


def _collection_name(tenant_id: str) -> str:
    safe = tenant_id.replace("-", "_")
    return f"artworks_{safe}"


def add_artwork_embedding(tenant_id: str, artwork_id: str, text: str, metadata: dict):
    """将画作描述文本写入 Chroma，text = title + artist + description 拼接。"""
    client = get_chroma_client()
    col = client.get_or_create_collection(
        name=_collection_name(tenant_id),
        metadata={"hnsw:space": "cosine"},
    )
    col.upsert(
        ids=[artwork_id],
        documents=[text],
        metadatas=[metadata],
    )


def delete_artwork_embedding(tenant_id: str, artwork_id: str):
    client = get_chroma_client()
    col = client.get_or_create_collection(name=_collection_name(tenant_id))
    col.delete(ids=[artwork_id])


def search_artworks(tenant_id: str, query: str, n_results: int = 5) -> list[dict]:
    """返回最相关的画作列表，每项含 artwork_id, distance, metadata。"""
    client = get_chroma_client()
    col = client.get_or_create_collection(name=_collection_name(tenant_id))
    if col.count() == 0:
        return []
    results = col.query(
        query_texts=[query],
        n_results=min(n_results, col.count()),
        include=["metadatas", "distances", "documents"],
    )
    output = []
    for i, artwork_id in enumerate(results["ids"][0]):
        output.append({
            "artwork_id": artwork_id,
            "distance": results["distances"][0][i],
            "metadata": results["metadatas"][0][i],
            "document": results["documents"][0][i],
        })
    return output


def get_artwork_embedding_doc(tenant_id: str, artwork_id: str) -> str | None:
    """获取单个画作的 embedding 文档文本。"""
    client = get_chroma_client()
    col = client.get_or_create_collection(name=_collection_name(tenant_id))
    result = col.get(ids=[artwork_id], include=["documents"])
    if result["ids"]:
        return result["documents"][0]
    return None
