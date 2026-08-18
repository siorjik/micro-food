import { SetMetadata } from '@nestjs/common'
import type { UserRole } from '@food/contracts/roles'
import { KITCHEN_ROLES_METADATA } from './grpc-auth.constants'

export const KitchenRoles = (...roles: UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(KITCHEN_ROLES_METADATA, roles)
