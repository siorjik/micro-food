import { Module } from '@nestjs/common'
import { DatabaseModule } from '../db'
import { KitchenTicketRepository } from '../repositories/kitchen-ticket.repository'
import { KitchenController } from './kitchen.controller'
import { KitchenSimulationQueue } from './kitchen-simulation.queue'
import { OrderPaidConsumer } from './order-paid.consumer'

@Module({
  imports: [DatabaseModule],
  controllers: [KitchenController],
  providers: [KitchenTicketRepository, KitchenSimulationQueue, OrderPaidConsumer]
})
export class KitchenModule {}
