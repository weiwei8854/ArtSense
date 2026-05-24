# ArtSense - AI 艺术导览系统

ArtSense 是一个基于 AI 语音对话的艺术导览系统，让参观者通过 NFC 标签与画作互动，获得实时的 AI 语音讲解体验。

## 系统架构

```
┌─────────────┐     NFC 扫描      ┌──────────────┐    BroadcastChannel    ┌──────────────┐
│  NFC 标签     │ ──────────────→  │  NfcRelay    │ ──────────────────→   │  ChatPage    │
│  (门票/画作)  │                   │  (中转页面)   │   + localStorage      │  (语音对话)   │
└─────────────┘                    └──────────────┘                       └──────┬───────┘
                                                                                │
                                          WebSocket (二进制协议)                  │ HTTP API
                                                                                ↓
                                          ┌──────────────┐                       │
                                          │  豆包实时语音  │                       │
                                          │  (火山引擎)    │                       │
                                          └──────────────┘                       │
                                                                                ↓
                                          ┌──────────────────────────────────────────┐
                                          │            FastAPI 后端                    │
                                          │  ┌─────────┐ ┌─────────┐ ┌──────────┐  │
                                          │  │  Auth   │ │Exhibition│ │ Artwork  │  │
                                          │  └─────────┘ └─────────┘ └──────────┘  │
                                          │  ┌─────────┐ ┌─────────┐ ┌──────────┐  │
                                          │  │  RAG    │ │ Ticket  │ │ Realtime │  │
                                          │  └─────────┘ └─────────┘ └──────────┘  │
                                          │              SQLite + ChromaDB           │
                                          └──────────────────────────────────────────┘
```

## 核心功能

- **NFC 门票入场**：参观者扫描门票 NFC 标签，自动进入实时语音导览模式
- **NFC 画作互动**：导览中扫描画作 NFC 标签，AI 即时切换讲解对应画作
- **实时语音对话**：基于豆包端到端实时语音大模型，支持自然语言交互
- **TTS 语音合成**：AI 回复自动转为语音播放，支持打断
- **参观回顾**：离场后再次扫描门票，收听 AI 生成的参观摘要音频
- **多租户管理**：每个展馆独立管理展览信息、画作数据和 NFC 标签
- **RAG 语义搜索**：基于 ChromaDB 的画作语义搜索，为 AI 提供画作知识库
- **管理后台**：展览信息配置、画作 CRUD、CSV 批量导入、图片上传

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 19 + TypeScript + Vite |
| 后端 | FastAPI (Python) |
| 数据库 | SQLite (业务数据) + ChromaDB (向量检索) |
| AI 语音 | 豆包端到端实时语音大模型 (火山引擎) |
| 鉴权 | JWT + bcrypt |
| 外网穿透 | ngrok (开发环境) |

## 项目结构

```
artsense/
├── backend/
│   ├── main.py              # FastAPI 入口，CORS 配置
│   ├── database.py           # SQLite 连接管理
│   ├── auth.py               # JWT 鉴权
│   ├── models.py             # Pydantic 模型
│   ├── chroma_client.py      # ChromaDB 向量检索
│   ├── routers/
│   │   ├── auth.py           # 注册/登录
│   │   ├── exhibition.py     # 展览信息 CRUD
│   │   ├── artwork.py        # 画作 CRUD + 图片上传 + CSV 导入
│   │   ├── rag.py            # 语义搜索 + 画作查询
│   │   ├── ticket.py         # 门票验证 + 对话保存 + 摘要生成
│   │   └── realtime.py       # WebSocket 语音代理 + 豆包协议转发
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── App.tsx           # 路由配置
│   │   ├── main.tsx          # 入口
│   │   ├── api/client.ts     # API 客户端 (axios)
│   │   ├── pages/
│   │   │   ├── ChatPage.tsx       # 语音导览主页
│   │   │   ├── NfcRelay.tsx       # NFC 中转页 (BroadcastChannel)
│   │   │   ├── TicketRouter.tsx   # 门票 NFC 入口
│   │   │   ├── AdminPage.tsx      # 管理后台
│   │   │   └── ArtworksTab.tsx    # 画作管理标签页
│   │   └── components/
│   │       ├── Waveform.tsx       # 音频波形动画
│   │       └── ArtworkToast.tsx   # 画作信息浮层
│   └── package.json
└── README.md
```

## 快速开始

### 1. 环境准备

```bash
# 后端
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 前端
cd frontend
npm install
```

### 2. 配置环境变量

```bash
# backend/.env
VOLCENGINE_APP_ID=你的火山引擎APP_ID
VOLCENGINE_ACCESS_KEY=你的火山引擎ACCESS_KEY
VOLCENGINE_APP_KEY=你的火山引擎APP_KEY
VOLCENGINE_TOKEN=你的火山引擎TOKEN
VOLCENGINE_ENDPOINT_ID=你的火山引擎ENDPOINT_ID
VOLCENGINE_RESOURCE_ID=volc.speech.dialog
JWT_SECRET=你的JWT密钥
```

```bash
# frontend/.env.development
VITE_API_BASE_URL=http://localhost:8000
```

### 3. 启动服务

```bash
# 后端 (端口 8000)
cd backend
uvicorn main:app --reload --port 8000

# 前端 (端口 5173)
cd frontend
npm run dev
```

### 4. NFC 标签配置

**门票 NFC URL 格式：**
```
https://你的域名/ticket?id=TICKET_ID&tenant_id=YOUR_TENANT_ID
```

**画作 NFC URL 格式：**
```
https://你的域名/nfc-relay?artwork_id=ARTWORK_ID&tenant_id=YOUR_TENANT_ID
```

租户 ID 在管理后台登录后可见。

## 主要流程

### 门票入场流程

1. 参观者扫描门票 NFC → 手机打开 `/ticket?id=xxx&tenant_id=xxx`
2. 后端验证门票，返回当日票（live 模式）或过期票（summary 模式）
3. 前端自动跳转到 ChatPage 语音导览页面
4. WebSocket 连接豆包实时语音服务，AI 主动开始导览

### 画作互动流程

1. 导览中参观者扫描画作 NFC → 手机新标签页打开 `/nfc-relay?artwork_id=xxx&tenant_id=xxx`
2. NfcRelay 通过 BroadcastChannel + localStorage 双通道向 ChatPage 发送画作信息
3. ChatPage 收到消息后：打断当前 AI 语音 → 获取画作详情 → 注入上下文到 AI 对话
4. AI 自动开始介绍新画作

### 参观回顾流程

1. 参观者离场后再次扫描门票 NFC
2. 后端判断为过期票，触发后台任务：AI 生成摘要文本 → TTS 生成音频
3. 前端轮询等待音频生成完成，播放参观回顾

## License

MIT