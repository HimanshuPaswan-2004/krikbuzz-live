import type {
  AskMatchResponse,
  BallEvent,
  ChatMessage,
  HealthInfo,
  LeaderboardEntry,
  MatchDetailPayload,
  MatchSummary,
  MetricsPayload,
  ModerationLog,
  PredictionBucket,
  PredictionRecord,
  User,
} from '../types';

const TOKEN_KEY = 'krikbuzz_token';
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function getWsBaseUrl(): string {
  const explicit = (import.meta.env.VITE_WS_URL || '').trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  if (API_BASE) {
    try {
      const parsed = new URL(API_BASE);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}/ws`;
    } catch {
      // fall through to same-origin default
    }
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError(
      res.status,
      `API at ${API_BASE || window.location.origin}${path} returned non-JSON (${contentType || 'unknown'}). Configure VITE_API_BASE_URL to your backend HTTPS origin and redeploy.`,
    );
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(res.status, String(data.error || `Request failed (${res.status})`), data);
  }
  return data as T;
}

export const api = {
  health: () => request<HealthInfo>('/api/health'),
  metrics: () => request<MetricsPayload>('/api/metrics'),
  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request<{ user: User }>('/api/auth/me'),
  listMatches: () => request<{ matches: MatchSummary[] }>('/api/matches'),
  getMatch: (id: string) => request<MatchDetailPayload>(`/api/matches/${encodeURIComponent(id)}`),
  getBallsSince: (id: string, since: number) =>
    request<{ balls: BallEvent[]; lastSeq: number }>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${since}`,
    ),
  predict: (id: string, innings: 1 | 2, over: number, bucket: PredictionBucket) =>
    request<{ prediction: PredictionRecord }>(`/api/matches/${encodeURIComponent(id)}/predictions`, {
      method: 'POST',
      body: JSON.stringify({ innings, over, bucket }),
    }),
  myPredictions: (id: string) =>
    request<{ predictions: PredictionRecord[] }>(`/api/matches/${encodeURIComponent(id)}/predictions/me`),
  leaderboard: (id: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${encodeURIComponent(id)}/leaderboard`),
  chatHistory: (id: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat?limit=60`),
  sendChat: (id: string, text: string) =>
    request<{ message: ChatMessage; rateLimit?: { remaining: number; limit: number } }>(
      `/api/matches/${encodeURIComponent(id)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
    ),
  askMatch: (id: string, question: string) =>
    request<AskMatchResponse>(`/api/matches/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  simulateBall: (id: string, override?: Record<string, unknown>) =>
    request<{ ball: BallEvent; status: string }>(`/api/matches/${encodeURIComponent(id)}/simulate`, {
      method: 'POST',
      body: JSON.stringify(override || {}),
    }),
  toggleSimulator: (id: string, running: boolean) =>
    request<{ simulatorRunning: boolean }>(`/api/matches/${encodeURIComponent(id)}/simulator/toggle`, {
      method: 'POST',
      body: JSON.stringify({ running }),
    }),
  resetMatch: (id: string) =>
    request<{ match: MatchSummary }>(`/api/matches/${encodeURIComponent(id)}/reset`, {
      method: 'POST',
    }),
  moderationLogs: (id: string) =>
    request<{ logs: ModerationLog[] }>(`/api/matches/${encodeURIComponent(id)}/moderation-logs`),
  getVapidKey: () => request<{ enabled: boolean; publicKey: string }>('/api/push/public-key'),
  subscribePush: (matchId: string, subscription: PushSubscriptionJSON) =>
    request<{ ok: boolean }>('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ matchId, subscription }),
    }),
};
