from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from datetime import date


# ── Auth ──────────────────────────────────────────────────────────────────────

class TenantRegister(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8)


class TenantLogin(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


# ── Exhibition ────────────────────────────────────────────────────────────────

class ExhibitionUpdate(BaseModel):
    name: Optional[str] = None
    location: Optional[str] = None
    open_hours: Optional[str] = None
    description: Optional[str] = None


class ExhibitionOut(BaseModel):
    id: str
    tenant_id: str
    name: str
    location: str
    open_hours: str
    description: str
    updated_at: str


class ImageUploadResponse(BaseModel):
    url: str


# ── Artwork ───────────────────────────────────────────────────────────────────

class ArtworkCreate(BaseModel):
    id: str = Field(..., description="e.g. T-33")
    title: str
    artist: str = ""
    location: str = ""
    description: str = ""
    image_url: str = ""


class ArtworkUpdate(BaseModel):
    title: Optional[str] = None
    artist: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None


class ArtworkOut(BaseModel):
    id: str
    tenant_id: str
    title: str
    artist: str
    location: str
    description: str
    image_url: str
    created_at: str


# ── Ticket ────────────────────────────────────────────────────────────────────

class ConversationMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str
    timestamp: Optional[str] = None


class TicketOut(BaseModel):
    id: str
    tenant_id: str
    visit_date: str
    mode: str  # "live" | "summary"
    conversation: Optional[List[ConversationMessage]] = None
    audio_url: Optional[str] = None


class ConversationAppend(BaseModel):
    messages: List[ConversationMessage]


# ── RAG ───────────────────────────────────────────────────────────────────────

class RAGSearchRequest(BaseModel):
    query: str
    tenant_id: str
    n_results: int = 5


class RAGSearchResult(BaseModel):
    artwork_id: str
    title: str
    artist: str
    description: str
    score: float
