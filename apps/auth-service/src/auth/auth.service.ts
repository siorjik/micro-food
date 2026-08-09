import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { RpcException } from '@nestjs/microservices'
import { status } from '@grpc/grpc-js'
import { hash, verify } from 'argon2'
import { randomUUID } from 'node:crypto'
import {
  type AuthUser,
  type LoginResponse,
  type RegisterResponse,
  type UpdatePasswordResponse
} from '@food/contracts/auth'
import { UserRepository } from '../repositories/user.repository'
import { LoginDto } from './dto/login.dto'
import { RegisterDto } from './dto/register.dto'
import { UpdatePasswordDto } from './dto/update-password.dto'
import { UpdateUserDto } from './dto/update-user.dto'

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService
  ) {}

  async register(request: RegisterDto): Promise<RegisterResponse> {
    const passwordHash = await hash(request.password)

    const user = await this.userRepository.create({
      email: request.email,
      name: request.name,
      passwordHash
    })

    if (!user) {
      throw new RpcException({
        code: status.ALREADY_EXISTS,
        message: 'A user with this email already exists'
      })
    }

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
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Invalid email or password'
      })
    }

    const accessTokenTtlSeconds = Number(this.configService.getOrThrow<string>('ACCESS_TOKEN_TTL_SECONDS'))

    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        type: 'access'
      },
      {
        jwtid: randomUUID(),
        expiresIn: accessTokenTtlSeconds
      }
    )

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt.toISOString()
      },
      accessToken,
      expiresIn: accessTokenTtlSeconds
    }
  }

  async updateUser(userId: string, request: UpdateUserDto): Promise<AuthUser> {
    const input = {
      ...(request.email !== undefined && { email: request.email }),
      ...(request.name !== undefined && { name: request.name })
    }

    if (Object.keys(input).length === 0) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'At least one of email or name is required'
      })
    }

    try {
      const user = await this.userRepository.update(userId, input)

      if (!user) {
        userNotFound()
      }

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt.toISOString()
      }
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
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
      userNotFound()
    }

    if (!(await verify(user.passwordHash, request.currentPassword))) {
      throw new RpcException({
        code: status.UNAUTHENTICATED,
        message: 'Current password is incorrect'
      })
    }

    if (request.currentPassword === request.newPassword) {
      throw new RpcException({
        code: status.INVALID_ARGUMENT,
        message: 'New password must be different from the current password'
      })
    }

    const success = await this.userRepository.updatePassword(userId, await hash(request.newPassword))

    if (!success) {
      userNotFound()
    }

    return { success }
  }
}

function userNotFound(): never {
  throw new RpcException({
    code: status.NOT_FOUND,
    message: 'User not found'
  })
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}
