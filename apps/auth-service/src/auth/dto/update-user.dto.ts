import { Transform, type TransformFnParams } from 'class-transformer'
import { IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator'
import type { UpdateUserRequest } from '@food/contracts/auth'

export class UpdateUserDto implements UpdateUserRequest {
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : value
  )
  @IsOptional()
  @IsEmail()
  @MaxLength(100)
  email?: string

  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @Length(2, 100)
  name?: string
}
