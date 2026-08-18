import { Controller, Get, Headers, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import type { GetAllKitchenTicketsResponse, KitchenTicket } from '@food/contracts/kitchen'
import { UserRole } from '@food/contracts/roles'
import type { Observable } from 'rxjs'
import { JwtAuthGuard } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { KitchenTicketResponseDto, KitchenTicketsResponseDto } from './dto/kitchen-ticket-response.dto'
import { KitchenService } from './kitchen.service'

@ApiTags('kitchen')
@ApiBearerAuth('access-token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.Admin, UserRole.Kitchen)
@Controller('kitchen/tickets')
export class KitchenController {
  constructor(private readonly kitchenService: KitchenService) {}

  @Get()
  @ApiOperation({ summary: 'Get all kitchen tickets' })
  @ApiOkResponse({ type: KitchenTicketsResponseDto })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  getAll(@Headers('authorization') authorization: string): Observable<GetAllKitchenTicketsResponse> {
    return this.kitchenService.getAll(authorization)
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one kitchen ticket by ID' })
  @ApiOkResponse({ type: KitchenTicketResponseDto })
  @ApiBadRequestResponse({ description: 'Kitchen ticket ID must be a UUID' })
  @ApiNotFoundResponse({ description: 'Kitchen ticket not found' })
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  getById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('authorization') authorization: string
  ): Observable<KitchenTicket> {
    return this.kitchenService.getById(id, authorization)
  }
}
