import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { DatabaseModule } from './db'
import { KitchenModule } from './kitchen/kitchen.module'

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, cache: true }), DatabaseModule, KitchenModule]
})
export class AppModule {}
