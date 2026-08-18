import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type OnModuleInit
} from '@nestjs/common'
import { Metadata, status } from '@grpc/grpc-js'
import type { ClientGrpc } from '@nestjs/microservices'
import { catchError, type Observable, throwError } from 'rxjs'
import type { GetAllKitchenTicketsResponse, KitchenServiceClient, KitchenTicket } from '@food/contracts/kitchen'
import { KITCHEN_SERVICE_NAME } from '@food/contracts/kitchen'
import { KITCHEN_GRPC_CLIENT } from './kitchen.constants'

@Injectable()
export class KitchenService implements OnModuleInit {
  private kitchenClient!: KitchenServiceClient

  constructor(@Inject(KITCHEN_GRPC_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.kitchenClient = this.client.getService<KitchenServiceClient>(KITCHEN_SERVICE_NAME)
  }

  getAll(authorization: string): Observable<GetAllKitchenTicketsResponse> {
    return this.handle(this.kitchenClient.getAll({}, createAuthMetadata(authorization)))
  }

  getById(id: string, authorization: string): Observable<KitchenTicket> {
    return this.handle(this.kitchenClient.getById({ id }, createAuthMetadata(authorization)))
  }

  private handle<T>(request: Observable<T>): Observable<T> {
    return request.pipe(catchError((error: unknown) => throwError(() => mapGrpcError(error))))
  }
}

function createAuthMetadata(authorization: string): Metadata {
  const metadata = new Metadata()
  metadata.set('authorization', authorization)
  return metadata
}

function mapGrpcError(error: unknown): Error {
  const code = getProperty(error, 'code')
  const details = getProperty(error, 'details')
  const message = typeof details === 'string' ? details : 'Kitchen service request failed'

  switch (code) {
    case status.INVALID_ARGUMENT:
      return new BadRequestException(message)
    case status.UNAUTHENTICATED:
      return new UnauthorizedException(message)
    case status.PERMISSION_DENIED:
      return new ForbiddenException(message)
    case status.NOT_FOUND:
      return new NotFoundException(message)
    case status.UNAVAILABLE:
      return new ServiceUnavailableException('Kitchen service is unavailable')
    default:
      return new InternalServerErrorException('Kitchen service request failed')
  }
}

function getProperty(value: unknown, property: string): unknown {
  if (typeof value !== 'object' || value === null || !(property in value)) return undefined
  return value[property as keyof typeof value]
}
