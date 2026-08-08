import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { type CheckResponse, type LoginResponse, type RegisterResponse } from '@food/contracts/auth'
import { type Observable } from 'rxjs'
import { AuthService } from './auth.service'
import { CheckResponseDto, LoginResponseDto, RegisterResponseDto } from './dto/auth-response.dto'
import { LoginDto } from './dto/login.dto'
import { RegisterDto } from './dto/register.dto'

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('check')
  @ApiOperation({ summary: 'Check auth-service availability' })
  @ApiOkResponse({ type: CheckResponseDto })
  check(): Observable<CheckResponse> {
    return this.authService.check()
  }

  @Post('register')
  @ApiOperation({ summary: 'Register a customer' })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiBadRequestResponse({ description: 'Registration data is invalid' })
  @ApiConflictResponse({ description: 'A user with this email already exists' })
  register(@Body() request: RegisterDto): Observable<RegisterResponse> {
    return this.authService.register(request)
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in with email and password' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiBadRequestResponse({ description: 'Login data is invalid' })
  @ApiUnauthorizedResponse({ description: 'Email or password is invalid' })
  login(@Body() request: LoginDto): Observable<LoginResponse> {
    return this.authService.login(request)
  }
}
