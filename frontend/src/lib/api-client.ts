import { useAppStore } from '../stores/app-store';

export class ApiClientError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { signal?: AbortSignal } = {},
): Promise<T> {
  const { token, cartSessionToken } = useAppStore.getState();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  headers.set('x-cart-session', cartSessionToken);

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
  });

  const json = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: { code?: string; message?: string; details?: unknown };
  } | null;

  if (!response.ok || !json?.success) {
    throw new ApiClientError(
      response.status,
      json?.error?.code ?? 'REQUEST_FAILED',
      json?.error?.message ?? 'Không thể kết nối máy chủ, vui lòng thử lại',
      json?.error?.details,
    );
  }

  return json.data as T;
}
