import { ApiProperty } from '@nestjs/swagger'

export class OrderItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ format: 'uuid' })
  menuItemId!: string

  @ApiProperty()
  nameSnapshot!: string

  @ApiProperty({ example: '12.50' })
  unitPriceSnapshot!: string

  @ApiProperty({ example: 2 })
  quantity!: number

  @ApiProperty({ example: '25.00' })
  totalPrice!: string
}

export class OrderResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ format: 'uuid' })
  customerId!: string

  @ApiProperty({ example: 'pending' })
  status!: string

  @ApiProperty({ example: '25.00' })
  totalAmount!: string

  @ApiProperty({ format: 'date-time' })
  createdAt!: string

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string

  @ApiProperty({ type: [OrderItemResponseDto] })
  items!: OrderItemResponseDto[]
}
