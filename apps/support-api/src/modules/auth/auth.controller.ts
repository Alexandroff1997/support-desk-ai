import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import {
  apiErrorSchema,
  loginRequestSchema,
  loginResponseSchema,
  meResponseSchema,
  sessionCookieName,
} from '@support-desk/contracts';
import type { LoginRequest, User } from '@support-desk/contracts';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { SessionGuard } from './session.guard';
import type { AuthenticatedRequest } from './session.guard';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    description: 'Authenticated user',
    standardSchema: loginResponseSchema,
  })
  @ApiBadRequestResponse({
    description: 'Invalid request body',
    standardSchema: apiErrorSchema,
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid email or password',
    standardSchema: apiErrorSchema,
  })
  @ApiTooManyRequestsResponse({
    description: 'Login rate limit exceeded',
    standardSchema: apiErrorSchema,
  })
  async login(
    @Body({ schema: loginRequestSchema }) credentials: LoginRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: User }> {
    const result = await this.auth.login(credentials, request.ip ?? 'unknown');
    response.cookie(sessionCookieName, result.token, this.auth.cookieOptions());
    return { user: result.user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(sessionCookieName)
  @ApiNoContentResponse({ description: 'Session revoked and cookie cleared' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(this.auth.getTokenFromRequest(request));
    response.clearCookie(sessionCookieName, this.auth.cookieClearOptions());
  }
}

@Controller('api')
export class MeController {
  @Get('me')
  @UseGuards(SessionGuard)
  @ApiCookieAuth(sessionCookieName)
  @ApiOkResponse({
    description: 'Authenticated user',
    standardSchema: meResponseSchema,
  })
  @ApiUnauthorizedResponse({
    description: 'Session is absent, expired or revoked',
    standardSchema: apiErrorSchema,
  })
  me(@Req() request: AuthenticatedRequest): { user: User } {
    return { user: request.user };
  }
}
