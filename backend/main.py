import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv

load_dotenv()

from database import create_tables
from routers import auth, exhibition, artwork, rag, ticket, realtime

AUDIO_DIR = os.getenv("AUDIO_DIR", "./audio_files")

cors_origins_raw = os.getenv("CORS_ORIGINS", "*")
cors_origins = [o.strip() for o in cors_origins_raw.split(",")] if cors_origins_raw != "*" else ["*"]


@asynccontextmanager
async def lifespan(app: FastAPI):
    # 启动时初始化数据库表和音频目录
    create_tables()
    os.makedirs(AUDIO_DIR, exist_ok=True)
    yield


app = FastAPI(
    title="ArtSense API",
    version="1.0.0",
    description="艺术导览系统后端 API",
    lifespan=lifespan,
)

# CORS：通过 CORS_ORIGINS 环境变量控制允许的来源，生产环境应设置为前端域名
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册所有路由
app.include_router(auth.router)
app.include_router(exhibition.router)
app.include_router(artwork.router)
app.include_router(rag.router)
app.include_router(ticket.router)
app.include_router(realtime.router)

# 静态文件服务：音频摘要文件
app.mount("/audio", StaticFiles(directory=AUDIO_DIR), name="audio")
# 静态文件服务：图片上传文件
app.mount("/api/uploads", StaticFiles(directory="uploads"), name="uploads")


@app.get("/health")
def health():
    return {"status": "ok", "service": "artsense-api"}
