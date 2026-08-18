import { DynamicModule, Module, type Provider } from '@nestjs/common'
import { RABBITMQ_OPTIONS, RabbitMqService } from './rabbitmq.service.js'

export interface RabbitMqOptions {
  url: string
  serviceName: string
  enabled?: boolean
}

@Module({})
export class RabbitMqModule {
  static register(options: RabbitMqOptions): DynamicModule {
    const optionsProvider: Provider = { provide: RABBITMQ_OPTIONS, useValue: options }

    return {
      module: RabbitMqModule,
      global: true,
      providers: [optionsProvider, RabbitMqService],
      exports: [RabbitMqService]
    }
  }
}
