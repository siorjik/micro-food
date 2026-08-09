import { IsNotEmpty, IsString, Length, MaxLength } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'
import type { UpdatePasswordRequest } from '@food/contracts/auth'

export class UpdatePasswordDto implements UpdatePasswordRequest {
  @ApiProperty({ example: 'password1', maxLength: 128 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  currentPassword!: string

  @ApiProperty({ example: 'new-password1', minLength: 8, maxLength: 128 })
  @IsString()
  @Length(8, 128)
  newPassword!: string
}
