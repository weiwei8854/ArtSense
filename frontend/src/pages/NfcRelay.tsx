import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * NfcRelay 页面
 * 用途：画作 NFC 标签指向此页面，页面读取 URL 参数后通过 BroadcastChannel
 * 向已打开的 ChatPage 发送画作上下文注入消息，然后自动关闭。
 *
 * URL 格式：/nfc-relay?artwork_id=T-33&tenant_id=xxx
 *
 * 前提：此页面必须由 ChatPage 通过 window.open() 打开（window.opener 非 null）。
 * 若直接访问（无 opener），提示用户先扫描入口 NFC，不关闭窗口。
 */
export default function NfcRelay() {
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Guard: must be opened by a parent ChatPage
    if (!window.opener) {
      setError("请先扫描入口 NFC 开始导览");
      return;
    }

    const artworkId = searchParams.get("artwork_id");
    const tenantId = searchParams.get("tenant_id");

    if (!artworkId || !tenantId) {
      setError("无效的 NFC 链接：缺少 artwork_id 或 tenant_id 参数");
      return;
    }

    // 通过 BroadcastChannel 向 ChatPage 发送画作 ID
    const channel = new BroadcastChannel("artsense_nfc");
    channel.postMessage({
      type: "ARTWORK_NFC",
      artwork_id: artworkId,
      tenant_id: tenantId,
    });
    channel.close();

    // 0.5 秒后自动关闭此页面
    const timer = setTimeout(() => {
      window.close();
    }, 500);

    return () => clearTimeout(timer);
  }, [searchParams]);

  if (error) {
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
        <p>{error}</p>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: "100vh",
        background: "#111",
        color: "#c9a96e",
        fontFamily: "sans-serif",
        fontSize: "1.2rem",
      }}
    >
      正在加载画作信息...
    </div>
  );
}
