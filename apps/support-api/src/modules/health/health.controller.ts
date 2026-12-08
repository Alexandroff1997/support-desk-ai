import {
  Controller,
  Get,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { apiErrorSchema } from '@support-desk/contracts';
import { z } from 'zod';
import { PgService } from '../../platform/db/pg.service';

const healthResponseSchema = z.strictObject({ status: z.literal('ok') });
const readinessQuerySchema = z.strictObject({});
type HealthResponse = z.infer<typeof healthResponseSchema>;

@Controller('health')
export class HealthController {
  constructor(private readonly pg: PgService) {}

  @Get('live')
  @ApiOkResponse({
    description: 'Process is live',
    standardSchema: healthResponseSchema,
  })
  live(): HealthResponse {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOkResponse({
    description: 'PostgreSQL is reachable',
    standardSchema: healthResponseSchema,
  })
  @ApiBadRequestResponse({
    description: 'Unexpected query parameters',
    standardSchema: apiErrorSchema,
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL is unavailable',
    standardSchema: apiErrorSchema,
  })
  async ready(
    @Query({ schema: readinessQuerySchema })
    _query: z.infer<typeof readinessQuerySchema>,
  ): Promise<HealthResponse> {
    if (!(await this.pg.isReady())) {
      throw new ServiceUnavailableException();
    }
    return { status: 'ok' };
  }
}
