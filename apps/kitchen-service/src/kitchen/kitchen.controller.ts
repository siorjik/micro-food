import { Controller, UseGuards } from '@nestjs/common'
import {
  type CheckResponse,
  type GetAllKitchenTicketsResponse,
  type GetKitchenTicketByIdRequest,
  type KitchenTicket,
  type KitchenServiceController,
  KitchenServiceControllerMethods
} from '@food/contracts/kitchen'
import { UserRole } from '@food/contracts/roles'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'
import { GrpcRolesGuard } from './grpc-roles.guard'
import { KitchenRoles } from './kitchen-roles.decorator'
import { KitchenService } from './kitchen.service'

@Controller()
@KitchenServiceControllerMethods()
export class KitchenController implements KitchenServiceController {
  constructor(private readonly kitchenService: KitchenService) {}

  check(): CheckResponse {
    return { service: 'kitchen-service', status: 'ok' }
  }

  @UseGuards(GrpcJwtAuthGuard, GrpcRolesGuard)
  @KitchenRoles(UserRole.Admin, UserRole.Kitchen)
  getAll(): Promise<GetAllKitchenTicketsResponse> {
    return this.kitchenService.getAll()
  }

  @UseGuards(GrpcJwtAuthGuard, GrpcRolesGuard)
  @KitchenRoles(UserRole.Admin, UserRole.Kitchen)
  getById(request: GetKitchenTicketByIdRequest): Promise<KitchenTicket> {
    return this.kitchenService.getById(request.id)
  }
}
