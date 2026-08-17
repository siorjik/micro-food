import type { UserRole } from '@food/contracts/roles'

export interface AccessTokenPayload {
  sub: string
  sid: string
  email: string
  role: unknown
  type: 'access'
  jti: string
  iat: number
  exp: number
}

export interface AuthenticatedUser {
  id: string
  email: string
  role: UserRole
}
