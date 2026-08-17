import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import type { UserRole } from '@food/contracts/roles'
import type { AuthenticatedUser } from './authenticated-user.types'
import { ROLES_METADATA } from './roles.decorator'

interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_METADATA, [
      context.getHandler(),
      context.getClass()
    ])

    if (!roles?.length) {
      return true
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()

    if (!request.user?.role || !roles.includes(request.user.role)) {
      throw new ForbiddenException('Insufficient permissions')
    }

    return true
  }
}
