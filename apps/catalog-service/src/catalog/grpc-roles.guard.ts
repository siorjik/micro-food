import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common'
import { status, type Metadata } from '@grpc/grpc-js'
import { Reflector } from '@nestjs/core'
import { RpcException } from '@nestjs/microservices'
import { isUserRole, type UserRole } from '@food/contracts/roles'
import { AUTHENTICATED_USER_ROLE_METADATA, CATALOG_ROLES_METADATA } from './grpc-auth.constants'

@Injectable()
export class GrpcRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[]>(CATALOG_ROLES_METADATA, [
      context.getHandler(),
      context.getClass()
    ])

    if (!roles?.length) {
      return true
    }

    const metadata = context.switchToRpc().getContext<Metadata>()
    const role = metadata.get(AUTHENTICATED_USER_ROLE_METADATA)[0]

    if (!isUserRole(role) || !roles.includes(role)) {
      throw new RpcException({ code: status.PERMISSION_DENIED, message: 'Insufficient permissions' })
    }

    return true
  }
}
