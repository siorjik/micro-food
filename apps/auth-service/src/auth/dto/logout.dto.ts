import { IsNotEmpty, IsString, MaxLength } from 'class-validator'
import type { LogoutRequest } from '@food/contracts/auth'

export class LogoutDto implements LogoutRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  refreshToken!: string
}
