import { Injectable } from '@nestjs/common';
import { RedisService } from '../../platform/redis/redis.service';

const presenceTtlMs = 45_000;
export const presenceRefreshMs = 15_000;

@Injectable()
export class PresenceService {
  constructor(private readonly redis: RedisService) {}

  async refresh(agentId: string, socketId: string): Promise<void> {
    const client = this.readyClient();
    if (!client) return;
    const key = this.key(agentId);
    const now = Date.now();
    try {
      await client
        .multi()
        .zRemRangeByScore(key, '-inf', now)
        .zAdd(key, { score: now + presenceTtlMs, value: socketId })
        .pExpire(key, presenceTtlMs)
        .exec();
    } catch {
      // Presence leases will be refreshed after Redis reconnects.
    }
  }

  async remove(agentId: string, socketId: string): Promise<void> {
    try {
      await this.readyClient()?.zRem(this.key(agentId), socketId);
    } catch {
      // A failed removal expires with the socket lease.
    }
  }

  async isOnline(agentId: string): Promise<boolean | null> {
    const client = this.readyClient();
    if (!client) return null;
    try {
      return (
        (await client.zCount(this.key(agentId), Date.now() + 1, '+inf')) > 0
      );
    } catch {
      return null;
    }
  }

  private readyClient() {
    const client = this.redis.client;
    return client?.isReady
      ? client.withCommandOptions({ timeout: 250, rejectInFlight: true })
      : undefined;
  }

  private key(agentId: string): string {
    return `support:presence:agent:${agentId}`;
  }
}
