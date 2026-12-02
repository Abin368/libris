import type {
  AccessTokenResponse,
  AuthMeResponse,
  BookDiscoveryResponse,
  BookImportResponse,
  BookSearchResponse,
  ProfileResponse,
  ProviderBook,
  StoredBook,
} from '@/lib/types';

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, message: string, body: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

type TokenGetter = () => string | null;
type TokenSetter = (token: string | null) => void;

let getAccessToken: TokenGetter = () => null;
let setAccessToken: TokenSetter = () => undefined;
let refreshInFlight: Promise<string | null> | null = null;

export function bindAuthTokenAccessors(
  getter: TokenGetter,
  setter: TokenSetter,
): void {
  getAccessToken = getter;
  setAccessToken = setter;
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return null;
  }
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      });
      if (!response.ok) {
        setAccessToken(null);
        return null;
      }
      const body = (await response.json()) as AccessTokenResponse;
      setAccessToken(body.accessToken);
      return body.accessToken;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  options: { retryOnUnauthorized?: boolean; auth?: boolean } = {},
): Promise<T> {
  const { retryOnUnauthorized = true, auth = true } = options;
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (auth) {
    const token = getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (response.status === 401 && auth && retryOnUnauthorized) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiFetch<T>(path, init, {
        retryOnUnauthorized: false,
        auth,
      });
    }
  }

  const body = await parseBody(response);
  if (!response.ok) {
    const message =
      typeof body === 'object' &&
      body !== null &&
      'message' in body &&
      typeof (body as { message: unknown }).message === 'string'
        ? (body as { message: string }).message
        : `Request failed (${response.status})`;
    throw new ApiError(response.status, message, body);
  }

  return body as T;
}

export const api = {
  register(email: string, password: string) {
    return apiFetch<{ id: string; email: string }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      { auth: false },
    );
  },

  async login(email: string, password: string) {
    const body = await apiFetch<AccessTokenResponse>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      { auth: false },
    );
    setAccessToken(body.accessToken);
    return body;
  },

  async logout() {
    try {
      await apiFetch<null>('/api/auth/logout', { method: 'POST' }, { auth: false });
    } finally {
      setAccessToken(null);
    }
  },

  me() {
    return apiFetch<AuthMeResponse>('/api/auth/me');
  },

  profile() {
    return apiFetch<ProfileResponse>('/api/users/me');
  },

  discovery(genres?: string) {
    const query = genres ? `?genres=${encodeURIComponent(genres)}` : '';
    return apiFetch<BookDiscoveryResponse>(`/api/books/discovery${query}`);
  },

  search(q: string, startIndex = 0, maxResults = 12) {
    const params = new URLSearchParams({
      q,
      startIndex: String(startIndex),
      maxResults: String(maxResults),
    });
    return apiFetch<BookSearchResponse>(`/api/books/search?${params}`);
  },

  providerBook(volumeId: string) {
    return apiFetch<ProviderBook>(
      `/api/books/provider/google-books/${encodeURIComponent(volumeId)}`,
    );
  },

  storedBook(id: string) {
    return apiFetch<StoredBook>(`/api/books/${encodeURIComponent(id)}`);
  },

  importGoogleBook(volumeId: string) {
    return apiFetch<BookImportResponse>(
      `/api/books/import/google-books/${encodeURIComponent(volumeId)}`,
      { method: 'POST' },
    );
  },
};
