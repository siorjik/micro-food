import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common'
import { status, type Metadata } from '@grpc/grpc-js'
import { JwtService } from '@nestjs/jwt'
import { RpcException } from '@nestjs/microservices'
import { isUserRole } from '@food/contracts/roles'
import { AUTHENTICATED_USER_ROLE_METADATA, AUTHORIZATION_METADATA } from './grpc-auth.constants'

interface AccessTokenPayload {
  sub: string
  role: unknown
  type: string
}

@Injectable()
export class GrpcJwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const metadata = context.switchToRpc().getContext<Metadata>()
    const authorization = metadata.get(AUTHORIZATION_METADATA)[0]
    const token = typeof authorization === 'string' ? authorization.match(/^Bearer (.+)$/)?.[1] : undefined

    if (!token) {
      unauthenticated()
    }

    try {
      const payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token)

      if (payload.type !== 'access' || !payload.sub || !isUserRole(payload.role)) {
        unauthenticated()
      }

      metadata.remove(AUTHENTICATED_USER_ROLE_METADATA)
      metadata.set(AUTHENTICATED_USER_ROLE_METADATA, payload.role)

      return true
    } catch {
      unauthenticated()
    }
  }
}

function unauthenticated(): never {
  throw new RpcException({
    code: status.UNAUTHENTICATED,
    message: 'Access token is missing, invalid, or expired'
  })
}
