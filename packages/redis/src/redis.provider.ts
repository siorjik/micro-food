import { Logger, type Provider } from '@nestjs/common'
import { Redis } from 'ioredis'
import { REDIS_CLIENT, REDIS_MODULE_OPTIONS } from './redis.constants.js'
import type { RedisClient, RedisModuleOptions } from './redis.types.js'

const logger = new Logger('Redis')

export const redisClientProvider: Provider = {
  provide: REDIS_CLIENT,
  inject: [REDIS_MODULE_OPTIONS],
  useFactory: async (moduleOptions: RedisModuleOptions): Promise<RedisClient> => {
    const url = moduleOptions.url.trim()

    if (!url) {
      throw new Error('Redis connection URL is required')
    }

    const endpoint = getRedisEndpoint(url)
    logger.log(`Connecting to Redis at ${endpoint}`)

    const client = new Redis(url, {
      enableReadyCheck: true,
      maxRetriesPerRequest: 1,
      ...moduleOptions.options,
      lazyConnect: true
    })

    client.on('error', (error: Error) => {
      logger.error(error.message, error.stack ?? `${error.name}: ${error.message}`)
    })

    await client.connect()
    logger.log(`Redis connection established at ${endpoint}`)

    return client
  }
}

function getRedisEndpoint(url: string): string {
  try {
    const parsedUrl = new URL(url)
    const port = parsedUrl.port || '6379'

    return `${parsedUrl.hostname}:${port}`
  } catch {
    return 'configured endpoint'
  }
}
