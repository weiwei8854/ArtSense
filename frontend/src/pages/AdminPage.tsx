import { useState, useEffect } from "react";
import { authApi, exhibitionApi, artworkApi } from "../api/client";
import type { Exhibition, ExhibitionUpdate, Artwork, ArtworkCreate } from "../api/client";

type AdminTab = "exhibition" | "artworks";

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(
    localStorage.getItem("artsense_token")
  );
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>("exhibition");
  const [_exhibition, setExhibition] = useState<Exhibition | null>(null);
  const [exForm, setExForm] = useState<ExhibitionUpdate>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const { data } = await authApi.login(loginEmail, loginPassword);
      localStorage.setItem("artsense_token", data.access_token);
      setToken(data.access_token);
    } catch {
      setLoginError("邮箱或密码错误");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("artsense_token");
    setToken(null);
  };

  useEffect(() => {
    if (!token) return;
    exhibitionApi.get().then(({ data }) => {
      setExhibition(data);
      setExForm({
        name: data.name,
        location: data.location,
        open_hours: data.open_hours,
        description: data.description,
      });
    });
  }, [token]);

  const handleSaveExhibition = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      const { data } = await exhibitionApi.update(exForm);
      setExhibition(data);
      setSaveMsg("保存成功");
    } catch {
      setSaveMsg("保存失败，请重试");
    } finally {
      setSaving(false);
    }
  };

  if (!token) {
    return (
      <div style={styles.loginWrap}>
        <h1 style={styles.loginTitle}>ArtSense 管理端</h1>
        <form onSubmit={handleLogin} style={styles.loginForm}>
          <input
            type="email"
            placeholder="邮箱"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            required
            style={styles.input}
          />
          <input
            type="password"
            placeholder="密码"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            required
            style={styles.input}
          />
          {loginError && <p style={styles.error}>{loginError}</p>}
          <button type="submit" style={styles.btnPrimary}>
            登录
          </button>
        </form>
      </div>
    );
  }

  return (
    <div style={styles.adminWrap}>
      <header style={styles.header}>
        <span style={styles.headerTitle}>ArtSense 管理端</span>
        <button onClick={handleLogout} style={styles.btnLogout}>
          退出
        </button>
      </header>

      <div style={styles.tabBar}>
        <button
          style={tab === "exhibition" ? styles.tabActive : styles.tab}
          onClick={() => setTab("exhibition")}
        >
          展览信息
        </button>
        <button
          style={tab === "artworks" ? styles.tabActive : styles.tab}
          onClick={() => setTab("artworks")}
        >
          画作管理
        </button>
      </div>

      {tab === "exhibition" && (
        <form onSubmit={handleSaveExhibition} style={styles.formWrap}>
          <label style={styles.label}>展览名称</label>
          <input
            style={styles.input}
            value={exForm.name ?? ""}
            onChange={(e) => setExForm((f) => ({ ...f, name: e.target.value }))}
          />
          <label style={styles.label}>地点楼层</label>
          <input
            style={styles.input}
            value={exForm.location ?? ""}
            onChange={(e) => setExForm((f) => ({ ...f, location: e.target.value }))}
          />
          <label style={styles.label}>开放时间</label>
          <input
            style={styles.input}
            value={exForm.open_hours ?? ""}
            onChange={(e) => setExForm((f) => ({ ...f, open_hours: e.target.value }))}
          />
          <label style={styles.label}>展览介绍（注入 AI system prompt）</label>
          <textarea
            style={{ ...styles.input, height: "120px", resize: "vertical" }}
            value={exForm.description ?? ""}
            onChange={(e) => setExForm((f) => ({ ...f, description: e.target.value }))}
          />
          {saveMsg && (
            <p style={{ color: saveMsg.includes("成功") ? "#2e7d32" : "#c62828" }}>
              {saveMsg}
            </p>
          )}
          <button type="submit" disabled={saving} style={styles.btnPrimary}>
            {saving ? "保存中..." : "保存"}
          </button>
        </form>
      )}

      {tab === "artworks" && <ArtworksTab />}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  loginWrap: {
    minHeight: "100vh", background: "#f8f7f4", display: "flex",
    flexDirection: "column", alignItems: "center", justifyContent: "center",
    padding: "2rem",
  },
  loginTitle: { fontSize: "1.5rem", color: "#333", marginBottom: "2rem" },
  loginForm: { display: "flex", flexDirection: "column", gap: "1rem", width: "100%", maxWidth: "360px" },
  adminWrap: { minHeight: "100vh", background: "#f8f7f4", fontFamily: "sans-serif" },
  header: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "1rem 2rem", background: "#fff", borderBottom: "1px solid #e0ddd8",
  },
  headerTitle: { fontSize: "1.1rem", fontWeight: 600, color: "#333" },
  tabBar: { display: "flex", borderBottom: "1px solid #e0ddd8", background: "#fff" },
  tab: {
    padding: "0.75rem 2rem", border: "none", background: "none",
    cursor: "pointer", color: "#666", fontSize: "0.95rem",
  },
  tabActive: {
    padding: "0.75rem 2rem", border: "none", background: "none",
    cursor: "pointer", color: "#8b6914", fontSize: "0.95rem",
    borderBottom: "2px solid #c9a96e", fontWeight: 600,
  },
  formWrap: {
    display: "flex", flexDirection: "column", gap: "0.5rem",
    maxWidth: "600px", margin: "2rem auto", padding: "0 1rem",
  },
  label: { fontSize: "0.85rem", color: "#555", marginTop: "0.5rem" },
  input: {
    padding: "0.6rem 0.8rem", border: "1px solid #ddd", borderRadius: "6px",
    fontSize: "0.95rem", background: "#fff", width: "100%", boxSizing: "border-box",
  },
  btnPrimary: {
    padding: "0.7rem 2rem", background: "#c9a96e", color: "#fff",
    border: "none", borderRadius: "6px", cursor: "pointer", fontSize: "0.95rem",
    marginTop: "0.5rem", alignSelf: "flex-start",
  },
  btnLogout: {
    padding: "0.4rem 1rem", background: "none", border: "1px solid #ccc",
    borderRadius: "4px", cursor: "pointer", color: "#666", fontSize: "0.85rem",
  },
  error: { color: "#c62828", fontSize: "0.85rem", margin: 0 },
};

function ArtworksTab() {
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [selected, setSelected] = useState<Artwork | null>(null);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<ArtworkCreate>({
    id: "", title: "", artist: "", location: "", description: "", image_url: "",
  });
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const loadArtworks = () => {
    artworkApi.list().then(({ data }) => setArtworks(data));
  };

  useEffect(() => { loadArtworks(); }, []);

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
    setMsg(null);
  };

  const startNew = () => {
    setSelected(null);
    setIsNew(true);
    setForm({ id: "", title: "", artist: "", location: "", description: "", image_url: "" });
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
        await artworkApi.update(selected.id, form);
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
          <label style={{ ...styles.btnLogout, cursor: "pointer", padding: "0.4rem 0.8rem" }}>
            导入 CSV
            <input type="file" accept=".csv" onChange={handleImport} style={{ display: "none" }} />
          </label>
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
            <label style={styles.label}>画作介绍（用于 RAG 语义搜索）</label>
            <textarea
              style={{ ...styles.input, height: "100px", resize: "vertical" }}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
            <label style={styles.label}>预览图片 URL</label>
            <input
              style={styles.input}
              value={form.image_url ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
            />
            {msg && (
              <p style={{ color: msg.includes("成功") ? "#2e7d32" : "#c62828", fontSize: "0.85rem" }}>
                {msg}
              </p>
            )}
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
          </form>
        ) : (
          <p style={{ color: "#aaa", marginTop: "2rem" }}>从左侧选择画作，或点击「新增」</p>
        )}
      </div>
    </div>
  );
}
