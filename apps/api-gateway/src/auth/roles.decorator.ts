import { SetMetadata } from '@nestjs/common'
import type { UserRole } from '@food/contracts/roles'

export const ROLES_METADATA = 'roles'
export const Roles = (...roles: UserRole[]): MethodDecorator & ClassDecorator => SetMetadata(ROLES_METADATA, roles)
