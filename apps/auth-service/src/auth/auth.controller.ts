import { Controller } from '@nestjs/common'
import {
  type AuthServiceController,
  AuthServiceControllerMethods,
  type CheckResponse,
  type LoginResponse,
  type RegisterResponse
} from '@food/contracts/auth'
import { AuthService } from './auth.service'
import { LoginDto } from './dto/login.dto'
import { RegisterDto } from './dto/register.dto'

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
}
