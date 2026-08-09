import { Controller, UseGuards } from '@nestjs/common'
import { status, type Metadata } from '@grpc/grpc-js'
import { RpcException } from '@nestjs/microservices'
import {
  type AuthUser,
  type AuthServiceController,
  AuthServiceControllerMethods,
  type CheckResponse,
  type LoginResponse,
  type LogoutResponse,
  type RefreshResponse,
  type RegisterResponse,
  type UpdatePasswordResponse
} from '@food/contracts/auth'
import { AuthService } from './auth.service'
import { LoginDto } from './dto/login.dto'
import { LogoutDto } from './dto/logout.dto'
import { RefreshDto } from './dto/refresh.dto'
import { RegisterDto } from './dto/register.dto'
import { UpdatePasswordDto } from './dto/update-password.dto'
import { UpdateUserDto } from './dto/update-user.dto'
import { AUTHENTICATED_USER_ID_METADATA } from './grpc-auth.constants'
import { GrpcJwtAuthGuard } from './grpc-jwt-auth.guard'

@Controller()
@AuthServiceControllerMethods()
export class AuthController implements AuthServiceController {
  constructor(private readonly authService: AuthService) {}

  check(): CheckResponse {
    return { service: 'auth-service', status: 'ok' }
  }

  register(request: RegisterDto): Promise<RegisterResponse> {
    return this.authService.register(request)
  }

  login(request: LoginDto): Promise<LoginResponse> {
    return this.authService.login(request)
  }

  refresh(request: RefreshDto): Promise<RefreshResponse> {
    return this.authService.refresh(request)
  }

  logout(request: LogoutDto): Promise<LogoutResponse> {
    return this.authService.logout(request)
  }

  @UseGuards(GrpcJwtAuthGuard)
  updateUser(request: UpdateUserDto, metadata?: Metadata): Promise<AuthUser> {
    return this.authService.updateUser(getAuthenticatedUserId(metadata), request)
  }

  @UseGuards(GrpcJwtAuthGuard)
  updatePassword(request: UpdatePasswordDto, metadata?: Metadata): Promise<UpdatePasswordResponse> {
    return this.authService.updatePassword(getAuthenticatedUserId(metadata), request)
  }
}

function getAuthenticatedUserId(metadata?: Metadata): string {
  const userId = metadata?.get(AUTHENTICATED_USER_ID_METADATA)[0]

  if (typeof userId !== 'string') {
    throw new RpcException({
      code: status.UNAUTHENTICATED,
      message: 'Access token is missing, invalid, or expired'
    })
  }

  return userId
}
