import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { JwtModule } from '@nestjs/jwt'
import { CatalogModule } from './catalog/catalog.module'

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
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
    CatalogModule
  ]
})
export class AppModule {}
