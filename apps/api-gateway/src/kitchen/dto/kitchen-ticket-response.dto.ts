import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger'
import {
  KITCHEN_TICKET_STATUSES,
  type GetAllKitchenTicketsResponse,
  type KitchenTicket,
  type KitchenTicketStatus
} from '@food/contracts/kitchen'

export class KitchenTicketResponseDto implements KitchenTicket {
  @ApiProperty({ format: 'uuid' })
  id!: string

  @ApiProperty({ format: 'uuid' })
  orderId!: string

  @ApiProperty({ enum: KITCHEN_TICKET_STATUSES, example: 'queued' })
  status!: KitchenTicketStatus

  @ApiProperty({ format: 'date-time' })
  createdAt!: string

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  startedAt?: string

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  readyAt?: string
}

export class KitchenTicketsResponseDto implements GetAllKitchenTicketsResponse {
  @ApiProperty({ type: [KitchenTicketResponseDto] })
  tickets!: KitchenTicketResponseDto[]
}
