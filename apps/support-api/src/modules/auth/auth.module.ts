import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PgModule } from '../../platform/db/pg.module';
import { AuthController, MeController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionGuard } from './session.guard';
import { OriginGuard } from './origin.guard';

@Module({
  imports: [PgModule],
  controllers: [AuthController, MeController],
  providers: [
    AuthService,
    SessionGuard,
    { provide: APP_GUARD, useClass: OriginGuard },
  ],
  exports: [AuthService, SessionGuard],
})
export class AuthModule {}
