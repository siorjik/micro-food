import type { FactoryProvider, ModuleMetadata } from '@nestjs/common'
import type { Redis, RedisOptions } from 'ioredis'

export type RedisClient = Redis

export interface RedisModuleOptions {
  url: string
  options?: RedisOptions
  isGlobal?: boolean
}

export interface RedisModuleAsyncOptions extends Pick<ModuleMetadata, 'imports'> {
  inject?: FactoryProvider['inject']
  useFactory: FactoryProvider<RedisModuleOptions>['useFactory']
  isGlobal?: boolean
}
