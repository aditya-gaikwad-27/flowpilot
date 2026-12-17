import type { ApiResponse, PublicUser } from '@flowpilot/shared';

function resolveApiBase(raw?: string): string {
  const trimmed = (raw || 'http://localhost:4000/api/v1').replace(/\/+$/, '');
  return trimmed.endsWith('/api/v1') ? trimmed : `${trimmed}/api/v1`;
}

const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL);

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<{ accessToken: string; user: PublicUser } | null> | null =
  null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export async function refreshSession(): Promise<{
  accessToken: string;
  user: PublicUser;
} | null> {
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 65000);
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
      });
      if (!res.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const json = (await res.json()) as ApiResponse<{
        accessToken: string;
        user: PublicUser;
      }>;
      const data = json.data;
      if (!data?.accessToken || !data?.user) {
        inMemoryAccessToken = null;
        return null;
      }
      inMemoryAccessToken = data.accessToken;
      return data;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      clearTimeout(timer);
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function refreshAccessToken(): Promise<string | null> {
  const session = await refreshSession();
  return session?.accessToken ?? null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRetry?: boolean } = {}
): Promise<T> {
  const { skipAuthRetry, headers, ...rest } = options;
  const url = `${API_BASE}${path}`;

  const makeHeaders = (token: string | null): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers ?? {}),
  });

  let res = await fetch(url, {
    ...rest,
    credentials: 'include',
    headers: makeHeaders(inMemoryAccessToken),
  });

  if (res.status === 401 && !skipAuthRetry) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      res = await fetch(url, {
        ...rest,
        credentials: 'include',
        headers: makeHeaders(newToken),
      });
    }
  }

  const json = (await res.json().catch(() => ({
    success: false,
    error: { code: 'PARSE_ERROR', message: `HTTP ${res.status}` },
  }))) as ApiResponse<T>;

  if (!res.ok || !json.success) {
    throw new ApiClientError(
      res.status,
      json.error?.code ?? 'REQUEST_FAILED',
      json.error?.message ?? 'Request failed'
    );
  }

  return json.data as T;
}
