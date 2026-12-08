import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { apiErrorSchema, type ApiError } from '@support-desk/contracts';

const errorsByStatus: Partial<Record<number, ApiError>> = {
  400: { code: 'VALIDATION_ERROR', message: 'Invalid request' },
  401: { code: 'UNAUTHENTICATED', message: 'Authentication required' },
  403: { code: 'FORBIDDEN', message: 'Access denied' },
  404: { code: 'NOT_FOUND', message: 'Resource not found' },
  409: {
    code: 'CONFLICT',
    message: 'Request conflicts with the current state',
  },
  429: { code: 'RATE_LIMITED', message: 'Too many requests' },
  503: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' },
};

const internalError: ApiError = {
  code: 'INTERNAL_ERROR',
  message: 'Internal server error',
};
const requestError: ApiError = {
  code: 'HTTP_ERROR',
  message: 'Request failed',
};

function getStatus(exception: unknown): number {
  let status: unknown;
  if (exception instanceof HttpException) {
    status = exception.getStatus();
  } else if (
    exception &&
    typeof exception === 'object' &&
    'statusCode' in exception
  ) {
    status = exception.statusCode;
  }
  return typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 400 &&
    status < 600
    ? status
    : 500;
}

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const status = getStatus(exception);
    if (status >= 500 && !(exception instanceof HttpException)) {
      this.logger.error(
        'Unhandled HTTP exception',
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    const { httpAdapter } = this.adapterHost;
    const response = host.switchToHttp().getResponse<unknown>();
    if (httpAdapter.isHeadersSent(response)) {
      httpAdapter.end(response);
      return;
    }

    const explicitError =
      exception instanceof HttpException && status < 500
        ? apiErrorSchema.safeParse(exception.getResponse())
        : undefined;
    const fallback =
      errorsByStatus[status] ?? (status < 500 ? requestError : internalError);
    httpAdapter.reply(
      response,
      explicitError?.success ? explicitError.data : fallback,
      status,
    );
  }
}
