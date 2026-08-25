import { Injectable } from '@nestjs/common'
import { RpcException } from '@nestjs/microservices'
import { status } from '@grpc/grpc-js'
import { hash, verify } from 'argon2'
import { randomUUID } from 'node:crypto'
import {
  type AuthUser,
  type LoginResponse,
  type LogoutResponse,
  type RefreshResponse,
  type RegisterResponse,
  type UpdatePasswordResponse
} from '@food/contracts/auth'
import { SessionRepository } from '../repositories/session.repository'
import { UserRepository } from '../repositories/user.repository'
import { AuthTokenService, type RefreshTokenPayload } from './auth-token.service'
import { LoginDto } from './dto/login.dto'
import { LogoutDto } from './dto/logout.dto'
import { RefreshDto } from './dto/refresh.dto'
import { RegisterDto } from './dto/register.dto'
import { UpdatePasswordDto } from './dto/update-password.dto'
import { UpdateUserDto } from './dto/update-user.dto'
import { recordAuthOperation, recordSessionRevocation } from '../auth-metrics'

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly authTokenService: AuthTokenService
  ) {}

  async register(request: RegisterDto): Promise<RegisterResponse> {
    const passwordHash = await hash(request.password)

    const user = await this.userRepository.create({
      email: request.email,
      name: request.name,
      passwordHash
    })

    if (!user) {
      recordAuthOperation('register', 'duplicate')
      throw new RpcException({
        code: status.ALREADY_EXISTS,
        message: 'A user with this email already exists'
      })
    }

    recordAuthOperation('register', 'success')

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt.toISOString()
    }
  }

  async login(request: LoginDto): Promise<LoginResponse> {
    const user = await this.userRepository.findByEmail(request.email)

    if (!user || !(await verify(user.passwordHash, request.password))) {
      recordAuthOperation('login', 'invalid_credentials')
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid email or password'
      })
    }

    const sessionId = randomUUID()
    const tokens = await this.authTokenService.issue(user, sessionId)

    await this.sessionRepository.create({
      id: sessionId,
      userId: user.id,
      refreshTokenHash: this.authTokenService.hashRefreshToken(tokens.refreshToken),
      userAgent: request.userAgent,
      expiresAt: tokens.refreshTokenExpiresAt
    })

    recordAuthOperation('login', 'success')

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt.toISOString()
      },
      accessToken: tokens.accessToken,
      expiresIn: tokens.accessTokenExpiresIn,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresIn: tokens.refreshTokenExpiresIn
    }
  }

  async refresh(request: RefreshDto): Promise<RefreshResponse> {
    let payload

    try {
      payload = await this.authTokenService.verifyRefreshToken(request.refreshToken)
    } catch {
      recordAuthOperation('refresh', 'invalid_token')
      invalidRefreshToken()
    }

    const session = await this.sessionRepository.findById(payload.sid)
    const now = new Date()

    if (!session || session.userId !== payload.sub || session.revokedAt !== null || session.expiresAt <= now) {
      recordAuthOperation('refresh', 'invalid_session')
      invalidRefreshToken()
    }

    if (!this.authTokenService.matchesRefreshToken(request.refreshToken, session.refreshTokenHash)) {
      await this.sessionRepository.revoke(session.id)
      recordSessionRevocation('refresh_reuse')
      recordAuthOperation('refresh', 'reuse_detected')
      invalidRefreshToken()
    }

    const user = await this.userRepository.findById(payload.sub)

    if (!user) {
      await this.sessionRepository.revoke(session.id)
      recordSessionRevocation('refresh_user_missing')
      recordAuthOperation('refresh', 'user_missing')
      invalidRefreshToken()
    }

    const tokens = await this.authTokenService.issue(user, session.id, session.expiresAt)
    const rotatedSession = await this.sessionRepository.rotate(
      session.id,
      session.refreshTokenHash,
      this.authTokenService.hashRefreshToken(tokens.refreshToken)
    )

    if (!rotatedSession) {
      const currentSession = await this.sessionRepository.findById(session.id)

      if (currentSession?.revokedAt === null && currentSession.expiresAt > now) {
        await this.sessionRepository.revoke(session.id)
        recordSessionRevocation('refresh_rotation_conflict')
      }

      recordAuthOperation('refresh', 'rotation_conflict')
      invalidRefreshToken()
    }

    recordAuthOperation('refresh', 'success')

    return {
      accessToken: tokens.accessToken,
      expiresIn: tokens.accessTokenExpiresIn,
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresIn: tokens.refreshTokenExpiresIn
    }
  }

  async logout(request: LogoutDto): Promise<LogoutResponse> {
    let payload: RefreshTokenPayload

    try {
      payload = await this.authTokenService.verifyRefreshToken(request.refreshToken)
    } catch {
      recordAuthOperation('logout', 'ignored')
      return { success: true }
    }

    const session = await this.sessionRepository.findById(payload.sid)

    if (session?.userId === payload.sub) {
      const revoked = await this.sessionRepository.revoke(session.id)
      recordAuthOperation('logout', revoked ? 'revoked' : 'ignored')
      if (revoked) recordSessionRevocation('logout')
    } else {
      recordAuthOperation('logout', 'ignored')
    }

    return { success: true }
  }

  async updateUser(userId: string, request: UpdateUserDto): Promise<AuthUser> {
    const input = {
      ...(request.email !== undefined && { email: request.email }),
      ...(request.name !== undefined && { name: request.name })
    }

    if (Object.keys(input).length === 0) {
      recordAuthOperation('update_user', 'invalid_input')
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'At least one of email or name is required'
      })
    }

    try {
      const user = await this.userRepository.update(userId, input)

      if (!user) {
        recordAuthOperation('update_user', 'not_found')
        userNotFound()
      }

      recordAuthOperation('update_user', 'success')

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt.toISOString()
      }
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        recordAuthOperation('update_user', 'duplicate')
        throw new RpcException({
          code: status.ALREADY_EXISTS,
          message: 'A user with this email already exists'
        })
      }

      throw error
    }
  }

  async updatePassword(userId: string, request: UpdatePasswordDto): Promise<UpdatePasswordResponse> {
    const user = await this.userRepository.findById(userId)

    if (!user) {
      recordAuthOperation('update_password', 'not_found')
      userNotFound()
    }

    if (!(await verify(user.passwordHash, request.currentPassword))) {
      recordAuthOperation('update_password', 'invalid_current_password')
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Current password is incorrect'
      })
    }

    if (request.currentPassword === request.newPassword) {
      recordAuthOperation('update_password', 'unchanged_password')
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'New password must be different from the current password'
      })
    }

    const success = await this.userRepository.updatePassword(userId, await hash(request.newPassword))

    if (!success) {
      recordAuthOperation('update_password', 'not_found')
      userNotFound()
    }

    await this.sessionRepository.revokeAllByUserId(userId)
    recordSessionRevocation('password_change')
    recordAuthOperation('update_password', 'success')

    return { success }
  }
}

function userNotFound(): never {
  throw new RpcException({
    code: status.NOT_FOUND,
    message: 'User not found'
  })
}

function invalidRefreshToken(): never {
  throw new RpcException({
    code: status.UNAUTHENTICATED,
    message: 'Refresh token is invalid or expired'
  })
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}
