export interface AccessTokenPayload {
  sub: string
  sid: string
  email: string
  role: string
  type: 'access'
  jti: string
  iat: number
  exp: number
}

export interface AuthenticatedUser {
  id: string
  email: string
  role: string
}
