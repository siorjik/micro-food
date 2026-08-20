import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'
import { RabbitMqModule } from '@food/messaging'
import { OrderModule } from './order/order.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    RabbitMqModule.register({
      url: process.env.RABBITMQ_URL ?? 'amqp://micro_food:micro_food@localhost:5672',
      serviceName: 'order-service',
      enabled: process.env.NODE_ENV !== 'test' || process.env.RABBITMQ_ENABLED === 'true'
    }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        publicKey: Buffer.from(configService.getOrThrow<string>('JWT_ACCESS_PUBLIC'), 'base64'),
        verifyOptions: {
          algorithms: ['ES256'],
          issuer: configService.get<string>('JWT_ISSUER', 'micro-food-auth'),
          audience: configService.get<string>('JWT_AUDIENCE', 'micro-food-api')
        }
      })
    }),
    OrderModule
  ]
})
export class AppModule {}
