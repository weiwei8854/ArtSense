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
 * 解析服务端返回的二进制帧，提取 event_id 和 JSON payload
 */
function parseFrame(data: ArrayBuffer): { eventId: number; payload: Record<string, unknown> } | null {
  try {
    const view = new DataView(data);
    // byte 1: message_type (high 4 bits)
    const msgType = (view.getUint8(1) >> 4) & 0x0f;
    // byte 1: flags (low 4 bits)
    const flags = view.getUint8(1) & 0x0f;

    // error frame (0b1111)
    if (msgType === 0x0f) return null;

    let offset = 4; // skip 4-byte header

    // flags=0100 means event field present
    const hasEvent = (flags & 0x04) !== 0;
    let eventId = 0;
    if (hasEvent) {
      eventId = view.getUint32(offset, false);
      offset += 4;
    }

    // audio-only response (0b1011) — no JSON payload
    if (msgType === 0x0b) {
      return { eventId, payload: {} };
    }

    // session id size + session id
    if (offset + 4 <= data.byteLength) {
      const sessionIdSize = view.getUint32(offset, false);
      offset += 4 + sessionIdSize;
    }

    // payload size + payload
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
const EV_START_SESSION = 100;
const EV_FINISH_SESSION = 102;
const EV_TASK_REQUEST = 200;   // 音频上传
const EV_SESSION_STARTED = 150;
const EV_TTS_RESPONSE = 352;   // 服务端返回音频
const EV_ASR_INFO = 450;       // 用户开始说话
const EV_ASR_RESPONSE = 451;   // 识别文本
const EV_ASR_ENDED = 459;      // 用户说话结束
const EV_CHAT_RESPONSE = 550;  // 模型回复文本

// ── 主组件 ────────────────────────────────────────────────────────────────────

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
  const sessionIdRef = useRef<string>(crypto.randomUUID());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  // TTS 音频播放
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);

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
    try {
      if (!ttsCtxRef.current) {
        ttsCtxRef.current = new AudioContext();
      }
      const ctx = ttsCtxRef.current;
      const decoded = await ctx.decodeAudioData(audioData.slice(0));
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(ctx.destination);
      source.start();
      ttsSourceRef.current = source;
      setIsSpeaking(true);
      source.onended = () => setIsSpeaking(false);
    } catch {
      // 静默失败，部分 chunk 可能不完整
    }
  }, []);

  // ── 注入画作上下文（通过 ChatTextQuery 文本输入） ────────────────────────
  const injectArtworkContext = useCallback((artwork: Artwork) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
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
    return () => channel.close();
  }, [state, injectArtworkContext]);

  // ── 处理服务端事件 ───────────────────────────────────────────────────────
  const handleServerEvent = useCallback((eventId: number, payload: Record<string, unknown>, rawData: ArrayBuffer) => {
    switch (eventId) {
      case EV_SESSION_STARTED:
        setStatus("connected");
        break;

      case EV_TTS_RESPONSE:
        // 服务端返回 OGG/Opus 音频二进制，直接播放
        playTtsChunk(rawData);
        break;

      case EV_ASR_INFO:
        // 用户开始说话，打断当前 TTS 播放
        ttsSourceRef.current?.stop();
        setIsSpeaking(false);
        break;

      case EV_ASR_RESPONSE: {
        // 实时识别文本，更新音量指示
        const results = payload.results as Array<{ text: string; is_interim: boolean }> | undefined;
        if (results?.[0]?.text) setVolume(0.8);
        break;
      }

      case EV_ASR_ENDED:
        setVolume(0.3);
        break;

      case EV_CHAT_RESPONSE: {
        // 模型回复文本，追加到对话历史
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

  // ── 启动豆包 WebSocket 连接 ──────────────────────────────────────────────
  const startLiveSession = useCallback(async () => {
    if (!state) return;
    setStatus("connecting");
    try {
      const { data: cfg } = await realtimeApi.getToken(state.tenantId);
      const sessionId = sessionIdRef.current;

      // 注意：浏览器 WebSocket API 不支持自定义 headers，
      // 需要通过 URL query string 传递鉴权参数
      const wsUrl = `${cfg.ws_url}?X-Api-App-ID=${encodeURIComponent(cfg.app_id)}&X-Api-Access-Key=${encodeURIComponent(cfg.access_key)}&X-Api-Resource-Id=${encodeURIComponent(cfg.resource_id)}&X-Api-App-Key=${encodeURIComponent(cfg.app_key)}`;
      const wsConn = new WebSocket(wsUrl);
      wsRef.current = wsConn;

      wsConn.binaryType = "arraybuffer";

      wsConn.onopen = async () => {
        // Step 1: StartConnection (event=1)，Connect 类事件，无 session id
        const connFrame = buildConnectFrame(EV_START_CONNECTION, {});
        wsConn.send(connFrame);

        // Step 2: StartSession (event=100)，注入 system_role 和模型版本
        const startPayload = {
          dialog: {
            system_role: cfg.system_role,
            speaking_style: "你说话亲切自然，像一位博学的艺术导览员。",
            extra: {
              model: "1.2.1.1", // O2.0 版本
            },
          },
          tts: {
            speaker: "zh_female_vv_jupiter_bigtts",
          },
          asr: {
            audio_info: {
              format: "pcm",
              sample_rate: 16000,
              channel: 1,
            },
          },
        };
        wsConn.send(buildFrame(EV_START_SESSION, sessionId, startPayload));

        // Step 3: 恢复历史对话（通过 ConversationCreate event=510）
        const history = conversationRef.current;
        if (history.length >= 2) {
          // 必须是完整 QA 对，取偶数条
          const pairs = history.slice(0, Math.floor(history.length / 2) * 2);
          wsConn.send(buildFrame(510, sessionId, {
            items: pairs.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", text: m.content })),
          }));
        }

        // Step 4: 启动麦克风
        try {
          await startMicrophone(wsConn, sessionId);
        } catch {
          setStatus("error");
          wsConn.close();
        }
      };

      wsConn.onmessage = (event) => {
        if (!(event.data instanceof ArrayBuffer)) return;
        const frame = parseFrame(event.data);
        if (frame) handleServerEvent(frame.eventId, frame.payload, event.data);
      };

      wsConn.onerror = () => setStatus("error");
      wsConn.onclose = () => {
        setStatus((s) => s === "connected" ? "ended" : s);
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
    ttsSourceRef.current?.stop();
    ttsCtxRef.current?.close();
  };

  // ── 结束对话 ─────────────────────────────────────────────────────────────
  const endSession = useCallback(async () => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      // 发送 FinishSession (102)
      ws.send(buildFrame(EV_FINISH_SESSION, sessionIdRef.current, {}));
      setTimeout(() => ws.close(), 500);
    }
    stopMicrophone();
    if (state && conversationRef.current.length > 0) {
      try {
        await ticketApi.appendConversation(state.ticketId, state.tenantId, conversationRef.current);
      } catch {
        // 静默失败
      }
    }
    setStatus("ended");
  }, [state]);

  const dismissToast = useCallback(() => setToastArtwork(null), []);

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
      <h1 style={titleStyle}>艺术导览</h1>
      <div style={{ color: "#888", fontSize: "0.85rem" }}>
        {status === "connecting" && "正在连接..."}
        {status === "connected" && (isSpeaking ? "正在聆听..." : "请开口说话")}
        {status === "error" && "连接失败，请刷新重试"}
        {status === "ended" && "对话已结束"}
        {status === "idle" && "准备中..."}
      </div>
      <Waveform active={status === "connected" || isSpeaking} volume={volume} />
      {status === "connected" && (
        <button onClick={endSession} style={btnStyle}>结束对话</button>
      )}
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
const btnStyle: React.CSSProperties = {
  background: "transparent", border: "1px solid #c9a96e", color: "#c9a96e",
  padding: "0.6rem 2rem", borderRadius: "24px", cursor: "pointer",
  fontSize: "0.9rem", letterSpacing: "0.05em",
};
