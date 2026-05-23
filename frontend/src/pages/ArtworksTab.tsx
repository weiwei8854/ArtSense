import { useState, useEffect, useCallback } from "react";
import { artworkApi } from "../api/client";
import type { Artwork, ArtworkCreate } from "../api/client";

const styles: Record<string, React.CSSProperties> = {
  input: {
    padding: "0.6rem 0.8rem", border: "1px solid #ddd", borderRadius: "6px",
    fontSize: "0.95rem", background: "#fff", width: "100%", boxSizing: "border-box",
  },
  label: { fontSize: "0.85rem", color: "#555", marginTop: "0.5rem" },
  btnPrimary: {
    padding: "0.7rem 2rem", background: "#c9a96e", color: "#fff",
    border: "none", borderRadius: "6px", cursor: "pointer", fontSize: "0.95rem",
    marginTop: "0.5rem", alignSelf: "flex-start",
  },
  btnLogout: {
    padding: "0.4rem 1rem", background: "none", border: "1px solid #ccc",
    borderRadius: "4px", cursor: "pointer", color: "#666", fontSize: "0.85rem",
  },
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

export default function ArtworksTab() {
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [selected, setSelected] = useState<Artwork | null>(null);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<ArtworkCreate>({
    id: "", title: "", artist: "", location: "", description: "", image_url: "",
  });
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const loadArtworks = useCallback(() => {
    artworkApi.list()
      .then(({ data }) => setArtworks(data))
      .catch(() => setMsg("加载画作列表失败，请刷新重试"));
  }, []);

  useEffect(() => { loadArtworks(); }, [loadArtworks]);

  const filtered = artworks.filter(
    (a) =>
      a.title.includes(search) ||
      a.artist.includes(search) ||
      a.id.includes(search)
  );

  const selectArtwork = (a: Artwork) => {
    setSelected(a);
    setIsNew(false);
    setForm({ id: a.id, title: a.title, artist: a.artist, location: a.location, description: a.description, image_url: a.image_url ?? "" });
    setImagePreview(a.image_url ?? null); // 添加这行
    setMsg(null);
  };

  const startNew = () => {
    setSelected(null);
    setIsNew(true);
    setForm({ id: "", title: "", artist: "", location: "", description: "", image_url: "" });
    setImagePreview(null); // 添加这行
    setMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      if (isNew) {
        await artworkApi.create(form);
        setMsg("新增成功");
      } else if (selected) {
        const { data: updated } = await artworkApi.update(selected.id, form);
        setSelected(updated);
        setMsg("保存成功");
      }
      loadArtworks();
    } catch {
      setMsg("操作失败，请重试");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    if (!window.confirm(`确认删除「${selected.title}」？`)) return;
    try {
      await artworkApi.delete(selected.id);
      setSelected(null);
      setIsNew(false);
      loadArtworks();
    } catch {
      setMsg("删除失败");
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { data } = await artworkApi.import(file);
      setMsg(`导入成功：${data.imported} 件画作`);
      loadArtworks();
    } catch {
      setMsg("导入失败，请检查 CSV 格式");
    }
    e.target.value = "";
  };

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

  return (
    <div style={{ display: "flex", height: "calc(100vh - 110px)" }}>
      <div style={{ width: "300px", borderRight: "1px solid #e0ddd8", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "1rem", display: "flex", gap: "0.5rem", borderBottom: "1px solid #e0ddd8" }}>
          <input
            placeholder="搜索画作..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ ...styles.input, flex: 1 }}
          />
        </div>
        <div style={{ padding: "0.5rem 1rem", display: "flex", gap: "0.5rem" }}>
          <button onClick={startNew} style={styles.btnPrimary}>
            + 新增
          </button>
          <button
            onClick={() => document.getElementById('import-file-input')?.click()}
            style={styles.btnSecondary}
          >
            导入
          </button>
          <input
            id="import-file-input"
            type="file"
            accept=".csv"
            onChange={handleImport}
            style={{ display: "none" }}
          />
        </div>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {filtered.map((a) => (
            <div
              key={a.id}
              onClick={() => selectArtwork(a)}
              style={{
                padding: "0.75rem 1rem",
                cursor: "pointer",
                borderBottom: "1px solid #f0ede8",
                background: selected?.id === a.id ? "#fdf6ec" : "transparent",
              }}
            >
              <div style={{ fontWeight: 500, color: "#333", fontSize: "0.9rem" }}>{a.title}</div>
              <div style={{ color: "#888", fontSize: "0.8rem" }}>{a.id} · {a.artist}</div>
            </div>
          ))}
          {filtered.length === 0 && (
            <p style={{ padding: "1rem", color: "#aaa", fontSize: "0.85rem" }}>暂无画作</p>
          )}
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto", padding: "1.5rem 2rem" }}>
        {(selected || isNew) ? (
          <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "0.5rem", maxWidth: "560px" }}>
            <h2 style={{ fontSize: "1rem", color: "#333", margin: "0 0 0.5rem" }}>
              {isNew ? "新增画作" : `编辑：${selected?.title}`}
            </h2>
            <label style={styles.label}>画作 ID（与 NFC 标签一致，如 T-33）</label>
            <input
              style={styles.input}
              value={form.id}
              onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
              required
              disabled={!isNew}
            />
            <label style={styles.label}>名称</label>
            <input
              style={styles.input}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              required
            />
            <label style={styles.label}>作者</label>
            <input
              style={styles.input}
              value={form.artist}
              onChange={(e) => setForm((f) => ({ ...f, artist: e.target.value }))}
            />
            <label style={styles.label}>展台位置</label>
            <input
              style={styles.input}
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
            />
            <label style={styles.label}>画作介绍</label>
            <textarea
              style={{ ...styles.input, height: "100px", resize: "vertical" }}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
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
            {msg && (
              <p style={{ color: msg.includes("成功") ? "#2e7d32" : "#c62828", fontSize: "0.85rem" }}>
                {msg}
              </p>
            )}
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
          </form>
        ) : (
          <p style={{ color: "#aaa", marginTop: "2rem" }}>从左侧选择画作，或点击「新增」</p>
        )}
      </div>
    </div>
  );
}
