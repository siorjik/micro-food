import { Module } from '@nestjs/common'
import { ClientsModule, Transport } from '@nestjs/microservices'
import { PassportModule } from '@nestjs/passport'
import { AUTH_PROTO_PATH, AUTH_V1_PACKAGE_NAME } from '@food/contracts/auth'
import { AUTH_GRPC_CLIENT } from './auth.constants'
import { AuthService } from './auth.service'
import { AuthController } from './auth.controller'
import { JwtStrategy } from './jwt.strategy'
import { JwtAuthGuard } from './jwt-auth.guard'
import { RolesGuard } from './roles.guard'

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    ClientsModule.register([
      {
        name: AUTH_GRPC_CLIENT,
        transport: Transport.GRPC,
        options: {
          package: AUTH_V1_PACKAGE_NAME,
          protoPath: AUTH_PROTO_PATH,
          url: process.env.AUTH_GRPC_URL ?? 'localhost:5051'
        }
      }
    ])
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, JwtAuthGuard, RolesGuard],
  exports: [JwtAuthGuard, RolesGuard]
})
export class AuthModule {}
