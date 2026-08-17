import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import { Transform, type TransformFnParams } from 'class-transformer'
import { IsBoolean, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator'
import type { CreateMenuItemRequest } from '@food/contracts/catalog'

export class CreateMenuItemDto implements CreateMenuItemRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string

  @ApiProperty({ example: 'Margherita Pizza', minLength: 2, maxLength: 100 })
  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 100)
  name!: string

  @ApiPropertyOptional({ example: 'Tomato sauce, mozzarella, and fresh basil.', maxLength: 500 })
  @Transform(({ value }: TransformFnParams): unknown => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string

  @ApiProperty({ example: '12.50', pattern: '^(?:0|[1-9]\\d{0,7})(?:\\.\\d{1,2})?$' })
  @IsString()
  @Matches(/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/)
  price!: string

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean
}
