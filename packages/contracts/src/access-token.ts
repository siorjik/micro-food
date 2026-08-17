import { isUserRole, type UserRole } from './roles.js'

export interface AccessTokenPayload {
  sub: string
  sid: string
  email: string
  role: UserRole
  type: 'access'
  jti: string
  iat: number
  exp: number
}

export function isAccessTokenPayload(value: unknown): value is AccessTokenPayload {
  if (typeof value !== 'object' || value === null) {
    return false
  }

  const payload = value as Record<string, unknown>

  return (
    isNonEmptyString(payload.sub) &&
    isNonEmptyString(payload.sid) &&
    isNonEmptyString(payload.email) &&
    isUserRole(payload.role) &&
    payload.type === 'access' &&
    isNonEmptyString(payload.jti) &&
    isNumericDate(payload.iat) &&
    isNumericDate(payload.exp) &&
    payload.exp > payload.iat
  )
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isNumericDate(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}
