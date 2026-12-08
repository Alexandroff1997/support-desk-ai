import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { User } from '@support-desk/contracts';
import { AuthService } from './auth.service';

export type AuthenticatedRequest = Request & { user: User };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.auth.getTokenFromRequest(request);
    request.user = await this.auth.authenticate(token);
    return true;
  }
}
