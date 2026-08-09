import { UnauthorizedException } from '@nestjs/common'
import type { CookieOptions, Request, Response } from 'express'
import { REFRESH_TOKEN_COOKIE } from './auth.constants'

const cookieDomain = getCookieDomain()

const refreshTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/v1/auth',
  ...(cookieDomain && { domain: cookieDomain })
}

function getCookieDomain(): string | undefined {
  const domain = process.env.COOKIE_DOMAIN?.trim()

  if (!domain) {
    return undefined
  }

  if (domain.includes('/') || domain.includes(':') || /\s/.test(domain)) {
    throw new Error('COOKIE_DOMAIN must be a hostname without a protocol, port, or path')
  }

  return domain
}

export function getRefreshTokenCookie(request: Request): string {
  const refreshToken = getOptionalRefreshTokenCookie(request)

  if (!refreshToken) {
    throw new UnauthorizedException('Refresh token is missing')
  }

  return refreshToken
}

export function getOptionalRefreshTokenCookie(request: Request): string | undefined {
  const cookies: unknown = request.cookies

  if (typeof cookies !== 'object' || cookies === null || !(REFRESH_TOKEN_COOKIE in cookies)) {
    return undefined
  }

  const refreshToken = cookies[REFRESH_TOKEN_COOKIE as keyof typeof cookies]

  if (typeof refreshToken !== 'string' || !refreshToken) {
    return undefined
  }

  return refreshToken
}

export function setRefreshTokenCookie(response: Response, refreshToken: string, refreshTokenExpiresIn: number): void {
  response.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    ...refreshTokenCookieOptions,
    maxAge: refreshTokenExpiresIn * 1000
  })
}

export function clearRefreshTokenCookie(response: Response): void {
  response.clearCookie(REFRESH_TOKEN_COOKIE, refreshTokenCookieOptions)
}
