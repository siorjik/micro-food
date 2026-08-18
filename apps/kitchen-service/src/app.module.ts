import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { RabbitMqModule } from '@food/messaging'
import { KitchenModule } from './kitchen/kitchen.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    RabbitMqModule.register({
      url: process.env.RABBITMQ_URL ?? 'amqp://micro_food:micro_food@localhost:5672',
      serviceName: 'kitchen-service',
      enabled: process.env.NODE_ENV !== 'test'
    }),
    KitchenModule
  ]
})
export class AppModule {}
