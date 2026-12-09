import type { ZodType } from 'zod';
import { ApiError, parseApiError } from './api-error';

export type ApiPath = `/api/${string}`;
const timeoutMs = 8_000;

export function apiRequestSignal(caller?: AbortSignal | null): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return caller ? AbortSignal.any([caller, timeout]) : timeout;
}

export async function requestApi<T>(url: string | URL, schema: ZodType<T>, init: RequestInit): Promise<T> {
  const signal = apiRequestSignal(init.signal);
  let response: Response;
  let body: string;

  try {
    response = await fetch(url, { ...init, signal, cache: 'no-store', redirect: 'error' });
    body = await response.text();
  } catch {
    if (init.signal?.aborted) throw init.signal.reason;
    if (signal.aborted) throw new ApiError('TIMEOUT', 0, 'Support API request timed out');
    throw new ApiError('NETWORK_ERROR', 0, 'Support API is unavailable');
  }

  let payload: unknown;
  if (body) {
    try {
      payload = JSON.parse(body);
    } catch {
      if (response.ok) throw new ApiError('INVALID_RESPONSE', response.status, 'Support API returned invalid JSON');
    }
  }

  if (!response.ok) throw parseApiError(response.status, payload);

  const result = schema.safeParse(payload);
  if (!result.success) throw new ApiError('INVALID_RESPONSE', response.status, 'Support API response did not match its contract');
  return result.data;
}
