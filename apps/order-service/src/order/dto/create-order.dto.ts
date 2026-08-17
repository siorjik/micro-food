import { Type } from 'class-transformer'
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsUUID, Max, Min, ValidateNested } from 'class-validator'
import type { CreateOrderItemRequest, CreateOrderRequest } from '@food/contracts/order'

export class CreateOrderItemDto implements CreateOrderItemRequest {
  @IsUUID()
  menuItemId!: string

  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number
}

export class CreateOrderDto implements CreateOrderRequest {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[]
}
