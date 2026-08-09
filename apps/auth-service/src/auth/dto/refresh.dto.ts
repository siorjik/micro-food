import { IsNotEmpty, IsString, MaxLength } from 'class-validator'
import type { RefreshRequest } from '@food/contracts/auth'

export class RefreshDto implements RefreshRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  refreshToken!: string
}
