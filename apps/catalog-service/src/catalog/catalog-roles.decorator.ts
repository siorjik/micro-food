import { SetMetadata } from '@nestjs/common'
import type { UserRole } from '@food/contracts/roles'
import { CATALOG_ROLES_METADATA } from './grpc-auth.constants'

export const CatalogRoles = (...roles: UserRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(CATALOG_ROLES_METADATA, roles)
