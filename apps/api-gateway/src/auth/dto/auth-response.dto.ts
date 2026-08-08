import { ApiProperty } from '@nestjs/swagger'
import type { CheckResponse, LoginResponse, RegisterResponse } from '@food/contracts/auth'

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

  @ApiProperty({ example: 'customer', enum: ['customer', 'admin', 'kitchen'] })
  role!: string

  @ApiProperty({ format: 'date-time', example: '2026-08-08T10:00:00.000Z' })
  createdAt!: string
}

export class LoginResponseDto implements LoginResponse {
  @ApiProperty({ format: 'uuid', example: 'b939fc60-8128-4557-9987-abb9c1c27ca5' })
  id!: string

  @ApiProperty({ example: 'user@example.com' })
  email!: string

  @ApiProperty({ example: 'Test User' })
  name!: string

  @ApiProperty({ example: 'customer', enum: ['customer', 'admin', 'kitchen'] })
  role!: string

  @ApiProperty({ format: 'date-time', example: '2026-08-08T10:00:00.000Z' })
  createdAt!: string
}
