import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { ExtractJwt, Strategy } from 'passport-jwt'
import { isUserRole } from '@food/contracts/roles'
import type { AccessTokenPayload, AuthenticatedUser } from './access-token.types'

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: Buffer.from(configService.getOrThrow<string>('JWT_ACCESS_PUBLIC'), 'base64'),
      algorithms: ['ES256'],
      issuer: configService.get<string>('JWT_ISSUER', 'micro-food-auth'),
      audience: configService.get<string>('JWT_AUDIENCE', 'micro-food-api')
    })
  }

  validate(payload: AccessTokenPayload): AuthenticatedUser {
    if (
      payload.type !== 'access' ||
      !payload.sub ||
      !payload.sid ||
      !payload.email ||
      !isUserRole(payload.role) ||
      !payload.jti
    ) {
      throw new UnauthorizedException()
    }

    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role
    }
  }
}
