import { Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsUUID, Max, Min, ValidateNested } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'
import type { CreateOrderItemRequest, CreateOrderRequest } from '@food/contracts/order'

export class CreateOrderItemDto implements CreateOrderItemRequest {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  menuItemId!: string

  @ApiProperty({ minimum: 1, maximum: 100, example: 2 })
  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number
}

export class CreateOrderDto implements CreateOrderRequest {
  @ApiProperty({ type: [CreateOrderItemDto], minItems: 1, maxItems: 100 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[]
}
