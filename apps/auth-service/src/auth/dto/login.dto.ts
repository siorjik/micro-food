import { Transform, type TransformFnParams } from 'class-transformer'
import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator'
import type { LoginRequest } from '@food/contracts/auth'

export class LoginDto implements LoginRequest {
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : value
  )
  @IsEmail()
  @MaxLength(100)
  email!: string

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string

  @IsOptional()
  @IsString()
  @MaxLength(500)
  userAgent?: string
}
