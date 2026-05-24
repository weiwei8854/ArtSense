# 测试管理系统UI修复实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目标:** 修复测试管理系统中发现的6个UI问题，包括错误处理、按钮样式、标签文字和图片上传功能

**架构:** 分三个阶段实施：第一阶段快速UI修复（低风险），第二阶段展览信息处理（中风险），第三阶段图片上传功能（高风险）

**技术栈:** React + TypeScript (前端), FastAPI + SQLite (后端), Axios (HTTP客户端)

---

## 文件结构

**修改的文件:**
- `frontend/src/pages/ArtworksTab.tsx` - 画作管理页面（按钮样式、RAG标签、图片上传）
- `frontend/src/pages/AdminPage.tsx` - 管理页面（展览信息错误处理）
- `frontend/src/api/client.ts` - API客户端（添加创建展览API）
- `backend/routers/exhibition.py` - 展览API路由（添加创建端点）
- `backend/routers/artwork.py` - 画作API路由（图片上传端点）
- `backend/main.py` - 主应用（静态文件服务）
- `backend/models.py` - 数据模型（图片上传响应模型）

**创建的文件:**
- `backend/uploads/images/` - 图片上传目录（运行时创建）

---

## 第一阶段：快速UI修复（低风险）

### Task 1: 修改导入按钮文字和样式

**文件:**
- 修改: `frontend/src/pages/ArtworksTab.tsx:124-127`

- [ ] **步骤1: 添加btnSecondary样式**

找到文件开头的`styles`常量定义（第5-20行），在`btnLogout`样式后添加：

```typescript
const styles: Record<string, React.CSSProperties> = {
  // ... 现有样式
  btnLogout: {
    padding: "0.4rem 1rem", background: "none", border: "1px solid #ccc",
    borderRadius: "4px", cursor: "pointer", color: "#666", fontSize: "0.85rem",
  },
  btnSecondary: {
    padding: "0.7rem 1.5rem", background: "#fff", color: "#c9a96e",
    border: "1px solid #c9a96e", borderRadius: "6px", cursor: "pointer",
    fontSize: "0.95rem", marginTop: "0.5rem",
  },
};
```

- [ ] **步骤2: 替换导入按钮**

找到第124-127行的导入按钮代码，替换为：

```typescript
<button
  onClick={() => document.getElementById('import-file-input')?.click()}
  style={styles.btnSecondary}
>
  导入
</button>
<input
  id="import-file-input"
  type="file"
  accept=".csv,.xlsx"
  onChange={handleImport}
  style={{ display: "none" }}
/>
```

- [ ] **步骤3: 测试按钮显示**

运行: `npm run dev`
预期: 打开管理端，切换到"画作管理"页签，看到"导入"按钮文字，高度与"新增"按钮一致

- [ ] **步骤4: 提交**

```bash
cd /Users/weiwei/hackson/artsense
git add frontend/src/pages/ArtworksTab.tsx
git commit -m "fix: 修改导入按钮文字为'导入'并统一样式高度"
```

---

### Task 2: 移除RAG语义搜索标签

**文件:**
- 修改: `frontend/src/pages/ArtworksTab.tsx:184`

- [ ] **步骤1: 修改画作介绍标签**

找到第184行的标签，将文字从"画作介绍（用于 RAG 语义搜索）"改为"画作介绍"：

```typescript
<label style={styles.label}>画作介绍</label>
```

- [ ] **步骤2: 测试标签显示**

运行: `npm run dev`
预期: 选择一幅画作，看到"画作介绍"标签，不包含括号内容

- [ ] **步骤3: 提交**

```bash
git add frontend/src/pages/ArtworksTab.tsx
git commit -m "fix: 移除画作介绍标签中的RAG技术细节"
```

---

### Task 3: 统一删除和保存按钮高度

**文件:**
- 修改: `frontend/src/pages/ArtworksTab.tsx:201-209`

- [ ] **步骤1: 添加统一按钮样式**

在`styles`常量定义中添加新的按钮样式（在`btnSecondary`后）：

```typescript
const styles: Record<string, React.CSSProperties> = {
  // ... 现有样式
  btnSecondary: {
    padding: "0.7rem 1.5rem", background: "#fff", color: "#c9a96e",
    border: "1px solid #c9a96e", borderRadius: "6px", cursor: "pointer",
    fontSize: "0.95rem", marginTop: "0.5rem",
  },
  btnAction: {
    padding: "0.7rem 2rem", background: "#c9a96e", color: "#fff",
    border: "none", borderRadius: "6px", cursor: "pointer", fontSize: "0.95rem",
    marginTop: "0.5rem",
  },
  btnDanger: {
    padding: "0.7rem 2rem", background: "#c62828", color: "#fff",
    border: "none", borderRadius: "6px", cursor: "pointer", fontSize: "0.95rem",
    marginTop: "0.5rem",
  },
};
```

- [ ] **步骤2: 修改保存和删除按钮**

找到第201-209行的按钮代码，替换为：

```typescript
<div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
  <button type="submit" disabled={saving} style={styles.btnAction}>
    {saving ? "保存中..." : "保存"}
  </button>
  {!isNew && (
    <button type="button" onClick={handleDelete} style={styles.btnDanger}>
      删除
    </button>
  )}
</div>
```

- [ ] **步骤3: 测试按钮高度**

运行: `npm run dev`
预期: 编辑一幅画作，"保存"和"删除"按钮高度一致

- [ ] **步骤4: 提交**

```bash
git add frontend/src/pages/ArtworksTab.tsx
git commit -m "fix: 统一保存和删除按钮样式高度"
```

---

## 第二阶段：展览信息处理（中风险）

### Task 4: 添加后端创建展览API端点

**文件:**
- 修改: `backend/routers/exhibition.py:22-43`

- [ ] **步骤1: 添加创建展览端点**

在`update_exhibition`函数后，文件末尾（第43行后）添加：

```python
@router.post("", response_model=ExhibitionOut, status_code=status.HTTP_201_CREATED)
def create_exhibition(
    body: ExhibitionUpdate,
    current: dict = Depends(get_current_tenant),
):
    """创建展览信息"""
    tenant_id = current["sub"]
    with get_db() as conn:
        # 检查是否已存在展览
        existing = conn.execute(
            "SELECT id FROM exhibitions WHERE tenant_id = ?",
            (tenant_id,),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="展览已存在")

        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """INSERT INTO exhibitions (tenant_id, name, location, open_hours, description, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (tenant_id, body.name, body.location, body.open_hours, body.description, now, now),
        )
        row = conn.execute(
            "SELECT * FROM exhibitions WHERE tenant_id = ?", (tenant_id,)
        ).fetchone()
    return ExhibitionOut(**dict(row))
```

- [ ] **步骤2: 测试创建端点**

运行: `cd /Users/weiwei/hackson/artsense/backend && python main.py`
预期: 服务器启动成功，无错误

- [ ] **步骤3: 提交**

```bash
cd /Users/weiwei/hackson/artsense
git add backend/routers/exhibition.py
git commit -m "feat: 添加创建展览API端点"
```

---

### Task 5: 添加前端创建展览API调用

**文件:**
- 修改: `frontend/src/api/client.ts:124-127`

- [ ] **步骤1: 添加create方法**

找到`exhibitionApi`对象定义（第124-127行），添加`create`方法：

```typescript
export const exhibitionApi = {
  get: () => api.get<Exhibition>("/exhibition"),
  update: (data: ExhibitionUpdate) => api.put<Exhibition>("/exhibition", data),
  create: (data: ExhibitionUpdate) => api.post<Exhibition>("/exhibition", data),
};
```

- [ ] **步骤2: 提交**

```bash
git add frontend/src/api/client.ts
git commit -m "feat: 添加创建展览API调用方法"
```

---

### Task 6: 修改前端展览信息错误处理

**文件:**
- 修改: `frontend/src/pages/AdminPage.tsx:38-60`

- [ ] **步骤1: 修改useEffect错误处理**

找到第38-46行的`useEffect`，替换错误处理逻辑：

```typescript
useEffect(() => {
  if (!token) return;
  exhibitionApi.get()
    .then(({ data }) => {
      setExhibition(data);
      setExForm({ name: data.name, location: data.location, open_hours: data.open_hours, description: data.description });
    })
    .catch((err) => {
      // 404表示展览不存在，这是正常情况
      if (err.response?.status === 404) {
        setExhibition(null);
        setSaveMsg(null);
      } else {
        setSaveMsg("加载展览信息失败，请刷新页面");
      }
    });
}, [token]);
```

- [ ] **步骤2: 修改表单提交处理逻辑**

找到第48-61行的`handleSaveExhibition`函数，替换整个函数：

```typescript
const handleSaveExhibition = async (e: React.FormEvent) => {
  e.preventDefault();
  setSaving(true);
  setSaveMsg(null);
  try {
    if (exhibition) {
      // 更新现有展览
      const { data } = await exhibitionApi.update(exForm);
      setExhibition(data);
    } else {
      // 创建新展览
      const { data } = await exhibitionApi.create(exForm);
      setExhibition(data);
    }
    setSaveMsg("保存成功");
  } catch {
    setSaveMsg("保存失败，请重试");
  } finally {
    setSaving(false);
  }
};
```

- [ ] **步骤3: 修改表单标题**

找到第118行的表单标题（在`{tab === "exhibition" && (`块内），添加动态标题：

```typescript
<h2 style={{ fontSize: "1rem", color: "#333", margin: "0 0 0.5rem" }}>
  {exhibition ? "编辑展览信息" : "创建展览信息"}
</h2>
```

- [ ] **步骤4: 测试展览创建和更新**

运行: `npm run dev`
预期1: 首次登录切换到"展览信息"页签，不显示错误信息，显示"创建展览信息"标题
预期2: 填写表单并保存，成功创建展览
预期3: 再次打开展览信息，显示"编辑展览信息"标题，可以更新

- [ ] **步骤5: 提交**

```bash
git add frontend/src/pages/AdminPage.tsx
git commit -m "feat: 添加展览不存在处理和创建逻辑"
```

---

## 第三阶段：图片上传功能（高风险）

### Task 7: 添加图片上传响应模型

**文件:**
- 修改: `backend/models.py:33-41`

- [ ] **步骤1: 添加ImageUploadResponse模型**

在`ExhibitionOut`模型后，第41行后添加：

```python
class ImageUploadResponse(BaseModel):
    url: str
```

- [ ] **步骤2: 提交**

```bash
git add backend/models.py
git commit -m "feat: 添加图片上传响应模型"
```

---

### Task 8: 添加后端图片上传端点

**文件:**
- 修改: `backend/routers/artwork.py:178`

- [ ] **步骤1: 添加必要的导入**

在文件开头（第1行后）添加：

```python
import os
from pathlib import Path
```

- [ ] **步骤2: 添加上传目录配置**

在第12行`router = APIRouter(...)`后添加：

```python
router = APIRouter(prefix="/artworks", tags=["artworks"])

UPLOAD_DIR = Path("uploads/images")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
```

- [ ] **步骤3: 添加图片上传端点**

在文件末尾（第179行后）添加：

```python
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
```

- [ ] **步骤4: 更新导入**

在第9行后添加：

```python
from models import ArtworkCreate, ArtworkUpdate, ArtworkOut, ImageUploadResponse
```

- [ ] **步骤5: 测试图片上传端点**

运行: `cd /Users/weiwei/hackson/artsense/backend && python main.py`
预期: 服务器启动成功，uploads/images目录已创建

- [ ] **步骤6: 提交**

```bash
git add backend/routers/artwork.py
git commit -m "feat: 添加图片上传端点"
```

---

### Task 9: 添加静态文件服务

**文件:**
- 修改: `backend/main.py`

- [ ] **步骤1: 读取main.py文件**

```bash
cat /Users/weiwei/hackson/artsense/backend/main.py
```

- [ ] **步骤2: 添加静态文件挂载**

在app创建后（通常是`app = FastAPI()`行之后），添加：

```python
from fastapi.staticfiles import StaticFiles

app.mount("/api/uploads", StaticFiles(directory="uploads"), name="uploads")
```

- [ ] **步骤3: 测试静态文件服务**

运行: `cd /Users/weiwei/hackson/artsense/backend && python main.py`
预期: 服务器启动成功，可以访问上传的图片

- [ ] **步骤4: 提交**

```bash
git add backend/main.py
git commit -m "feat: 添加图片静态文件服务"
```

---

### Task 10: 添加前端图片上传API调用

**文件:**
- 修改: `frontend/src/api/client.ts:131-142`

- [ ] **步骤1: 添加ImageUploadResponse类型**

在第107行`RealtimeTokenResponse`接口后添加：

```typescript
export interface ImageUploadResponse {
  url: string;
}
```

- [ ] **步骤2: 添加uploadImage方法**

在`artworkApi`对象中（第142行后）添加：

```typescript
export const artworkApi = {
  // ... 现有方法
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post<ImageUploadResponse>("/artworks/upload-image", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
};
```

- [ ] **步骤3: 提交**

```bash
git add frontend/src/api/client.ts
git commit -m "feat: 添加图片上传API调用方法"
```

---

### Task 11: 实现前端图片上传UI和逻辑

**文件:**
- 修改: `frontend/src/pages/ArtworksTab.tsx:22-31`

- [ ] **步骤1: 添加图片上传状态**

在第30行后添加新的状态：

```typescript
const [msg, setMsg] = useState<string | null>(null);
const [uploadingImage, setUploadingImage] = useState(false);
const [imagePreview, setImagePreview] = useState<string | null>(null);
```

- [ ] **步骤2: 添加图片上传处理函数**

在`handleImport`函数后（第108行后）添加：

```typescript
const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files?.[0];
  if (!file) return;

  // 客户端预览
  const reader = new FileReader();
  reader.onloadend = () => {
    setImagePreview(reader.result as string);
  };
  reader.readAsDataURL(file);

  setUploadingImage(true);
  setMsg(null);
  try {
    const { data } = await artworkApi.uploadImage(file);
    setForm((f) => ({ ...f, image_url: data.url }));
    setMsg("图片上传成功");
  } catch {
    setMsg("图片上传失败，请重试");
  } finally {
    setUploadingImage(false);
  }
};
```

- [ ] **步骤3: 更新selectArtwork函数**

在`selectArtwork`函数中（第48-53行），添加图片预览设置：

```typescript
const selectArtwork = (a: Artwork) => {
  setSelected(a);
  setIsNew(false);
  setForm({ id: a.id, title: a.title, artist: a.artist, location: a.location, description: a.description, image_url: a.image_url ?? "" });
  setImagePreview(a.image_url ?? null); // 添加这行
  setMsg(null);
};
```

- [ ] **步骤4: 更新startNew函数**

在`startNew`函数中（第55-60行），清空图片预览：

```typescript
const startNew = () => {
  setSelected(null);
  setIsNew(true);
  setForm({ id: "", title: "", artist: "", location: "", description: "", image_url: "" });
  setImagePreview(null); // 添加这行
  setMsg(null);
};
```

- [ ] **步骤5: 替换图片URL输入为文件上传**

找到第190-195行的图片URL输入，替换为：

```typescript
<label style={styles.label}>预览图片</label>
<div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
  <input
    type="file"
    accept="image/*"
    onChange={handleImageUpload}
    disabled={uploadingImage}
    style={{ ...styles.input, padding: '0.4rem' }}
  />
  {uploadingImage && <span style={{ fontSize: '0.85rem', color: '#666' }}>上传中...</span>}
</div>
{imagePreview && (
  <div style={{ marginTop: '0.5rem', maxWidth: '200px' }}>
    <img src={imagePreview} alt="预览" style={{ width: '100%', borderRadius: '4px' }} />
  </div>
)}
```

- [ ] **步骤6: 测试图片上传功能**

运行: `npm run dev`
预期1: 新增或编辑画作时，可以看到文件选择按钮
预期2: 选择图片后显示预览
预期3: 上传成功后显示"图片上传成功"
预期4: 保存后图片URL正确保存

- [ ] **步骤7: 提交**

```bash
git add frontend/src/pages/ArtworksTab.tsx
git commit -m "feat: 实现图片上传和预览功能"
```

---

## 测试检查清单

在完成所有任务后，执行以下测试：

### 功能测试
- [ ] 首次登录时不显示展览错误
- [ ] 可以创建新展览信息
- [ ] 可以更新已有展览信息
- [ ] 导入按钮文字显示"导入"
- [ ] 导入按钮高度与"新增"按钮一致
- [ ] 可以导入CSV文件
- [ ] 可以导入Excel文件
- [ ] 画作介绍标签不显示技术细节
- [ ] 可以上传本地图片
- [ ] 图片上传后显示预览
- [ ] 图片URL正确保存到数据库
- [ ] 删除和保存按钮高度一致

### 边界测试
- [ ] 上传超大文件时显示错误
- [ ] 上传非图片文件时显示错误
- [ ] 导入空CSV时正确处理
- [ ] 导入格式错误的文件时显示错误

### 兼容性测试
- [ ] Chrome浏览器
- [ ] Safari浏览器
- [ ] 移动端响应式布局

---

## 回滚说明

如需回滚，按以下步骤操作：

1. **回滚第一阶段（UI修复）:**
   ```bash
   git revert HEAD~2..HEAD
   ```

2. **回滚第二阶段（展览信息）:**
   ```bash
   git revert HEAD~2..HEAD
   ```

3. **回滚第三阶段（图片上传）:**
   ```bash
   git revert HEAD~5..HEAD
   ```

---

## 依赖项

确保安装以下Python依赖：
```bash
pip install openpyxl pandas
```

前端依赖已包含在package.json中。