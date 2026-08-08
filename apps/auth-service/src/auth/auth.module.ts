import { Module } from '@nestjs/common'
import { DatabaseModule } from '../db'
import { AuthController } from './auth.controller'

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController]
})
export class AuthModule {}
