import { Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PassportStrategy } from '@nestjs/passport'
import { ExtractJwt, Strategy } from 'passport-jwt'
import { isAccessTokenPayload } from '@food/contracts/access-token'
import type { AuthenticatedUser } from './authenticated-user.types'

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

  validate(payload: unknown): AuthenticatedUser {
    if (!isAccessTokenPayload(payload)) {
      throw new UnauthorizedException()
    }

    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role
    }
  }
}
