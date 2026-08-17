import { Transform, type TransformFnParams } from 'class-transformer'
import { IsBoolean, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator'
import type { CreateMenuItemRequest } from '@food/contracts/catalog'

export class CreateMenuItemDto implements CreateMenuItemRequest {
  @IsUUID()
  categoryId!: string

  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  name!: string

  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string

  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/)
  price!: string

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean
}
