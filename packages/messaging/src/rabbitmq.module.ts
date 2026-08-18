import { DynamicModule, Module, type Provider } from '@nestjs/common'
import { RABBITMQ_OPTIONS } from './rabbitmq.constants.js'
import { RabbitMqConnection } from './rabbitmq.connection.js'
import { RabbitMqConsumer } from './rabbitmq.consumer.js'
import { RabbitMqPublisher } from './rabbitmq.publisher.js'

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
      providers: [optionsProvider, RabbitMqConnection, RabbitMqPublisher, RabbitMqConsumer],
      exports: [RabbitMqPublisher, RabbitMqConsumer]
    }
  }
}
