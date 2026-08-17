import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Patch, Post, Req, Res, UseGuards } from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { minutes, Throttle } from '@nestjs/throttler'
import {
  type AuthUser,
  type CheckResponse,
  type LogoutResponse,
  type RegisterResponse,
  type UpdatePasswordResponse
} from '@food/contracts/auth'
import { catchError, map, type Observable, of, tap, throwError } from 'rxjs'
import type { Request, Response } from 'express'
import { AuthService } from './auth.service'
import type { AuthenticatedUser } from './authenticated-user.types'
import { REFRESH_TOKEN_COOKIE } from './auth.constants'
import {
  AuthenticatedUserDto,
  CheckResponseDto,
  LoginResponseDto,
  LogoutResponseDto,
  type PublicLoginResponse,
  type PublicRefreshResponse,
  RefreshResponseDto,
  RegisterResponseDto,
  UpdatePasswordResponseDto,
  UserResponseDto
} from './dto/auth-response.dto'
import { LoginDto } from './dto/login.dto'
import { RegisterDto } from './dto/register.dto'
import { UpdatePasswordDto } from './dto/update-password.dto'
import { UpdateUserDto } from './dto/update-user.dto'
import { JwtAuthGuard } from './jwt-auth.guard'
import {
  clearRefreshTokenCookie,
  getOptionalRefreshTokenCookie,
  getRefreshTokenCookie,
  setRefreshTokenCookie
} from './refresh-token-cookie'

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
  @Throttle({ default: { limit: 5, ttl: minutes(10), blockDuration: minutes(10) } })
  @ApiOperation({ summary: 'Register a customer' })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiBadRequestResponse({ description: 'Registration data is invalid' })
  @ApiConflictResponse({ description: 'A user with this email already exists' })
  register(@Body() request: RegisterDto): Observable<RegisterResponse> {
    return this.authService.register(request)
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: minutes(1), blockDuration: minutes(5) } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in with email and password' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiBadRequestResponse({ description: 'Login data is invalid' })
  @ApiUnauthorizedResponse({ description: 'Email or password is invalid' })
  login(
    @Body() request: LoginDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) response: Response
  ): Observable<PublicLoginResponse> {
    return this.authService.login({ ...request, userAgent }).pipe(
      map(({ refreshToken, refreshTokenExpiresIn, ...loginResponse }) => {
        setRefreshTokenCookie(response, refreshToken, refreshTokenExpiresIn)

        return loginResponse
      })
    )
  }

  @Post('refresh')
  @Throttle({ default: { limit: 30, ttl: minutes(1), blockDuration: minutes(1) } })
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_TOKEN_COOKIE)
  @ApiOperation({ summary: 'Rotate the refresh token and issue a new access token' })
  @ApiOkResponse({ type: RefreshResponseDto })
  @ApiUnauthorizedResponse({ description: 'Refresh token is missing, invalid, expired, or reused' })
  refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response): Observable<PublicRefreshResponse> {
    return this.authService.refresh({ refreshToken: getRefreshTokenCookie(request) }).pipe(
      map(({ refreshToken, refreshTokenExpiresIn, ...refreshResponse }) => {
        setRefreshTokenCookie(response, refreshToken, refreshTokenExpiresIn)

        return refreshResponse
      }),
      catchError((error: unknown) => {
        clearRefreshTokenCookie(response)

        return throwError(() => error)
      })
    )
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(REFRESH_TOKEN_COOKIE)
  @ApiOperation({ summary: 'Log out the current refresh-token session' })
  @ApiOkResponse({ type: LogoutResponseDto })
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): Observable<LogoutResponse> {
    const refreshToken = getOptionalRefreshTokenCookie(request)

    clearRefreshTokenCookie(response)

    if (!refreshToken) {
      return of({ success: true })
    }

    return this.authService.logout({ refreshToken })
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
  @Throttle({ default: { limit: 5, ttl: minutes(15), blockDuration: minutes(15) } })
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Update the authenticated user password' })
  @ApiOkResponse({ type: UpdatePasswordResponseDto })
  @ApiBadRequestResponse({ description: 'Password data is invalid' })
  @ApiUnauthorizedResponse({ description: 'Access token or current password is invalid' })
  updatePassword(
    @Body() request: UpdatePasswordDto,
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response
  ): Observable<UpdatePasswordResponse> {
    return this.authService.updatePassword(request, authorization).pipe(
      tap(() => {
        clearRefreshTokenCookie(response)
      })
    )
  }
}
