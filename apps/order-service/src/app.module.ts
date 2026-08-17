import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { AppController } from './app.controller'
import { AppService } from './app.service'
import { DatabaseModule } from './db'

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, cache: true }), DatabaseModule],
  controllers: [AppController],
  providers: [AppService]
})
export class AppModule {}
