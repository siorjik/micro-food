import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator'
import type { GetMenuItemByIdRequest, GetMenuItemsByIdsRequest } from '@food/contracts/catalog'

export class GetMenuItemByIdDto implements GetMenuItemByIdRequest {
  @IsUUID()
  id!: string
}

export class GetMenuItemsByIdsDto implements GetMenuItemsByIdsRequest {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  ids!: string[]
}
