import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PgService } from '../../platform/db/pg.service';

@Controller('health')
export class HealthController {
  constructor(private readonly pg: PgService) {}

  @Get('live')
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready() {
    if (!(await this.pg.isReady())) {
      throw new ServiceUnavailableException({ status: 'unavailable' });
    }
    return { status: 'ok' };
  }
}
