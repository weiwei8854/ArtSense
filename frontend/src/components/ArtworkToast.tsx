import { useEffect, useState } from "react";
import type { Artwork } from "../api/client";

interface ArtworkToastProps {
  artwork: Artwork | null;
  onDismiss: () => void;
}

/**
 * ArtworkToast 组件
 * 画作 NFC 触发后，在屏幕底部显示画作信息卡片，5 秒后自动消失。
 */
export default function ArtworkToast({ artwork, onDismiss }: ArtworkToastProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (artwork) {
      setVisible(true);
      const timer = setTimeout(() => {
        setVisible(false);
        setTimeout(onDismiss, 300);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [artwork, onDismiss]);

  if (!artwork) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: "2rem",
        left: "50%",
        transform: `translateX(-50%) translateY(${visible ? "0" : "120%"})`,
        transition: "transform 0.3s ease",
        background: "#1e1e1e",
        border: "1px solid #c9a96e",
        borderRadius: "12px",
        padding: "1rem 1.5rem",
        maxWidth: "360px",
        width: "90vw",
        display: "flex",
        gap: "1rem",
        alignItems: "flex-start",
        zIndex: 100,
        boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
      }}
    >
      {artwork.image_url && (
        <img
          src={artwork.image_url}
          alt={artwork.title}
          style={{
            width: "60px",
            height: "60px",
            objectFit: "cover",
            borderRadius: "8px",
            flexShrink: 0,
          }}
        />
      )}
      <div>
        <div style={{ color: "#c9a96e", fontWeight: 600, fontSize: "0.95rem" }}>
          {artwork.title}
        </div>
        <div style={{ color: "#888", fontSize: "0.8rem", marginTop: "2px" }}>
          {artwork.artist}
        </div>
        <div
          style={{
            color: "#ccc",
            fontSize: "0.8rem",
            marginTop: "4px",
            lineHeight: 1.4,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {artwork.description}
        </div>
      </div>
      <button
        onClick={() => { setVisible(false); setTimeout(onDismiss, 300); }}
        style={{
          background: "none",
          border: "none",
          color: "#666",
          cursor: "pointer",
          fontSize: "1.2rem",
          padding: 0,
          flexShrink: 0,
        }}
        aria-label="关闭"
      >
        ×
      </button>
    </div>
  );
}
