import { useEffect, useRef } from "react";

interface WaveformProps {
  /** 是否正在说话（控制动画激活状态） */
  active: boolean;
  /** 音量级别 0-1，用于控制波形高度 */
  volume?: number;
  barCount?: number;
  color?: string;
}

/**
 * Waveform 组件
 * 显示动态音频波形动画，active=true 时播放，false 时静止。
 */
export default function Waveform({
  active,
  volume = 0.5,
  barCount = 32,
  color = "#c9a96e",
}: WaveformProps) {
  const barsRef = useRef<HTMLDivElement[]>([]);

  useEffect(() => {
    if (!active) {
      barsRef.current.forEach((bar) => {
        if (bar) bar.style.height = "4px";
      });
      return;
    }

    let animFrame: number;
    const animate = () => {
      barsRef.current.forEach((bar, i) => {
        if (!bar) return;
        const base = Math.sin(Date.now() / 200 + i * 0.4) * 0.5 + 0.5;
        const noise = Math.random() * 0.3;
        const height = Math.max(4, (base + noise) * volume * 60);
        bar.style.height = `${height}px`;
      });
      animFrame = requestAnimationFrame(animate);
    };
    animFrame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animFrame);
  }, [active, volume]);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "3px",
        height: "64px",
      }}
    >
      {Array.from({ length: barCount }).map((_, i) => (
        <div
          key={i}
          ref={(el) => {
            if (el) barsRef.current[i] = el;
          }}
          style={{
            width: "4px",
            height: "4px",
            background: color,
            borderRadius: "2px",
            transition: active ? "none" : "height 0.3s ease",
          }}
        />
      ))}
    </div>
  );
}
