import { Module } from '@nestjs/common'
import { DatabaseModule } from '../db'
import { UserRepository } from '../repositories/user.repository'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [AuthService, UserRepository]
})
export class AuthModule {}
