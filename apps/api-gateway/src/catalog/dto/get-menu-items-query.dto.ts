import { ApiProperty } from '@nestjs/swagger'
import { Transform, type TransformFnParams } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator'

export class GetMenuItemsQueryDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Repeat the ids query parameter for each item' })
  @Transform(({ value }: TransformFnParams): unknown => (Array.isArray(value) ? value : [value]))
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  ids!: string[]
}
