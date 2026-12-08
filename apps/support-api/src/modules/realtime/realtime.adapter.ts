import type { INestApplication } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

export class RealtimeAdapter extends IoAdapter {
  constructor(
    app: INestApplication,
    private readonly origins: string[],
  ) {
    super(app);
  }

  override createIOServer(
    port: number | undefined,
    options?: ServerOptions,
  ): Server {
    const configured: Partial<ServerOptions> = {
      ...options,
      cors: { origin: this.origins, credentials: true },
      allowRequest: (request, callback) => {
        const origin = request.headers.origin;
        const allowed = origin !== undefined && this.origins.includes(origin);
        callback(allowed ? null : 'FORBIDDEN', allowed);
      },
    };
    return super.createIOServer(port, configured as ServerOptions);
  }
}
