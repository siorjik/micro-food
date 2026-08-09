import { DynamicModule, Module, type Provider } from '@nestjs/common'
import { REDIS_MODULE_OPTIONS } from './redis.constants.js'
import { RedisLifecycleService } from './redis-lifecycle.service.js'
import { redisClientProvider } from './redis.provider.js'
import type { RedisModuleAsyncOptions, RedisModuleOptions } from './redis.types.js'

@Module({})
export class RedisModule {
  static forRoot(options: RedisModuleOptions): DynamicModule {
    const optionsProvider: Provider = {
      provide: REDIS_MODULE_OPTIONS,
      useValue: options
    }

    return this.createModule(options.isGlobal, [optionsProvider])
  }

  static forRootAsync(options: RedisModuleAsyncOptions): DynamicModule {
    const optionsProvider: Provider = {
      provide: REDIS_MODULE_OPTIONS,
      inject: options.inject ?? [],
      useFactory: options.useFactory
    }

    return {
      ...this.createModule(options.isGlobal, [optionsProvider]),
      imports: options.imports ?? []
    }
  }

  private static createModule(isGlobal: boolean | undefined, providers: Provider[]): DynamicModule {
    return {
      module: RedisModule,
      global: isGlobal,
      providers: [...providers, redisClientProvider, RedisLifecycleService],
      exports: [redisClientProvider]
    }
  }
}
