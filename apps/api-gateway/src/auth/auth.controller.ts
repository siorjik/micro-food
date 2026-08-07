import { Controller, Get } from '@nestjs/common'
import { type CheckResponse } from '@food/contracts/auth'
import { type Observable } from 'rxjs'
import { AuthService } from './auth.service'

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('check')
  check(): Observable<CheckResponse> {
    return this.authService.check()
  }
}
