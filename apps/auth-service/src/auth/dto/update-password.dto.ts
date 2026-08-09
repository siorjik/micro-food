import { IsNotEmpty, IsString, Length, MaxLength } from 'class-validator'
import type { UpdatePasswordRequest } from '@food/contracts/auth'

export class UpdatePasswordDto implements UpdatePasswordRequest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword!: string

  @IsString()
  @Length(8, 128)
  newPassword!: string
}
