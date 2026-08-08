import { Transform, type TransformFnParams } from 'class-transformer'
import { IsEmail, IsString, Length, MaxLength } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'
import type { RegisterRequest } from '@food/contracts/auth'

export class RegisterDto implements RegisterRequest {
  @ApiProperty({ example: 'user@example.com', maxLength: 100 })
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : value
  )
  @IsEmail()
  @MaxLength(100)
  email!: string

  @ApiProperty({ example: 'password1', minLength: 8, maxLength: 128 })
  @IsString()
  @Length(8, 128)
  password!: string

  @ApiProperty({ example: 'Test User', minLength: 2, maxLength: 100 })
  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  name!: string
}
