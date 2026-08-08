import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { JwtService } from '@nestjs/jwt'
import { RpcException } from '@nestjs/microservices'
import { status } from '@grpc/grpc-js'
import { hash, verify } from 'argon2'
import { randomUUID } from 'node:crypto'
import { type LoginResponse, type RegisterResponse } from '@food/contracts/auth'
import { UserRepository } from '../repositories/user.repository'
import { LoginDto } from './dto/login.dto'
import { RegisterDto } from './dto/register.dto'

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
}
