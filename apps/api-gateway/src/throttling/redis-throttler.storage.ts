import type { ThrottlerStorage } from '@nestjs/throttler'
import type { RedisClient } from '@food/redis'

interface RedisThrottlerRecord {
  totalHits: number
  timeToExpire: number
  isBlocked: boolean
  timeToBlockExpire: number
}

const incrementScript = `
local hitsKey = KEYS[1]
local blockedKey = KEYS[2]
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDuration = tonumber(ARGV[3])

local function seconds(milliseconds)
  if milliseconds <= 0 then
    return 0
  end

  return math.ceil(milliseconds / 1000)
end

local blockedTtl = redis.call('PTTL', blockedKey)

if blockedTtl > 0 then
  local currentHits = tonumber(redis.call('GET', hitsKey)) or (limit + 1)
  local hitsTtl = redis.call('PTTL', hitsKey)

  return { currentHits, seconds(hitsTtl), 1, seconds(blockedTtl) }
end

local totalHits = redis.call('INCR', hitsKey)

if totalHits == 1 then
  redis.call('PEXPIRE', hitsKey, ttl)
end

local timeToExpire = redis.call('PTTL', hitsKey)

if totalHits > limit then
  redis.call('SET', blockedKey, '1', 'PX', blockDuration)
  redis.call('PEXPIRE', hitsKey, blockDuration)

  return { totalHits, seconds(blockDuration), 1, seconds(blockDuration) }
end

return { totalHits, seconds(timeToExpire), 0, 0 }
`

export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly redis: RedisClient) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string
  ): Promise<RedisThrottlerRecord> {
    const redisKey = `micro-food:throttle:{${throttlerName}:${key}}`
    const result: unknown = await this.redis.eval(
      incrementScript,
      2,
      `${redisKey}:hits`,
      `${redisKey}:blocked`,
      ttl,
      limit,
      blockDuration
    )

    if (!isStorageResult(result)) {
      throw new Error('Redis returned an invalid throttling result')
    }

    return {
      totalHits: result[0],
      timeToExpire: result[1],
      isBlocked: result[2] === 1,
      timeToBlockExpire: result[3]
    }
  }
}

function isStorageResult(value: unknown): value is [number, number, number, number] {
  return Array.isArray(value) && value.length === 4 && value.every((item) => typeof item === 'number')
}
