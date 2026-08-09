import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Patch, Post, Req, UseGuards } from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import {
  type AuthUser,
  type CheckResponse,
  type LoginResponse,
  type RegisterResponse,
  type UpdatePasswordResponse
} from '@food/contracts/auth'
import { type Observable } from 'rxjs'
import type { Request } from 'express'
import { AuthService } from './auth.service'
import type { AuthenticatedUser } from './access-token.types'
import {
  AuthenticatedUserDto,
  CheckResponseDto,
  LoginResponseDto,
  RegisterResponseDto,
  UpdatePasswordResponseDto,
  UserResponseDto
} from './dto/auth-response.dto'
import { LoginDto } from './dto/login.dto'
import { RegisterDto } from './dto/register.dto'
import { UpdatePasswordDto } from './dto/update-password.dto'
import { UpdateUserDto } from './dto/update-user.dto'
import { JwtAuthGuard } from './jwt-auth.guard'

interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser
}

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

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Get the authenticated access-token identity' })
  @ApiOkResponse({ type: AuthenticatedUserDto })
  @ApiUnauthorizedResponse({ description: 'Access token is missing, invalid, or expired' })
  me(@Req() request: AuthenticatedRequest): AuthenticatedUser {
    return request.user
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update the authenticated user email or name' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'Update data is invalid or empty' })
  @ApiConflictResponse({ description: 'A user with this email already exists' })
  @ApiUnauthorizedResponse({ description: 'Access token is missing, invalid, or expired' })
  updateUser(@Body() request: UpdateUserDto, @Headers('authorization') authorization: string): Observable<AuthUser> {
    return this.authService.updateUser(request, authorization)
  }

  @Patch('me/password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update the authenticated user password' })
  @ApiOkResponse({ type: UpdatePasswordResponseDto })
  @ApiBadRequestResponse({ description: 'Password data is invalid' })
  @ApiUnauthorizedResponse({ description: 'Access token or current password is invalid' })
  updatePassword(
    @Body() request: UpdatePasswordDto,
    @Headers('authorization') authorization: string
  ): Observable<UpdatePasswordResponse> {
    return this.authService.updatePassword(request, authorization)
  }
}
