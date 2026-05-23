import { useState, useEffect } from "react";
import { authApi, exhibitionApi } from "../api/client";
import type { Exhibition, ExhibitionUpdate } from "../api/client";
import ArtworksTab from "./ArtworksTab";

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

  const handleSaveExhibition = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    try {
      if (_exhibition) {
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
          <h2 style={{ fontSize: "1rem", color: "#333", margin: "0 0 0.5rem" }}>
            {_exhibition ? "编辑展览信息" : "创建展览信息"}
          </h2>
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
