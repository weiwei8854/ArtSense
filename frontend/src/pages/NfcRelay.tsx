import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * NfcRelay 页面
 * 用途：画作 NFC 标签指向此页面，页面读取 URL 参数后通过多种机制
 * 向已打开的 ChatPage 发送画作上下文注入消息，然后自动关闭。
 *
 * URL 格式：/nfc-relay?artwork_id=T-33&tenant_id=xxx
 *
 * 通信机制（双重保障）：
 * 1. BroadcastChannel — 同源标签页间实时通信
 * 2. localStorage + storage event — 作为备用，确保跨标签页通信可靠
 */
export default function NfcRelay() {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const artworkId = searchParams.get("artwork_id");
    const tenantId = searchParams.get("tenant_id");

    if (!artworkId || !tenantId) {
      setError("无效的 NFC 链接：缺少 artwork_id 或 tenant_id 参数");
      setStatus("error");
      return;
    }

    const payload = JSON.stringify({
      type: "ARTWORK_NFC",
      artwork_id: artworkId,
      tenant_id: tenantId,
      timestamp: Date.now(),
    });

    // 机制 1: BroadcastChannel
    try {
      const channel = new BroadcastChannel("artsense_nfc");
      channel.postMessage({
        type: "ARTWORK_NFC",
        artwork_id: artworkId,
        tenant_id: tenantId,
        timestamp: Date.now(),
      });
      channel.close();
    } catch {
      // BroadcastChannel 不可用时忽略
    }

    // 机制 2: localStorage + storage event（更可靠的跨标签页通信）
    // 写入 localStorage，其他同源标签页会收到 storage 事件
    try {
      localStorage.setItem("artsense_nfc_data", payload);
      // 立即清除，以便下次 NFC 扫描也能触发 storage 事件
      // 注意：清除操作不会触发 storage 事件（只有 setItem 才会触发）
      // 所以我们先 set，等一下再 remove
    } catch {
      // localStorage 不可用时忽略
    }

    // 等待一段时间确保消息送达，然后清理并尝试关闭
    setTimeout(() => {
      try {
        localStorage.removeItem("artsense_nfc_data");
      } catch { /* ignore */ }
      setStatus("success");
      // 尝试关闭窗口（某些浏览器可能不允许非脚本打开的窗口关闭）
      try {
        window.close();
      } catch {
        // 忽略关闭失败
      }
    }, 1500);

    return () => {
      try { localStorage.removeItem("artsense_nfc_data"); } catch { /* ignore */ }
    };
  }, [searchParams]);

  if (status === "error" || error) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          background: "#111",
          color: "#c9a96e",
          fontFamily: "sans-serif",
          gap: "1rem",
          padding: "2rem",
          textAlign: "center",
          fontSize: "1.2rem",
        }}
      >
        <span style={{ fontSize: "2rem" }}>⚠️</span>
        <p>{error || "加载失败"}</p>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          background: "#111",
          color: "#c9a96e",
          fontFamily: "sans-serif",
          fontSize: "1.2rem",
          gap: "0.5rem",
        }}
      >
        <span style={{ fontSize: "2rem" }}>🎨</span>
        正在加载画作信息...
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        height: "100vh",
        background: "#111",
        color: "#c9a96e",
        fontFamily: "sans-serif",
        gap: "1rem",
        padding: "2rem",
        textAlign: "center",
        fontSize: "1.2rem",
      }}
    >
      <span style={{ fontSize: "2rem" }}>✅</span>
      <p>画作信息已发送到导览页面</p>
      <p style={{ fontSize: "0.9rem", color: "#888" }}>此页面可以关闭</p>
    </div>
  );
}