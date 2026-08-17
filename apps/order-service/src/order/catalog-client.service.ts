import { Inject, Injectable, type OnModuleInit } from '@nestjs/common'
import { Metadata, status } from '@grpc/grpc-js'
import { type ClientGrpc, RpcException } from '@nestjs/microservices'
import { CATALOG_SERVICE_NAME, type CatalogServiceClient, type MenuItem } from '@food/contracts/catalog'
import { firstValueFrom } from 'rxjs'
import { CATALOG_GRPC_CLIENT } from './order.constants'

@Injectable()
export class CatalogClientService implements OnModuleInit {
  private catalogClient!: CatalogServiceClient

  constructor(@Inject(CATALOG_GRPC_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.catalogClient = this.client.getService<CatalogServiceClient>(CATALOG_SERVICE_NAME)
  }

  async getMenuItemsByIds(ids: string[], authorization: string): Promise<MenuItem[]> {
    const metadata = new Metadata()
    metadata.set('authorization', authorization)

    try {
      const response = await firstValueFrom(this.catalogClient.getMenuItemsByIds({ ids }, metadata))
      return response.menuItems
    } catch (error: unknown) {
      const code = getProperty(error, 'code')
      const details = getProperty(error, 'details')

      throw new RpcException({
        code: typeof code === 'number' ? code : status.UNAVAILABLE,
        message: typeof details === 'string' ? details : 'Catalog service is unavailable'
      })
    }
  }
}

function getProperty(value: unknown, property: string): unknown {
  if (typeof value !== 'object' || value === null || !(property in value)) {
    return undefined
  }

  return value[property as keyof typeof value]
}
