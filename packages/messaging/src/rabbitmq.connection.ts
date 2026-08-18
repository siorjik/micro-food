import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common'
import {
  connect,
  type AmqpConnectionManager,
  type ChannelWrapper,
  type CreateChannelOpts
} from 'amqp-connection-manager'
import { RABBITMQ_OPTIONS } from './rabbitmq.constants.js'
import type { RabbitMqOptions } from './rabbitmq.module.js'

@Injectable()
export class RabbitMqConnection implements OnApplicationShutdown {
  private readonly logger = new Logger(RabbitMqConnection.name)
  private readonly connection?: AmqpConnectionManager

  constructor(@Inject(RABBITMQ_OPTIONS) private readonly options: RabbitMqOptions) {
    if (!options.url.trim()) throw new Error('RabbitMQ URL is required')
    if (!options.serviceName.trim()) throw new Error('RabbitMQ service name is required')
    if (options.enabled === false) return

    this.connection = connect([options.url])
    this.connection.on('connect', () => this.logger.log('🐇 RabbitMQ connection established'))
    this.connection.on('disconnect', () => this.logger.warn('⚠️ RabbitMQ disconnected'))
  }

  createChannel(name: string, options: Omit<CreateChannelOpts, 'name'>): ChannelWrapper | undefined {
    return this.connection?.createChannel({ ...options, name: `${this.options.serviceName}-${name}` })
  }

  async onApplicationShutdown(): Promise<void> {
    await this.connection?.close()
  }
}
