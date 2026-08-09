import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { REDIS_CLIENT, type RedisClient } from '@food/redis'
import { RedisThrottlerStorage } from './redis-throttler.storage'

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, REDIS_CLIENT],
      useFactory: (configService: ConfigService, redis: RedisClient) => ({
        storage: new RedisThrottlerStorage(redis),
        throttlers: [
          {
            name: 'default',
            ttl: getPositiveInteger(configService, 'THROTTLE_TTL_MS', 60_000),
            limit: getPositiveInteger(configService, 'THROTTLE_LIMIT', 100),
            blockDuration: getPositiveInteger(configService, 'THROTTLE_BLOCK_DURATION_MS', 60_000)
          }
        ]
      })
    })
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard
    }
  ]
})
export class ThrottlingModule {}

function getPositiveInteger(configService: ConfigService, variableName: string, fallback: number): number {
  const value = Number(configService.get<string>(variableName, String(fallback)))

  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${variableName} must be a positive integer`)
  }

  return value
}
