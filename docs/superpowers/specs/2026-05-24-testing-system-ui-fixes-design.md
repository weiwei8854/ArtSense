# 测试管理系统UI修复设计文档

**日期:** 2026-05-24
**项目:** ArtSense 测试管理系统UI优化

---

## 概述

本文档描述了测试管理系统发现的6个UI问题的修复方案。这些问题主要涉及文本显示、按钮样式、错误处理和文件上传功能。

---

## 问题列表

### 问题1: 展览信息页签显示加载失败错误
**现状:** 打开展览信息页签时立即显示"加载展览信息失败，请刷新页面"
**根本原因:** 数据库中不存在展览数据时，API返回404错误被错误地显示为加载失败
**影响:** 用户体验差，首次使用时看到错误信息

### 问题2: 导入CSV按钮文字和样式不一致
**现状:** 按钮显示"导入 CSV"，高度比旁边的"新增"按钮高出一截
**根本原因:** 按钮文字过长且样式与"新增"按钮不完全一致
**影响:** UI不协调，按钮文字过于技术化

### 问题3: 画作介绍显示技术细节
**现状:** 标签显示"画作介绍（用于 RAG 语义搜索）"
**根本原因:** 显示了内部技术实现细节
**影响:** 工作人员不需要了解技术细节，界面不够简洁

### 问题4: 图片预览使用URL输入
**现状:** 需要手动输入图片URL
**根本原因:** 未实现文件上传功能
**影响:** 使用不便，无法上传本地图片

### 问题5: 删除和保存按钮高度不一致
**现状:** 两个按钮高度不相同
**根本原因:** 样式定义不一致
**影响:** UI不美观

### 问题6: 保持与之前UI设计一致
**要求:** 参考之前生成的UI设计模式
**现状:** 需要确保修复后保持现有设计风格

---

## 修复方案

### 1. 展览信息错误处理

#### 前端修改 (AdminPage.tsx)

**位置:** `/Users/weiwei/hackson/artsense/frontend/src/pages/AdminPage.tsx:38-46`

**修改内容:**

```typescript
// 当前代码
useEffect(() => {
  if (!token) return;
  exhibitionApi.get()
    .then(({ data }) => {
      setExhibition(data);
      setExForm({ name: data.name, location: data.location, open_hours: data.open_hours, description: data.description });
    })
    .catch(() => setSaveMsg("加载展览信息失败，请刷新页面"));
}, [token]);
```

**修复后:**

```typescript
useEffect(() => {
  if (!token) return;
  exhibitionApi.get()
    .then(({ data }) => {
      setExhibition(data);
      setExForm({ name: data.name, location: data.location, open_hours: data.open_hours, description: data.description });
    })
    .catch((err) => {
      // 404表示展览不存在，这是正常情况，不需要显示错误
      if (err.response?.status === 404) {
        setExhibition(null); // 设置为null表示不存在
        setSaveMsg(null);
      } else {
        setSaveMsg("加载展览信息失败，请刷新页面");
      }
    });
}, [token]);

// 表单提交时添加创建展览逻辑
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

**表单标题修改:**

```typescript
<h2 style={{ fontSize: "1rem", color: "#333", margin: "0 0 0.5rem" }}>
  {exhibition ? "编辑展览信息" : "创建展览信息"}
</h2>
```

#### 后端修改 (exhibition.py)

**新增端点:**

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

---

### 2. 导入CSV按钮修复

#### 前端修改 (ArtworksTab.tsx)

**位置:** `/Users/weiwei/hackson/artsense/frontend/src/pages/ArtworksTab.tsx:124-127`

**修改内容:**

```typescript
// 创建统一的按钮样式
const btnSecondary: React.CSSProperties = {
  padding: "0.7rem 1.5rem", // 与btnPrimary保持一致
  background: "#fff",
  color: "#c9a96e",
  border: "1px solid #c9a96e",
  borderRadius: "6px",
  cursor: "pointer",
  fontSize: "0.95rem",
  marginTop: "0.5rem",
};

// 替换原有的label和input
<button
  onClick={() => document.getElementById('import-file-input')?.click()}
  style={btnSecondary}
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

**后端修改 (artwork.py)**

**更新文件接受类型:**

```python
@router.post("/import", status_code=status.HTTP_201_CREATED)
def import_artworks(
    file: UploadFile = File(...),
    current: dict = Depends(get_current_tenant),
):
    """批量导入画作，接受 CSV 或 Excel 文件，列：id,title,artist,location,description,image_url"""
    tenant_id = current["sub"]

    # 文件大小限制
    MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB
    if file.size and file.size > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="文件过大 (最大10MB)")

    # 根据文件扩展名选择处理方式
    filename = file.filename.lower()
    if filename.endswith('.xlsx'):
        import pandas as pd
        try:
            df = pd.read_excel(file.file, engine='openpyxl')
            data = df.to_dict('records')
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Excel文件解析失败: {str(e)}")
    elif filename.endswith('.csv'):
        try:
            content = file.file.read().decode("utf-8")
            reader = csv.DictReader(io.StringIO(content))
            data = list(reader)
        except UnicodeDecodeError:
            raise HTTPException(status_code=400, detail="文件必须是UTF-8编码")
    else:
        raise HTTPException(status_code=400, detail="仅支持CSV或Excel文件")

    # 验证必需列
    required_cols = {"id", "title"}
    if data:
        if not required_cols.issubset(set(data[0].keys())):
            raise HTTPException(status_code=400, detail="文件必须包含列: id, title")

    imported = 0
    # ... 其余导入逻辑保持不变
```

---

### 3. 移除RAG语义搜索标签

#### 前端修改 (ArtworksTab.tsx)

**位置:** `/Users/weiwei/hackson/artsense/frontend/src/pages/ArtworksTab.tsx:184`

**修改内容:**

```typescript
// 修改前
<label style={styles.label}>画作介绍（用于 RAG 语义搜索）</label>

// 修改后
<label style={styles.label}>画作介绍</label>
```

---

### 4. 图片上传功能

#### 前端修改 (ArtworksTab.tsx)

**新增状态:**

```typescript
const [uploadingImage, setUploadingImage] = useState(false);
const [imagePreview, setImagePreview] = useState<string | null>(null);
```

**图片上传处理函数:**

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
  try {
    const formData = new FormData();
    formData.append('file', file);

    const { data } = await axios.post(`${API_BASE}/artworks/upload-image`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        'Authorization': `Bearer ${localStorage.getItem('artsense_token')}`,
      },
    });

    setForm((f) => ({ ...f, image_url: data.url }));
  } catch {
    setMsg("图片上传失败，请重试");
  } finally {
    setUploadingImage(false);
  }
};
```

**UI修改:**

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

#### 后端修改 (artwork.py)

**新增端点:**

```python
import os
import shutil
from pathlib import Path
from fastapi import UploadFile
from datetime import datetime

UPLOAD_DIR = Path("uploads/images")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

@router.post("/upload-image")
def upload_image(
    file: UploadFile = File(...),
    current: dict = Depends(get_current_tenant),
):
    """上传图片文件"""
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
    return {"url": f"/api/uploads/images/{filename}"}
```

**新增静态文件服务 (main.py):**

```python
from fastapi.staticfiles import StaticFiles

app.mount("/api/uploads", StaticFiles(directory="uploads"), name="uploads")
```

---

### 5. 按钮高度一致性

#### 前端修改 (ArtworksTab.tsx)

**位置:** `/Users/weiwei/hackson/artsense/frontend/src/pages/ArtworksTab.tsx:201-209`

**修改内容:**

```typescript
// 修改前
<div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
  <button type="submit" disabled={saving} style={styles.btnPrimary}>
    {saving ? "保存中..." : "保存"}
  </button>
  {!isNew && (
    <button type="button" onClick={handleDelete} style={{ ...styles.btnLogout, color: "#c62828", borderColor: "#c62828" }}>
      删除
    </button>
  )}
</div>

// 修改后 - 统一按钮样式
const btnAction: React.CSSProperties = {
  padding: "0.7rem 2rem",
  background: "#c9a96e",
  color: "#fff",
  border: "none",
  borderRadius: "6px",
  cursor: "pointer",
  fontSize: "0.95rem",
  marginTop: "0.5rem",
};

const btnDanger: React.CSSProperties = {
  ...btnAction,
  background: "#c62828",
};

<div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
  <button type="submit" disabled={saving} style={btnAction}>
    {saving ? "保存中..." : "保存"}
  </button>
  {!isNew && (
    <button type="button" onClick={handleDelete} style={btnDanger}>
      删除
    </button>
  )}
</div>
```

---

### 6. 设计一致性

确保所有修改遵循现有的设计模式：

- **颜色方案**: 保持 #c9a96e (金色) 作为主色调，#c62828 作为危险操作色
- **圆角**: 统一使用 6px 圆角
- **内边距**: 主要按钮使用 "0.7rem 2rem"，次级按钮使用 "0.7rem 1.5rem"
- **字体大小**: 标签 0.85rem，按钮 0.95rem
- **间距**: 元素间距 0.5rem，组间距 0.75rem

---

## 实施计划

### 第一阶段：快速UI修复（低风险）
1. 修改导入按钮文字和样式
2. 移除RAG标签文字
3. 统一删除和保存按钮高度

### 第二阶段：展览信息处理（中风险）
1. 前端：添加展览不存在处理逻辑
2. 后端：添加创建展览API端点
3. 测试：验证首次创建和更新流程

### 第三阶段：图片上传功能（高风险）
1. 后端：添加文件上传端点和静态文件服务
2. 前端：实现文件选择和预览功能
3. 测试：验证图片上传、存储和显示

---

## 测试清单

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

## 风险评估

| 问题 | 风险级别 | 说明 |
|------|----------|------|
| 展览信息错误处理 | 低 | 仅修改错误处理逻辑 |
| 导入按钮修复 | 低 | 仅修改文字和样式 |
| RAG标签移除 | 低 | 仅修改显示文字 |
| 按钮高度一致性 | 低 | 仅修改样式 |
| 图片上传功能 | 中 | 需要新增后端端点和文件存储 |

---

## 回滚计划

每个阶段修改后保留备份，如发现问题可快速回滚：

1. **第一阶段**: git commit 提交前记录当前状态
2. **第二阶段**: 单独分支开发，测试通过后合并
3. **第三阶段**: 图片上传功能独立部署，不影响现有功能

---

## 后续优化建议

1. **图片压缩**: 上传时自动压缩图片以节省存储空间
2. **批量操作**: 支持批量删除画作
3. **导出功能**: 添加导出画作列表为Excel功能
4. **图片编辑**: 添加图片裁剪和调整功能