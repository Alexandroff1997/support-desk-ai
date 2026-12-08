import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { AppConfig } from '../../config/env.schema';

const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (!unsafeMethods.has(request.method)) {
      return true;
    }

    const origin = request.headers.origin;
    const allowedOrigins = this.config.get('ALLOWED_ORIGINS', { infer: true });
    if (typeof origin === 'string') {
      if (!allowedOrigins.includes(origin)) {
        throw new ForbiddenException();
      }
      return true;
    }

    if (request.headers.cookie || request.headers['sec-fetch-site']) {
      throw new ForbiddenException();
    }
    return true;
  }
}
