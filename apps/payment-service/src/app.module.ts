import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { RabbitMqModule } from '@food/messaging'
import { PaymentModule } from './payment/payment.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    RabbitMqModule.register({
      url: process.env.RABBITMQ_URL ?? 'amqp://micro_food:micro_food@localhost:5672',
      serviceName: 'payment-service',
      enabled: process.env.NODE_ENV !== 'test' || process.env.RABBITMQ_ENABLED === 'true'
    }),
    PaymentModule
  ]
})
export class AppModule {}
