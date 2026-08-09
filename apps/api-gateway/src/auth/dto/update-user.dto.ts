import { Transform, type TransformFnParams } from 'class-transformer'
import { IsEmail, IsOptional, IsString, Length, MaxLength } from 'class-validator'
import { ApiPropertyOptional } from '@nestjs/swagger'
import type { UpdateUserRequest } from '@food/contracts/auth'

export class UpdateUserDto implements UpdateUserRequest {
  @ApiPropertyOptional({ example: 'new-email@example.com', maxLength: 100 })
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim().toLowerCase() : value
  )
  @IsOptional()
  @IsEmail()
  @MaxLength(100)
  email?: string

  @ApiPropertyOptional({ example: 'Updated Name', minLength: 2, maxLength: 100 })
  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @Length(2, 100)
  name?: string
}
