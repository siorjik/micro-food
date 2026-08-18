import { Module } from '@nestjs/common'
import { DatabaseModule } from '../db'
import { KitchenTicketRepository } from '../repositories/kitchen-ticket.repository'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'
import { GrpcRolesGuard } from './grpc-roles.guard'
import { KitchenController } from './kitchen.controller'
import { KitchenSimulationQueue } from './kitchen-simulation.queue'
import { KitchenService } from './kitchen.service'
import { OrderPaidConsumer } from './order-paid.consumer'

@Module({
  imports: [DatabaseModule],
  controllers: [KitchenController],
  providers: [
    KitchenService,
    KitchenTicketRepository,
    KitchenSimulationQueue,
    OrderPaidConsumer,
    GrpcJwtAuthGuard,
    GrpcRolesGuard
  ]
})
export class KitchenModule {}
