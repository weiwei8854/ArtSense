import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * NfcRelay 页面
 * 用途：画作 NFC 标签指向此页面，页面读取 URL 参数后通过 BroadcastChannel
 * 向已打开的 ChatPage 发送画作上下文注入消息，然后自动关闭。
 *
 * URL 格式：/nfc-relay?artwork_id=T-33&tenant_id=xxx
 */
export default function NfcRelay() {
  const [searchParams] = useSearchParams();

  useEffect(() => {
    const artworkId = searchParams.get("artwork_id");
    const tenantId = searchParams.get("tenant_id");

    if (!artworkId || !tenantId) {
      // 参数缺失时直接关闭
      window.close();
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
