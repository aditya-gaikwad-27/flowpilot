import type { ApiResponse } from '@flowpilot/shared';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

let inMemoryAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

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

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const json = (await res.json()) as ApiResponse<{ accessToken: string }>;
      const token = json.data?.accessToken ?? null;
      inMemoryAccessToken = token;
      return token;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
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
