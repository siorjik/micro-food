import { Controller } from '@nestjs/common'
import { type AuthServiceController, AuthServiceControllerMethods, type CheckResponse } from '@food/contracts/auth'

@Controller()
@AuthServiceControllerMethods()
export class AuthController implements AuthServiceController {
  check(): CheckResponse {
    return { service: 'auth-service', status: 'ok' }
  }
}
