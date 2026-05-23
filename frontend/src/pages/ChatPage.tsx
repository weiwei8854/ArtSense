import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { realtimeApi, ragApi, ticketApi } from "../api/client";
import type { ConversationMessage, Artwork } from "../api/client";
import Waveform from "../components/Waveform";
import ArtworkToast from "../components/ArtworkToast";

interface ChatPageState {
  ticketId: string;
  tenantId: string;
  mode: "live" | "summary";
  conversation: ConversationMessage[];
  audioUrl: string | null;
  visitDate: string;
}

type ConnectionStatus = "idle" | "connecting" | "connected" | "error" | "ended";

function pcmToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export default function ChatPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as ChatPageState | null;

  // ── Live mode state ──────────────────────────────────────────────────────
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [volume, setVolume] = useState(0.5);
  const [toastArtwork, setToastArtwork] = useState<Artwork | null>(null);
  const [conversation, setConversation] = useState<ConversationMessage[]>(
    state?.conversation ?? []
  );
  const conversationRef = useRef<ConversationMessage[]>(state?.conversation ?? []);

  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  // ── Summary mode state ───────────────────────────────────────────────────
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [pollCount, setPollCount] = useState(0);

  // ── Redirect guard ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!state) {
      navigate("/", { replace: true });
    }
  }, [state, navigate]);

  // ── Keep conversationRef in sync ─────────────────────────────────────────
  useEffect(() => {
    conversationRef.current = conversation;
  }, [conversation]);

  // ── Inject artwork context into Volcengine session ───────────────────────
  const injectArtworkContext = useCallback((artwork: Artwork) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const contextMessage = {
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [
          {
            type: "input_text",
            text: `[系统提示] 访客刚刚扫描了画作「${artwork.title}」（${artwork.artist}）的 NFC 标签。\n画作位置：${artwork.location}\n画作描述：${artwork.description}\n请主动为访客介绍这件作品。`,
          },
        ],
      },
    };
    wsRef.current.send(JSON.stringify(contextMessage));
    wsRef.current.send(JSON.stringify({ type: "response.create" }));
  }, []);

  // ── BroadcastChannel: listen for artwork NFC ─────────────────────────────
  useEffect(() => {
    if (!state) return;
    const channel = new BroadcastChannel("artsense_nfc");
    channel.onmessage = async (event) => {
      if (event.data?.type !== "ARTWORK_NFC") return;
      const { artwork_id, tenant_id } = event.data;
      try {
        const { data: artwork } = await ragApi.getArtwork(artwork_id, tenant_id);
        setToastArtwork(artwork);
        injectArtworkContext(artwork);
      } catch {
        // silent fail — don't interrupt conversation
      }
    };
    return () => channel.close();
  }, [state, injectArtworkContext]);

  // ── Start Volcengine Realtime connection ─────────────────────────────────
  const startLiveSession = useCallback(async () => {
    if (!state) return;
    setStatus("connecting");
    try {
      const { data: tokenData } = await realtimeApi.getToken(state.tenantId);
      const wsUrl = `wss://openspeech.bytedance.com/api/v1/realtime?token=${tokenData.token}&app_id=${tokenData.app_id}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        setStatus("connected");
        ws.send(
          JSON.stringify({
            type: "session.update",
            session: {
              instructions: tokenData.system_prompt,
              voice: "zh_female_qingxin",
              input_audio_format: "pcm16",
              output_audio_format: "pcm16",
              turn_detection: { type: "server_vad", silence_duration_ms: 800 },
            },
          })
        );
        // Restore conversation history
        if (conversationRef.current.length > 0) {
          conversationRef.current.forEach((msg) => {
            ws.send(
              JSON.stringify({
                type: "conversation.item.create",
                item: {
                  type: "message",
                  role: msg.role,
                  content: [{ type: "input_text", text: msg.content }],
                },
              })
            );
          });
        }
        try {
          await startMicrophone(ws);
        } catch {
          setStatus("error");
          ws.close();
        }
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data as string) as Record<string, unknown>;
        handleRealtimeEvent(msg);
      };

      ws.onerror = () => setStatus("error");
      ws.onclose = () => {
        setStatus("ended");
        stopMicrophone();
      };
    } catch {
      setStatus("error");
    }
  }, [state]);

  // ── Microphone capture ───────────────────────────────────────────────────
  const startMicrophone = async (ws: WebSocket) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaStreamRef.current = stream;
    const ctx = new AudioContext({ sampleRate: 16000 });
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    // NOTE: ScriptProcessorNode is deprecated. Migrate to AudioWorkletNode before production deployment.
    // See: https://developer.mozilla.org/en-US/docs/Web/API/ScriptProcessorNode
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    processorRef.current = processor;

    processor.onaudioprocess = (e) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const rms = Math.sqrt(input.reduce((s, v) => s + v * v, 0) / input.length);
      setVolume(Math.min(1, rms * 10));
      setIsSpeaking(rms > 0.01);
      const pcm = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) {
        pcm[i] = Math.max(-32768, Math.min(32767, input[i] * 32768));
      }
      ws.send(
        JSON.stringify({
          type: "input_audio_buffer.append",
          audio: pcmToBase64(pcm.buffer),
        })
      );
    };
    source.connect(processor);
    processor.connect(ctx.destination);
  };

  const stopMicrophone = () => {
    processorRef.current?.disconnect();
    audioCtxRef.current?.close();
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
  };

  // ── Handle Realtime events ───────────────────────────────────────────────
  const handleRealtimeEvent = (msg: Record<string, unknown>) => {
    switch (msg.type) {
      case "conversation.item.completed": {
        const item = msg.item as Record<string, unknown>;
        if (item?.role === "assistant") {
          const content = (item.content as Array<Record<string, string>>)?.[0];
          if (content?.transcript) {
            setConversation((prev) => [
              ...prev,
              { role: "assistant", content: content.transcript, timestamp: new Date().toISOString() },
            ]);
          }
        }
        break;
      }
      case "input_audio_buffer.speech_started":
        setIsSpeaking(true);
        break;
      case "input_audio_buffer.speech_stopped":
        setIsSpeaking(false);
        break;
    }
  };

  // ── End session and save conversation ────────────────────────────────────
  const endSession = useCallback(async () => {
    wsRef.current?.close();
    stopMicrophone();
    if (state && conversationRef.current.length > 0) {
      try {
        await ticketApi.appendConversation(state.ticketId, state.tenantId, conversationRef.current);
      } catch {
        // silent fail
      }
    }
    setStatus("ended");
  }, [state]);

  // ── Stable dismiss callback ──────────────────────────────────────────────
  const dismissToast = useCallback(() => setToastArtwork(null), []);

  // ── Auto-start live session ──────────────────────────────────────────────
  useEffect(() => {
    if (state?.mode === "live" && status === "idle") {
      startLiveSession();
    }
    return () => {
      wsRef.current?.close();
      stopMicrophone();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Summary mode: poll for audio URL ────────────────────────────────────
  useEffect(() => {
    if (state?.mode !== "summary") return;
    if (state.audioUrl) {
      setAudioReady(true);
      return;
    }
    if (pollCount >= 30) return;
    const timer = setTimeout(async () => {
      try {
        const { data } = await ticketApi.get(state.ticketId, state.tenantId);
        if (data.audio_url) {
          navigate("/chat", {
            replace: true,
            state: { ...state, audioUrl: data.audio_url },
          });
          setAudioReady(true);
        } else {
          setPollCount((c) => c + 1);
        }
      } catch {
        setPollCount((c) => c + 1);
      }
    }, 3000);
    return () => clearTimeout(timer);
  }, [state, pollCount, navigate]);

  // ── Auto-play summary audio when ready ──────────────────────────────────
  useEffect(() => {
    if (audioReady && state?.audioUrl && audioRef.current) {
      audioRef.current.play().then(() => setAudioPlaying(true)).catch(() => {});
    }
  }, [audioReady, state?.audioUrl]);

  if (!state) return null;

  // ── Summary mode UI ──────────────────────────────────────────────────────
  if (state.mode === "summary") {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "#111",
          color: "#f0e6d3",
          fontFamily: "'Noto Serif SC', serif",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          gap: "2rem",
          textAlign: "center",
        }}
      >
        <h1 style={{ color: "#c9a96e", fontSize: "1.4rem", margin: 0 }}>
          参观回顾
        </h1>
        <p style={{ color: "#888", fontSize: "0.85rem", maxWidth: "320px" }}>
          {state.visitDate} 的参观记录
        </p>

        {!audioReady ? (
          <>
            <Waveform active={false} />
            <p style={{ color: "#666", fontSize: "0.85rem" }}>
              正在生成参观回顾，请稍候...
            </p>
          </>
        ) : (
          <>
            <Waveform active={audioPlaying} volume={0.6} color="#c9a96e" />
            {state.audioUrl && (
              <audio
                ref={audioRef}
                src={`${import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000"}${state.audioUrl}`}
                onEnded={() => setAudioPlaying(false)}
                onPlay={() => setAudioPlaying(true)}
                onPause={() => setAudioPlaying(false)}
                controls
                style={{
                  width: "100%",
                  maxWidth: "320px",
                  accentColor: "#c9a96e",
                }}
              />
            )}
          </>
        )}

        <ArtworkToast artwork={toastArtwork} onDismiss={dismissToast} />
      </div>
    );
  }

  // ── Live mode UI ─────────────────────────────────────────────────────────
  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#111",
        color: "#f0e6d3",
        fontFamily: "'Noto Serif SC', serif",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "2rem",
        gap: "2rem",
      }}
    >
      <h1 style={{ color: "#c9a96e", fontSize: "1.4rem", margin: 0, letterSpacing: "0.1em" }}>
        艺术导览
      </h1>

      <div style={{ color: "#888", fontSize: "0.85rem" }}>
        {status === "connecting" && "正在连接..."}
        {status === "connected" && (isSpeaking ? "正在聆听..." : "请开口说话")}
        {status === "error" && "连接失败，请刷新重试"}
        {status === "ended" && "对话已结束"}
        {status === "idle" && "准备中..."}
      </div>

      <Waveform active={status === "connected"} volume={volume} />

      {status === "connected" && (
        <button
          onClick={endSession}
          style={{
            background: "transparent",
            border: "1px solid #c9a96e",
            color: "#c9a96e",
            padding: "0.6rem 2rem",
            borderRadius: "24px",
            cursor: "pointer",
            fontSize: "0.9rem",
            letterSpacing: "0.05em",
          }}
        >
          结束对话
        </button>
      )}

      <ArtworkToast artwork={toastArtwork} onDismiss={dismissToast} />
    </div>
  );
}
