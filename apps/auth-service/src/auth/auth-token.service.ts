import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import type { User } from '../db/schema'

export interface IssuedTokenPair {
  accessToken: string
  accessTokenExpiresIn: number
  refreshToken: string
  refreshTokenExpiresIn: number
  refreshTokenExpiresAt: Date
}

export interface RefreshTokenPayload {
  sub: string
  sid: string
  type: 'refresh'
  jti: string
  iat: number
  exp: number
}

@Injectable()
export class AuthTokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService
  ) {}

  async issue(
    user: Pick<User, 'id' | 'email' | 'role'>,
    sessionId: string,
    refreshTokenExpiresAt = this.createRefreshTokenExpiresAt()
  ): Promise<IssuedTokenPair> {
    const accessTokenExpiresIn = this.getTtlSeconds('ACCESS_TOKEN_TTL_SECONDS')
    const refreshTokenExpiresIn = Math.ceil((refreshTokenExpiresAt.getTime() - Date.now()) / 1000)

    if (refreshTokenExpiresIn <= 0) {
      throw new Error('Refresh-token session has expired')
    }

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: user.id,
          sid: sessionId,
          email: user.email,
          role: user.role,
          type: 'access'
        },
        {
          jwtid: randomUUID(),
          expiresIn: accessTokenExpiresIn
        }
      ),
      this.jwtService.signAsync(
        {
          sub: user.id,
          sid: sessionId,
          type: 'refresh'
        },
        {
          jwtid: randomUUID(),
          expiresIn: refreshTokenExpiresIn
        }
      )
    ])

    return {
      accessToken,
      accessTokenExpiresIn,
      refreshToken,
      refreshTokenExpiresIn,
      refreshTokenExpiresAt
    }
  }

  createRefreshTokenExpiresAt(): Date {
    return new Date(Date.now() + this.getTtlSeconds('REFRESH_TOKEN_TTL_SECONDS') * 1000)
  }

  async verifyRefreshToken(refreshToken: string): Promise<RefreshTokenPayload> {
    const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(refreshToken)

    if (payload.type !== 'refresh' || !payload.sub || !payload.sid || !payload.jti) {
      throw new Error('Invalid refresh-token payload')
    }

    return payload
  }

  hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex')
  }

  matchesRefreshToken(refreshToken: string, expectedHash: string): boolean {
    const actualHash = Buffer.from(this.hashRefreshToken(refreshToken), 'hex')
    const storedHash = Buffer.from(expectedHash, 'hex')

    return actualHash.length === storedHash.length && timingSafeEqual(actualHash, storedHash)
  }

  private getTtlSeconds(variableName: string): number {
    const value = Number(this.configService.getOrThrow<string>(variableName))

    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new Error(`${variableName} must be a positive integer`)
    }

    return value
  }
}
