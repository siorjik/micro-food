import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'
import { DatabaseModule } from '../db'
import { UserRepository } from '../repositories/user.repository'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'

@Module({
  imports: [
    DatabaseModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        privateKey: Buffer.from(configService.getOrThrow<string>('JWT_ACCESS_PRIVATE'), 'base64'),
        signOptions: {
          algorithm: 'ES256',
          issuer: configService.get<string>('JWT_ISSUER', 'micro-food-auth'),
          audience: configService.get<string>('JWT_AUDIENCE', 'micro-food-api')
        }
      })
    })
  ],
  controllers: [AuthController],
  providers: [AuthService, UserRepository]
})
export class AuthModule {}
