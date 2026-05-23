import uuid
from fastapi import APIRouter, HTTPException, status
from backend.database import get_db
from backend.models import TenantRegister, TenantLogin, TokenResponse
from backend.auth import hash_password, verify_password, create_access_token

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(body: TenantRegister):
    tenant_id = str(uuid.uuid4())
    hashed = hash_password(body.password)
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM tenants WHERE email = ?", (body.email,)
        ).fetchone()
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email already registered",
            )
        conn.execute(
            "INSERT INTO tenants (id, name, email, password) VALUES (?, ?, ?, ?)",
            (tenant_id, body.name, body.email, hashed),
        )
        # 同时为该租户创建一条空的 exhibition 记录
        conn.execute(
            "INSERT INTO exhibitions (id, tenant_id) VALUES (?, ?)",
            (str(uuid.uuid4()), tenant_id),
        )
    token = create_access_token(tenant_id, body.email)
    return TokenResponse(access_token=token)


@router.post("/login", response_model=TokenResponse)
def login(body: TenantLogin):
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, password FROM tenants WHERE email = ?", (body.email,)
        ).fetchone()
    if not row or not verify_password(body.password, row["password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    token = create_access_token(row["id"], body.email)
    return TokenResponse(access_token=token)
