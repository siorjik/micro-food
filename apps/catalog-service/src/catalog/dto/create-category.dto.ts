import { Transform, type TransformFnParams } from 'class-transformer'
import { IsOptional, IsString, Length, MaxLength } from 'class-validator'
import type { CreateCategoryRequest } from '@food/contracts/catalog'

export class CreateCategoryDto implements CreateCategoryRequest {
  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  name!: string

  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string
}
