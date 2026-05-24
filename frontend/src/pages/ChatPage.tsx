import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ragApi, ticketApi } from "../api/client";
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

// ── 豆包二进制协议工具函数 ────────────────────────────────────────────────────

/**
 * 构造豆包 WebSocket 二进制帧
 * 协议格式：4字节header + optional(event_id 4B + session_id_size 4B + session_id NB) + payload_size 4B + payload
 *
 * Byte 0: 0x11 = protocol_version(0001) | header_size(0001)
 * Byte 1: message_type(0001=full-client) | flags(0100=has_event)
 * Byte 2: serialization(0001=JSON) | compression(0000=none)
 * Byte 3: 0x00 reserved
 */
function buildFrame(eventId: number, sessionId: string, payload: object | null): ArrayBuffer {
  const payloadJson = payload ? JSON.stringify(payload) : "{}";
  const payloadBytes = new TextEncoder().encode(payloadJson);
  const sessionIdBytes = new TextEncoder().encode(sessionId);

  // optional: event(4B) + session_id_size(4B) + session_id(NB)
  const optionalSize = 4 + 4 + sessionIdBytes.length;
  const totalSize = 4 + optionalSize + 4 + payloadBytes.length;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  let offset = 0;

  // header (4 bytes)
  view.setUint8(offset++, 0x11); // version=1, header_size=1
  view.setUint8(offset++, 0x14); // message_type=0001(full-client), flags=0100(has_event)
  view.setUint8(offset++, 0x10); // serialization=0001(JSON), compression=0000(none)
  view.setUint8(offset++, 0x00); // reserved

  // optional: event id (4 bytes, big-endian)
  view.setUint32(offset, eventId, false);
  offset += 4;

  // optional: session id size (4 bytes) + session id bytes
  view.setUint32(offset, sessionIdBytes.length, false);
  offset += 4;
  new Uint8Array(buf, offset, sessionIdBytes.length).set(sessionIdBytes);
  offset += sessionIdBytes.length;

  // payload size (4 bytes) + payload
  view.setUint32(offset, payloadBytes.length, false);
  offset += 4;
  new Uint8Array(buf, offset, payloadBytes.length).set(payloadBytes);

  return buf;
}

/**
 * 构造音频数据帧 (TaskRequest, event=200)
 * Byte 1: message_type=0010(audio-only) | flags=0100(has_event)
 */
function buildAudioFrame(eventId: number, sessionId: string, pcmBuffer: ArrayBuffer): ArrayBuffer {
  const sessionIdBytes = new TextEncoder().encode(sessionId);
  const audioBytes = new Uint8Array(pcmBuffer);

  const optionalSize = 4 + 4 + sessionIdBytes.length;
  const totalSize = 4 + optionalSize + 4 + audioBytes.length;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  let offset = 0;

  view.setUint8(offset++, 0x11);
  view.setUint8(offset++, 0x24); // message_type=0010(audio-only), flags=0100(has_event)
  view.setUint8(offset++, 0x00); // serialization=raw, compression=none
  view.setUint8(offset++, 0x00);

  view.setUint32(offset, eventId, false);
  offset += 4;

  view.setUint32(offset, sessionIdBytes.length, false);
  offset += 4;
  new Uint8Array(buf, offset, sessionIdBytes.length).set(sessionIdBytes);
  offset += sessionIdBytes.length;

  view.setUint32(offset, audioBytes.length, false);
  offset += 4;
  new Uint8Array(buf, offset, audioBytes.length).set(audioBytes);

  return buf;
}

/**
 * 解析服务端返回的二进制帧，提取 event_id、JSON payload 和可选的音频字节
 */
function parseFrame(data: ArrayBuffer): { eventId: number; payload: Record<string, unknown>; audioData?: ArrayBuffer } | null {
  try {
    const view = new DataView(data);
    const msgType = (view.getUint8(1) >> 4) & 0x0f;
    const flags = view.getUint8(1) & 0x0f;

    // error frame (0b1111)
    if (msgType === 0x0f) return null;

    let offset = 4; // skip 4-byte header

    const hasEvent = (flags & 0x04) !== 0;
    let eventId = 0;
    if (hasEvent) {
      eventId = view.getUint32(offset, false);
      offset += 4;
    }

    // audio-only response (0b1011) — extract raw audio bytes from payload
    if (msgType === 0x0b) {
      // skip session_id if present
      if (offset + 4 <= data.byteLength) {
        const sessionIdSize = view.getUint32(offset, false);
        offset += 4 + sessionIdSize;
      }
      // read audio payload
      if (offset + 4 <= data.byteLength) {
        const audioSize = view.getUint32(offset, false);
        offset += 4;
        if (audioSize > 0 && offset + audioSize <= data.byteLength) {
          return { eventId, payload: {}, audioData: data.slice(offset, offset + audioSize) };
        }
      }
      return { eventId, payload: {} };
    }

    // session id size + session id
    if (offset + 4 <= data.byteLength) {
      const sessionIdSize = view.getUint32(offset, false);
      offset += 4 + sessionIdSize;
    }

    // payload size + payload (JSON)
    if (offset + 4 <= data.byteLength) {
      const payloadSize = view.getUint32(offset, false);
      offset += 4;
      if (payloadSize > 0 && offset + payloadSize <= data.byteLength) {
        const payloadBytes = new Uint8Array(data, offset, payloadSize);
        const json = new TextDecoder().decode(payloadBytes);
        return { eventId, payload: JSON.parse(json) };
      }
    }

    return { eventId, payload: {} };
  } catch {
    return null;
  }
}

// ── 豆包事件 ID 常量 ──────────────────────────────────────────────────────────
const EV_START_CONNECTION = 1;
// const EV_START_SESSION = 100; // handled by backend proxy
const EV_TASK_REQUEST = 200;   // 音频上传
const EV_SESSION_STARTED = 150;
const EV_TTS_RESPONSE = 352;      // TTS 音频 chunk
const EV_TTS_RESPONSE_END = 359;  // TTS 本轮结束，可以拼接播放
const EV_ASR_INFO = 450;          // 用户开始说话
const EV_ASR_RESPONSE = 451;      // 识别文本
const EV_ASR_ENDED = 459;         // 用户说话结束
const EV_CHAT_RESPONSE = 550;     // 模型回复文本

// ── 主组件 ────────────────────────────────────────────────────────────────────

export default function ChatPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as ChatPageState | null;

  // ── Live mode state ──────────────────────────────────────────────────────
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [volume, setVolume] = useState(0.5);
  const [toastArtwork, setToastArtwork] = useState<Artwork | null>(null);
  const [conversation, setConversation] = useState<ConversationMessage[]>(
    state?.conversation ?? []
  );
  const conversationRef = useRef<ConversationMessage[]>(state?.conversation ?? []);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string>(Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  // TTS 音频播放
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const ttsChunksRef = useRef<ArrayBuffer[]>([]);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const activeSourceNodesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  // ── Summary mode state ───────────────────────────────────────────────────
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioReady, setAudioReady] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [pollCount, setPollCount] = useState(0);

  // ── Redirect guard ───────────────────────────────────────────────────────
  useEffect(() => {
    if (!state) navigate("/", { replace: true });
  }, [state, navigate]);

  // ── Keep conversationRef in sync ─────────────────────────────────────────
  useEffect(() => {
    conversationRef.current = conversation;
  }, [conversation]);

  // ── 播放 TTS 音频（OGG/Opus 二进制） ────────────────────────────────────
  const playTtsChunk = useCallback(async (audioData: ArrayBuffer) => {
    console.log(`[TTS] chunk received: ${audioData.byteLength} bytes`);
    try {
      if (!ttsCtxRef.current) {
        ttsCtxRef.current = new AudioContext();
      }
      const ctx = ttsCtxRef.current;
      const decoded = await ctx.decodeAudioData(audioData.slice(0));
      console.log(`[TTS] decoded: ${decoded.duration.toFixed(2)}s`);
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(ctx.destination);
      source.start();
      activeSourceNodesRef.current.add(source);
      setIsAiSpeaking(true);
      source.onended = () => {
        activeSourceNodesRef.current.delete(source);
        if (activeSourceNodesRef.current.size === 0) {
          setIsAiSpeaking(false);
        }
      };
    } catch (e) {
      console.error("[TTS] decode failed:", e);
    }
  }, []);

  // ── 注入画作上下文（通过 ChatTextQuery 文本输入） ────────────────────────
  const injectArtworkContext = useCallback((artwork: Artwork) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    // 立即打断正在播放的 TTS 语音，避免两个声音叠加
    ttsChunksRef.current = [];
    activeSourceNodesRef.current.forEach((node) => {
      try { node.stop(); } catch { /* already stopped */ }
    });
    activeSourceNodesRef.current.clear();
    setIsAiSpeaking(false);

    const text = `[系统提示] 访客刚刚扫描了画作「${artwork.title}」（${artwork.artist}）的 NFC 标签。画作位置：${artwork.location}。画作描述：${artwork.description}。请主动为访客介绍这件作品。`;
    // 使用 ChatTextQuery (501) 注入文本
    ws.send(buildFrame(501, sessionIdRef.current, { content: text }));
  }, []);

  // ── BroadcastChannel: 监听画作 NFC ──────────────────────────────────────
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
        // 静默失败
      }
    };

    // 备用机制：监听 localStorage storage 事件（BroadcastChannel 在某些移动浏览器不可靠）
    const handleStorage = async (event: StorageEvent) => {
      if (event.key !== "artsense_nfc_data" || !event.newValue) return;
      try {
        const data = JSON.parse(event.newValue);
        if (data.type !== "ARTWORK_NFC") return;
        const { artwork_id, tenant_id } = data;
        const { data: artwork } = await ragApi.getArtwork(artwork_id, tenant_id);
        setToastArtwork(artwork);
        injectArtworkContext(artwork);
      } catch {
        // 静默失败
      }
    };
    window.addEventListener("storage", handleStorage);

    return () => {
      channel.close();
      window.removeEventListener("storage", handleStorage);
    };
  }, [state, injectArtworkContext]);

  // ── 处理服务端事件 ───────────────────────────────────────────────────────
  const handleServerEvent = useCallback((eventId: number, payload: Record<string, unknown>, audioData?: ArrayBuffer) => {
    console.log(`[WS] event=${eventId}`, audioData ? `audio=${audioData.byteLength}B` : "");
    switch (eventId) {
      case EV_SESSION_STARTED:
        setStatus("connected");
        // 触发 AI 主动开口（仅首次对话，无历史记录时）
        if (conversationRef.current.length === 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          console.log("[DEBUG] sending greeting 501, wsState=", wsRef.current?.readyState, "sessionId=", sessionIdRef.current);
          wsRef.current.send(buildFrame(501, sessionIdRef.current, { content: "请开始介绍本次展览。" }));
        } else {
          console.log("[DEBUG] skipping greeting, history=", conversationRef.current.length, "wsState=", wsRef.current?.readyState);
        }
        break;

      case EV_TTS_RESPONSE:
        if (audioData) ttsChunksRef.current.push(audioData);
        break;

      case EV_TTS_RESPONSE_END: {
        // 拼接所有 chunk 成完整 OGG 文件再解码
        const chunks = ttsChunksRef.current;
        ttsChunksRef.current = [];
        if (chunks.length > 0) {
          const totalLen = chunks.reduce((s, b) => s + b.byteLength, 0);
          const combined = new Uint8Array(totalLen);
          let off = 0;
          for (const c of chunks) { combined.set(new Uint8Array(c), off); off += c.byteLength; }
          playTtsChunk(combined.buffer);
        }
        break;
      }

      case EV_ASR_INFO:
        // 用户开始说话，打断 TTS 并清空缓冲
        ttsChunksRef.current = [];
        activeSourceNodesRef.current.forEach((node) => {
          try { node.stop(); } catch { /* already stopped */ }
        });
        activeSourceNodesRef.current.clear();
        setIsAiSpeaking(false);
        break;

      case EV_ASR_RESPONSE: {
        const results = payload.results as Array<{ text: string; is_interim: boolean }> | undefined;
        if (results?.[0]?.text) setVolume(0.8);
        break;
      }

      case EV_ASR_ENDED:
        setVolume(0.3);
        break;

      case EV_CHAT_RESPONSE: {
        const content = payload.content as string | undefined;
        if (content) {
          setConversation((prev) => [
            ...prev,
            { role: "assistant", content, timestamp: new Date().toISOString() },
          ]);
        }
        break;
      }
    }
  }, [playTtsChunk]);

  // ── 启动豆包 WebSocket 连接（通过后端代理） ──────────────────────────────
  const startLiveSession = useCallback(async () => {
    if (!state) return;
    setStatus("connecting");
    try {
      // 连接后端 WebSocket 代理，由后端注入鉴权 header 并自动发送 StartSession
      const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";
      const wsBase = BASE_URL.replace(/^http/, "ws");
      const wsUrl = `${wsBase}/realtime/ws?tenant_id=${encodeURIComponent(state.tenantId)}`;
      const wsConn = new WebSocket(wsUrl);
      wsRef.current = wsConn;
      wsConn.binaryType = "arraybuffer";

      wsConn.onopen = () => {
        // 发送 StartConnection (event=1)，后端会转发并自动注入 StartSession
        wsConn.send(buildConnectFrame(EV_START_CONNECTION, {}));
      };

      wsConn.onmessage = async (event) => {
        // 后端发来的文本消息：session_info
        if (typeof event.data === "string") {
          try {
            const msg = JSON.parse(event.data) as { type: string; session_id: string };
            if (msg.type === "session_info") {
              sessionIdRef.current = msg.session_id;

              // 恢复历史对话（ConversationCreate event=510）
              const history = conversationRef.current;
              if (history.length >= 2) {
                const pairs = history.slice(0, Math.floor(history.length / 2) * 2);
                wsConn.send(buildFrame(510, msg.session_id, {
                  items: pairs.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", text: m.content })),
                }));
              }

              // 启动麦克风
              try {
                await startMicrophone(wsConn, msg.session_id);
              } catch {
                setStatus("error");
                wsConn.close();
              }
            }
          } catch {
            // 忽略非 JSON 文本消息
          }
          return;
        }

        if (!(event.data instanceof ArrayBuffer)) return;
        const frame = parseFrame(event.data);
        if (frame) handleServerEvent(frame.eventId, frame.payload, frame.audioData);
      };

      wsConn.onerror = () => setStatus("error");
      wsConn.onclose = () => {
        setStatus((s) => (s === "connected" ? "ended" : s === "connecting" ? "error" : s));
        stopMicrophone();
      };
    } catch {
      setStatus("error");
    }
  }, [state, handleServerEvent]);

  // ── 麦克风采集，发送 PCM16 音频 ─────────────────────────────────────────
  const startMicrophone = async (ws: WebSocket, sessionId: string) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaStreamRef.current = stream;
    const ctx = new AudioContext({ sampleRate: 16000 });
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    // NOTE: ScriptProcessorNode is deprecated. Migrate to AudioWorkletNode before production.
    const processor = ctx.createScriptProcessor(512, 1, 1); // 512 samples = 32ms @16kHz ≈ 20ms 推荐包大小
    processorRef.current = processor;

    processor.onaudioprocess = (e) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const rms = Math.sqrt(input.reduce((s, v) => s + v * v, 0) / input.length);
      setVolume(Math.min(1, rms * 8));

      // 转换为 PCM16 小端序
      const pcm = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) {
        pcm[i] = Math.max(-32768, Math.min(32767, input[i] * 32768));
      }
      ws.send(buildAudioFrame(EV_TASK_REQUEST, sessionId, pcm.buffer));
    };

    source.connect(processor);
    processor.connect(ctx.destination);
  };

  const stopMicrophone = () => {
    processorRef.current?.disconnect();
    audioCtxRef.current?.close();
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    ttsCtxRef.current?.close();
  };

  const dismissToast = useCallback(() => setToastArtwork(null), []);

  const handleScreenTap = useCallback(() => {
    activeSourceNodesRef.current.forEach((node) => {
      try { node.stop(); } catch { /* already stopped */ }
    });
    activeSourceNodesRef.current.clear();
    ttsChunksRef.current = [];
    setIsAiSpeaking(false);
  }, []);

  // ── 自动启动 ─────────────────────────────────────────────────────────────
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

  // ── Summary mode: 轮询等待音频 ───────────────────────────────────────────
  useEffect(() => {
    if (state?.mode !== "summary") return;
    if (state.audioUrl) { setAudioReady(true); return; }
    if (pollCount >= 30) return;
    const timer = setTimeout(async () => {
      try {
        const { data } = await ticketApi.get(state.ticketId, state.tenantId);
        if (data.audio_url) {
          navigate("/chat", { replace: true, state: { ...state, audioUrl: data.audio_url } });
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

  useEffect(() => {
    if (audioReady && state?.audioUrl && audioRef.current) {
      audioRef.current.play().then(() => setAudioPlaying(true)).catch(() => {});
    }
  }, [audioReady, state?.audioUrl]);

  if (!state) return null;

  // ── Summary mode UI ──────────────────────────────────────────────────────
  if (state.mode === "summary") {
    return (
      <div style={pageStyle}>
        <h1 style={titleStyle}>参观回顾</h1>
        <p style={{ color: "#888", fontSize: "0.85rem", maxWidth: "320px" }}>
          {state.visitDate} 的参观记录
        </p>
        {!audioReady ? (
          <>
            <Waveform active={false} />
            <p style={{ color: "#666", fontSize: "0.85rem" }}>正在生成参观回顾，请稍候...</p>
          </>
        ) : (
          <>
            <Waveform active={audioPlaying} volume={0.6} />
            {state.audioUrl && (
              <audio
                ref={audioRef}
                src={`${import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000"}${state.audioUrl}`}
                onEnded={() => setAudioPlaying(false)}
                onPlay={() => setAudioPlaying(true)}
                onPause={() => setAudioPlaying(false)}
                controls
                style={{ width: "100%", maxWidth: "320px", accentColor: "#c9a96e" }}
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
    <div style={pageStyle}>
      {isAiSpeaking && (
        <div
          onClick={handleScreenTap}
          onTouchStart={(e) => { e.preventDefault(); handleScreenTap(); }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleScreenTap(); }}
          tabIndex={0}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "transparent",
            cursor: "default",
          }}
          aria-label="点击任意位置打断语音"
          role="button"
        />
      )}
      <p style={brandStyle}>ArtSense</p>
      <h1 style={titleStyle}>艺术导览</h1>
      <div style={{ color: "#888", fontSize: "0.85rem" }}>
        {status === "connecting" && "正在连接..."}
        {status === "connected" && (isAiSpeaking ? "点击屏幕可打断" : "请开口说话")}
        {status === "error" && "连接失败，请刷新重试"}
        {status === "ended" && "对话已结束"}
        {status === "idle" && "准备中..."}
      </div>
      <Waveform active={status === "connected" || isAiSpeaking} volume={volume} />
      <ArtworkToast artwork={toastArtwork} onDismiss={dismissToast} />
    </div>
  );
}

// ── Connect 类事件帧（无 session id） ────────────────────────────────────────
function buildConnectFrame(eventId: number, payload: object): ArrayBuffer {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  // connect 类事件：optional 只有 event(4B)，无 session id
  const totalSize = 4 + 4 + 4 + payloadBytes.length;
  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  let offset = 0;
  view.setUint8(offset++, 0x11);
  view.setUint8(offset++, 0x14); // full-client + has_event
  view.setUint8(offset++, 0x10); // JSON, no compression
  view.setUint8(offset++, 0x00);
  view.setUint32(offset, eventId, false); offset += 4;
  view.setUint32(offset, payloadBytes.length, false); offset += 4;
  new Uint8Array(buf, offset, payloadBytes.length).set(payloadBytes);
  return buf;
}

// ── 样式常量 ─────────────────────────────────────────────────────────────────
const pageStyle: React.CSSProperties = {
  minHeight: "100vh", background: "#111", color: "#f0e6d3",
  fontFamily: "'Noto Serif SC', serif", display: "flex",
  flexDirection: "column", alignItems: "center", justifyContent: "center",
  padding: "2rem", gap: "2rem", textAlign: "center",
};
const titleStyle: React.CSSProperties = {
  color: "#c9a96e", fontSize: "1.4rem", margin: 0, letterSpacing: "0.1em",
};
const brandStyle: React.CSSProperties = {
  color: "#888", fontSize: "0.75rem", margin: 0, letterSpacing: "0.3em", textTransform: "uppercase",
};
