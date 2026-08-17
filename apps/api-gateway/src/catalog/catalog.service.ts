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
import type {
  Category,
  CatalogServiceClient,
  CreateCategoryRequest,
  CreateMenuItemRequest,
  GetMenuItemsByIdsResponse,
  GetMenuResponse,
  MenuItem
} from '@food/contracts/catalog'
import { CATALOG_SERVICE_NAME } from '@food/contracts/catalog'
import { CATALOG_GRPC_CLIENT } from './catalog.constants'

@Injectable()
export class CatalogService implements OnModuleInit {
  private catalogClient!: CatalogServiceClient

  constructor(@Inject(CATALOG_GRPC_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.catalogClient = this.client.getService<CatalogServiceClient>(CATALOG_SERVICE_NAME)
  }

  createCategory(request: CreateCategoryRequest, authorization: string): Observable<Category> {
    return this.handle(this.catalogClient.createCategory(request, createAuthMetadata(authorization)))
  }

  createMenuItem(request: CreateMenuItemRequest, authorization: string): Observable<MenuItem> {
    return this.handle(this.catalogClient.createMenuItem(request, createAuthMetadata(authorization)))
  }

  getMenu(authorization: string): Observable<GetMenuResponse> {
    return this.handle(this.catalogClient.getMenu({}, createAuthMetadata(authorization)))
  }

  getMenuItemById(id: string, authorization: string): Observable<MenuItem> {
    return this.handle(this.catalogClient.getMenuItemById({ id }, createAuthMetadata(authorization)))
  }

  getMenuItemsByIds(ids: string[], authorization: string): Observable<GetMenuItemsByIdsResponse> {
    return this.handle(this.catalogClient.getMenuItemsByIds({ ids }, createAuthMetadata(authorization)))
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
  const message = typeof details === 'string' ? details : 'Catalog service request failed'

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
      return new ServiceUnavailableException('Catalog service is unavailable')
    default:
      return new InternalServerErrorException('Catalog service request failed')
  }
}

function getProperty(value: unknown, property: string): unknown {
  if (typeof value !== 'object' || value === null || !(property in value)) {
    return undefined
  }
  return value[property as keyof typeof value]
}
