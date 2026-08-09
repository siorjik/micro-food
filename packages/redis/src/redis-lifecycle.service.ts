import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common'
import { REDIS_CLIENT } from './redis.constants.js'
import type { RedisClient } from './redis.types.js'

@Injectable()
export class RedisLifecycleService implements OnApplicationShutdown {
  private readonly logger = new Logger(RedisLifecycleService.name)

  constructor(@Inject(REDIS_CLIENT) private readonly client: RedisClient) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.client.status === 'end') {
      return
    }

    try {
      await this.client.quit()
      this.logger.log('Redis connection closed')
    } catch (error: unknown) {
      this.client.disconnect()
      this.logger.warn(error instanceof Error ? error.message : 'Redis connection closed forcefully')
    }
  }
}
