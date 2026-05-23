import axios from "axios";
import type { AxiosInstance } from "axios";

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

// ── Axios 实例 ────────────────────────────────────────────────────────────────

const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" },
});

// 自动附加 JWT token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("artsense_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      localStorage.removeItem("artsense_token");
      window.location.href = "/admin";
    }
    return Promise.reject(error);
  }
);

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface Exhibition {
  id: string;
  tenant_id: string;
  name: string;
  location: string;
  open_hours: string;
  description: string;
  updated_at: string;
}

export interface ExhibitionUpdate {
  name?: string;
  location?: string;
  open_hours?: string;
  description?: string;
}

export interface Artwork {
  id: string;
  tenant_id: string;
  title: string;
  artist: string;
  location: string;
  description: string;
  image_url: string;
  created_at: string;
}

export interface ArtworkCreate {
  id: string;
  title: string;
  artist?: string;
  location?: string;
  description?: string;
  image_url?: string;
}

export interface ArtworkUpdate {
  title?: string;
  artist?: string;
  location?: string;
  description?: string;
  image_url?: string;
}

export interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
  timestamp?: string;
}

export interface TicketOut {
  id: string;
  tenant_id: string;
  visit_date: string;
  mode: "live" | "summary";
  conversation?: ConversationMessage[];
  audio_url?: string;
}

export interface RAGSearchResult {
  artwork_id: string;
  title: string;
  artist: string;
  description: string;
  score: number;
}

export interface RealtimeTokenResponse {
  system_role: string;
}

export interface ImageUploadResponse {
  url: string;
}

// ── Auth API ──────────────────────────────────────────────────────────────────

export const authApi = {
  register: (name: string, email: string, password: string) =>
    api.post<TokenResponse>("/auth/register", { name, email, password }),

  login: (email: string, password: string) =>
    api.post<TokenResponse>("/auth/login", { email, password }),
};

// ── Exhibition API ────────────────────────────────────────────────────────────

export const exhibitionApi = {
  get: () => api.get<Exhibition>("/exhibition"),
  update: (data: ExhibitionUpdate) => api.put<Exhibition>("/exhibition", data),
  create: (data: ExhibitionUpdate) => api.post<Exhibition>("/exhibition", data),
};

// ── Artwork API ───────────────────────────────────────────────────────────────

export const artworkApi = {
  list: () => api.get<Artwork[]>("/artworks"),
  create: (data: ArtworkCreate) => api.post<Artwork>("/artworks", data),
  update: (id: string, data: ArtworkUpdate) =>
    api.put<Artwork>(`/artworks/${id}`, data),
  delete: (id: string) => api.delete(`/artworks/${id}`),
  import: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post<{ imported: number }>("/artworks/import", form);
  },
  uploadImage: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post<ImageUploadResponse>("/artworks/upload-image", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
};

// ── RAG API ───────────────────────────────────────────────────────────────────

export const ragApi = {
  getArtwork: (artworkId: string, tenantId: string) =>
    api.get<Artwork>(`/rag/artwork/${artworkId}`, { params: { tenant_id: tenantId } }),

  search: (query: string, tenantId: string, nResults = 5) =>
    api.post<RAGSearchResult[]>("/rag/search", {
      query,
      tenant_id: tenantId,
      n_results: nResults,
    }),

  getExhibition: (tenantId: string) =>
    api.get<Exhibition>(`/rag/exhibition/${tenantId}`),
};

// ── Ticket API ────────────────────────────────────────────────────────────────

export const ticketApi = {
  get: (ticketId: string, tenantId: string) =>
    api.get<TicketOut>(`/ticket/${ticketId}`, { params: { tenant_id: tenantId } }),

  appendConversation: (
    ticketId: string,
    tenantId: string,
    messages: ConversationMessage[]
  ) =>
    api.post(`/ticket/${ticketId}/conversation`, { messages }, {
      params: { tenant_id: tenantId },
    }),
};

// ── Realtime API ──────────────────────────────────────────────────────────────

export const realtimeApi = {
  getToken: (tenantId: string) =>
    api.get<RealtimeTokenResponse>("/realtime/token", {
      params: { tenant_id: tenantId },
    }),
};

export default api;
