import { Transform, type TransformFnParams } from 'class-transformer'
import { IsEmail, IsString, Length, MaxLength } from 'class-validator'
import type { RegisterRequest } from '@food/contracts/auth'

export class RegisterDto implements RegisterRequest {
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : value
  )
  @IsEmail()
  @MaxLength(100)
  email!: string

  @IsString()
  @Length(8, 128)
  password!: string

  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  name!: string
}
