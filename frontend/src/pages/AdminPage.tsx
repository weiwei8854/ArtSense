import { useState, useEffect } from "react";
import { authApi, exhibitionApi } from "../api/client";
import type { Exhibition, ExhibitionUpdate } from "../api/client";
import ArtworksTab from "./ArtworksTab";

type AdminTab = "exhibition" | "artworks";

export default function AdminPage() {
  const [token, setToken] = useState<string | null>(
    localStorage.getItem("artsense_token")
  );
  const [tenantId, setTenantId] = useState<string | null>(() => {
    const t = localStorage.getItem("artsense_token");
    if (t) {
      try {
        const payload = JSON.parse(atob(t.split('.')[1]));
        return payload.sub;
      } catch { return null; }
    }
    return null;
  });
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>("exhibition");
  const [_exhibition, setExhibition] = useState<Exhibition | null>(null);
  const [exForm, setExForm] = useState<ExhibitionUpdate>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [nfcUrlExample, setNfcUrlExample] = useState<string | null>(null);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const { data } = await authApi.login(loginEmail, loginPassword);
      localStorage.setItem("artsense_token", data.access_token);
      setToken(data.access_token);
      // 解析token获取租户ID
      const payload = JSON.parse(atob(data.access_token.split('.')[1]));
      setTenantId(payload.sub);
    } catch {
      setLoginError("邮箱或密码错误");
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError(null);
    try {
      const { data } = await authApi.register(registerName, registerEmail, registerPassword);
      localStorage.setItem("artsense_token", data.access_token);
      setToken(data.access_token);
      // 解析token获取租户ID
      const payload = JSON.parse(atob(data.access_token.split('.')[1]));
      setTenantId(payload.sub);
    } catch (err: any) {
      const errorMsg = err.response?.data?.detail?.[0]?.msg || err.response?.data?.detail || "注册失败";
      setRegisterError(errorMsg);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("artsense_token");
    setToken(null);
  };

  const loadExhibition = async () => {
    if (!token) return;
    setLoading(true);
    setLoadingError(null);
    try {
      const { data } = await exhibitionApi.get();
      setExhibition(data);
      setExForm({ name: data.name, location: data.location, open_hours: data.open_hours, description: data.description });
      setSaveMsg(null);
    } catch (err: any) {
      console.error("加载展览信息失败:", err);
      // 404表示展览不存在，这是正常情况
      if (err.response?.status === 404) {
        setExhibition(null);
        setSaveMsg(null);
      } else {
        const errorMsg = err.response?.data?.detail || err.message || "加载失败，请重试";
        setLoadingError(`加载展览信息失败: ${errorMsg}`);
        setExhibition(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExhibition();
  }, [token]);

  useEffect(() => {
    setNfcUrlExample(`${window.location.origin}/nfc-relay?artwork_id=T-33&tenant_id=YOUR_TENANT_ID`);
  }, []);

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
    } catch (err: any) {
      console.error("保存展览失败:", err);
      const errorMsg = err.response?.data?.detail || err.message || "保存失败，请重试";
      setSaveMsg(`保存失败: ${errorMsg}`);
    } finally {
      setSaving(false);
    }
  };

  if (!token) {
    return (
      <div style={styles.loginWrap}>
        <h1 style={styles.loginTitle}>ArtSense 管理端</h1>
        {!isRegisterMode ? (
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
            <button
              type="button"
              onClick={() => setIsRegisterMode(true)}
              style={styles.btnLink}
            >
              没有账号？注册
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} style={styles.loginForm}>
            <input
              type="text"
              placeholder="姓名"
              value={registerName}
              onChange={(e) => setRegisterName(e.target.value)}
              required
              style={styles.input}
            />
            <input
              type="email"
              placeholder="邮箱"
              value={registerEmail}
              onChange={(e) => setRegisterEmail(e.target.value)}
              required
              style={styles.input}
            />
            <input
              type="password"
              placeholder="密码（至少8位）"
              value={registerPassword}
              onChange={(e) => setRegisterPassword(e.target.value)}
              required
              minLength={8}
              style={styles.input}
            />
            {registerError && <p style={styles.error}>{registerError}</p>}
            <button type="submit" style={styles.btnPrimary}>
              注册
            </button>
            <button
              type="button"
              onClick={() => setIsRegisterMode(false)}
              style={styles.btnLink}
            >
              已有账号？登录
            </button>
          </form>
        )}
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
          {/* 租户信息区域 */}
          {tenantId && (
            <div style={styles.tenantInfoBox}>
              <span style={styles.tenantInfoLabel}>租户 ID（用于 NFC 标签配置）：</span>
              <code style={styles.tenantIdCode}>{tenantId}</code>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(tenantId);
                  setSaveMsg("已复制到剪贴板");
                  setTimeout(() => setSaveMsg(null), 2000);
                }}
                style={styles.btnCopy}
              >
                复制
              </button>
            </div>
          )}

          {/* NFC URL 格式示例 */}
          {nfcUrlExample && tenantId && (
            <div style={styles.nfcUrlExample}>
              <div style={styles.nfcUrlLabel}>NFC 标签 URL 格式示例：</div>
              <code style={styles.nfcUrlCode}>
                {nfcUrlExample.replace("&tenant_id=YOUR_TENANT_ID", `&tenant_id=${tenantId}`)}
              </code>
            </div>
          )}

          {/* 加载错误提示和刷新按钮 */}
          {loadingError && (
            <div style={styles.errorBox}>
              <p style={styles.errorText}>{loadingError}</p>
              <button
                type="button"
                onClick={loadExhibition}
                disabled={loading}
                style={styles.btnRefresh}
              >
                {loading ? "加载中..." : "重新加载"}
              </button>
            </div>
          )}

          <h2 style={{ fontSize: "1rem", color: "#333", margin: "0 0 0.5rem" }}>
            {loading ? "加载中..." : (_exhibition ? "编辑展览信息" : "创建展览信息")}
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
  btnLink: {
    padding: "0.5rem 0", background: "none", border: "none",
    cursor: "pointer", color: "#8b6914", fontSize: "0.85rem",
    marginTop: "0.5rem", textAlign: "center",
  },
  errorBox: {
    padding: "0.75rem 1rem", background: "#ffebee",
    border: "1px solid #ffcdd2", borderRadius: "6px", marginBottom: "1rem",
    display: "flex", flexDirection: "column", gap: "0.5rem",
  },
  errorText: { color: "#c62828", fontSize: "0.85rem", margin: 0 },
  btnRefresh: {
    padding: "0.3rem 0.8rem", background: "#8b6914", color: "#fff",
    border: "none", borderRadius: "4px", cursor: "pointer", fontSize: "0.8rem",
    width: "fit-content",
  },
  tenantInfoBox: {
    display: "flex", alignItems: "center", gap: "0.75rem",
    padding: "0.75rem 1rem", background: "#f0eee9",
    border: "1px solid #e0ddd8", borderRadius: "6px", marginBottom: "1rem",
    flexWrap: "wrap",
  },
  tenantInfoLabel: { fontSize: "0.85rem", color: "#555" },
  tenantIdCode: {
    padding: "0.3rem 0.6rem", background: "#fff", border: "1px solid #ccc",
    borderRadius: "4px", fontSize: "0.85rem", fontFamily: "monospace",
    color: "#333", wordBreak: "break-all",
  },
  btnCopy: {
    padding: "0.3rem 0.8rem", background: "#8b6914", color: "#fff",
    border: "none", borderRadius: "4px", cursor: "pointer", fontSize: "0.8rem",
  },
  nfcUrlExample: {
    padding: "0.75rem 1rem", background: "#fff",
    border: "1px dashed #ccc", borderRadius: "6px", marginBottom: "1rem",
  },
  nfcUrlLabel: { fontSize: "0.85rem", color: "#555", marginBottom: "0.5rem" },
  nfcUrlCode: {
    display: "block", padding: "0.5rem 0.6rem", background: "#f8f8f8",
    border: "1px solid #e0e0e0", borderRadius: "4px", fontSize: "0.8rem",
    fontFamily: "monospace", color: "#333", wordBreak: "break-all",
  },
};
