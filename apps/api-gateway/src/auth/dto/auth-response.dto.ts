import { ApiProperty } from '@nestjs/swagger'
import { UserRole } from '@food/contracts/roles'
import type {
  AuthUser,
  CheckResponse,
  LoginResponse,
  LogoutResponse,
  RefreshResponse,
  RegisterResponse,
  UpdatePasswordResponse
} from '@food/contracts/auth'

export type PublicLoginResponse = Omit<LoginResponse, 'refreshToken' | 'refreshTokenExpiresIn'>
export type PublicRefreshResponse = Omit<RefreshResponse, 'refreshToken' | 'refreshTokenExpiresIn'>

export class CheckResponseDto implements CheckResponse {
  @ApiProperty({ example: 'auth-service' })
  service!: string

  @ApiProperty({ example: 'ok' })
  status!: string
}

export class RegisterResponseDto implements RegisterResponse {
  @ApiProperty({ format: 'uuid', example: 'b939fc60-8128-4557-9987-abb9c1c27ca5' })
  id!: string

  @ApiProperty({ example: 'user@example.com' })
  email!: string

  @ApiProperty({ example: 'Test User' })
  name!: string

  @ApiProperty({ example: UserRole.Customer, enum: UserRole })
  role!: UserRole

  @ApiProperty({ format: 'date-time', example: '2026-08-08T10:00:00.000Z' })
  createdAt!: string
}

export class UserResponseDto implements AuthUser {
  @ApiProperty({ format: 'uuid', example: 'b939fc60-8128-4557-9987-abb9c1c27ca5' })
  id!: string

  @ApiProperty({ example: 'user@example.com' })
  email!: string

  @ApiProperty({ example: 'Test User' })
  name!: string

  @ApiProperty({ example: UserRole.Customer, enum: UserRole })
  role!: UserRole

  @ApiProperty({ format: 'date-time', example: '2026-08-08T10:00:00.000Z' })
  createdAt!: string
}

export class LoginResponseDto implements PublicLoginResponse {
  @ApiProperty({ type: UserResponseDto })
  user!: UserResponseDto

  @ApiProperty({ description: 'ES256 JWT access token' })
  accessToken!: string

  @ApiProperty({ example: 900, description: 'Access-token lifetime in seconds' })
  expiresIn!: number
}

export class RefreshResponseDto implements PublicRefreshResponse {
  @ApiProperty({ description: 'ES256 JWT access token' })
  accessToken!: string

  @ApiProperty({ example: 900, description: 'Access-token lifetime in seconds' })
  expiresIn!: number
}

export class LogoutResponseDto implements LogoutResponse {
  @ApiProperty({ example: true })
  success!: boolean
}

export class AuthenticatedUserDto {
  @ApiProperty({ format: 'uuid', example: 'b939fc60-8128-4557-9987-abb9c1c27ca5' })
  id!: string

  @ApiProperty({ example: 'user@example.com' })
  email!: string

  @ApiProperty({ example: UserRole.Customer, enum: UserRole })
  role!: UserRole
}

export class UpdatePasswordResponseDto implements UpdatePasswordResponse {
  @ApiProperty({ example: true })
  success!: boolean
}
