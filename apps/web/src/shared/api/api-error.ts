import { apiErrorSchema, type ApiErrorCode } from '@support-desk/contracts';

type ClientErrorCode = ApiErrorCode | 'NETWORK_ERROR' | 'TIMEOUT' | 'INVALID_RESPONSE';

export class ApiError extends Error {
  constructor(
    public readonly code: ClientErrorCode,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function parseApiError(status: number, payload: unknown): ApiError {
  const result = apiErrorSchema.safeParse(payload);
  if (result.success) return new ApiError(result.data.code, status, result.data.message);

  return new ApiError('HTTP_ERROR', status, `Support API returned HTTP ${status}`);
}
