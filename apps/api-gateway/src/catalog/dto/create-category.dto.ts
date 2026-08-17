import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, type TransformFnParams } from 'class-transformer'
import { IsOptional, IsString, Length, MaxLength } from 'class-validator'
import type { CreateCategoryRequest } from '@food/contracts/catalog'

export class CreateCategoryDto implements CreateCategoryRequest {
  @ApiProperty({ example: 'Main Courses', minLength: 2, maxLength: 100 })
  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  name!: string

  @ApiPropertyOptional({ example: 'Primary dishes and complete meals.', maxLength: 500 })
  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string
}
