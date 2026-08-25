import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { RpcException } from '@nestjs/microservices'
import { status, type Metadata } from '@grpc/grpc-js'
import { isAccessTokenPayload } from '@food/contracts/access-token'
import { recordAuthOperation } from '../auth-metrics'
import { AUTHENTICATED_USER_ID_METADATA, AUTHORIZATION_METADATA } from './grpc-auth.constants'

@Injectable()
export class GrpcJwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const metadata = context.switchToRpc().getContext<Metadata>()
    const authorization = metadata.get(AUTHORIZATION_METADATA)[0]
    const token = typeof authorization === 'string' ? authorization.match(/^Bearer (.+)$/)?.[1] : undefined

    if (!token) {
      recordAuthOperation('access_check', 'rejected')
      unauthenticated()
    }

    try {
      const payload = await this.jwtService.verifyAsync<Record<string, unknown>>(token)

      if (!isAccessTokenPayload(payload)) {
        unauthenticated()
      }

      metadata.remove(AUTHENTICATED_USER_ID_METADATA)
      metadata.set(AUTHENTICATED_USER_ID_METADATA, payload.sub)
      recordAuthOperation('access_check', 'success')

      return true
    } catch {
      recordAuthOperation('access_check', 'rejected')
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
