import axios from "axios";
import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { ticketApi } from "../api/client";
import type { TicketOut } from "../api/client";

/**
 * TicketRouter 页面
 * 用途：门票 NFC 标签指向此页面，读取 ticket_id 和 tenant_id，
 * 调用后端 /ticket API 判断模式，然后跳转到 ChatPage。
 *
 * URL 格式：/ticket?id=TICKET_ID&tenant_id=TENANT_ID
 */
export default function TicketRouter() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ticketId = searchParams.get("id");
    const tenantId = searchParams.get("tenant_id");

    if (!ticketId || !tenantId) {
      setError("无效的门票链接：缺少 id 或 tenant_id 参数");
      return;
    }

    ticketApi
      .get(ticketId, tenantId)
      .then(({ data }: { data: TicketOut }) => {
        // 将 ticket 数据序列化后通过 state 传递给 ChatPage
        navigate("/chat", {
          replace: true,
          state: {
            ticketId: data.id,
            tenantId: data.tenant_id,
            mode: data.mode,
            conversation: data.conversation ?? [],
            audioUrl: data.audio_url ?? null,
            visitDate: data.visit_date,
          },
        });
      })
      .catch((err: unknown) => {
        const message =
          axios.isAxiosError(err) && err.response?.data?.detail
            ? err.response.data.detail
            : "门票验证失败，请重试";
        setError(message);
      });
  }, [searchParams, navigate]);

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
        fontSize: "1.1rem",
      }}
    >
      正在验证门票...
    </div>
  );
}
