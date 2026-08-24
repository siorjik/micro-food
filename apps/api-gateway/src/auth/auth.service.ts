import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  type OnModuleInit
} from '@nestjs/common'
import { status } from '@grpc/grpc-js'
import { type ClientGrpc } from '@nestjs/microservices'
import { createRequestMetadata } from '@food/observability'
import { catchError, type Observable, throwError } from 'rxjs'
import {
  type AuthUser,
  type AuthServiceClient,
  AUTH_SERVICE_NAME,
  type CheckResponse,
  type LoginRequest,
  type LoginResponse,
  type LogoutRequest,
  type LogoutResponse,
  type RefreshRequest,
  type RefreshResponse,
  type RegisterRequest,
  type RegisterResponse,
  type UpdatePasswordRequest,
  type UpdatePasswordResponse,
  type UpdateUserRequest
} from '@food/contracts/auth'
import { AUTH_GRPC_CLIENT } from './auth.constants'

@Injectable()
export class AuthService implements OnModuleInit {
  private authClient!: AuthServiceClient

  constructor(@Inject(AUTH_GRPC_CLIENT) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.authClient = this.client.getService<AuthServiceClient>(AUTH_SERVICE_NAME)
  }

  check(): Observable<CheckResponse> {
    return this.authClient.check({}, createRequestMetadata())
  }

  register(request: RegisterRequest): Observable<RegisterResponse> {
    return this.authClient.register(request, createRequestMetadata()).pipe(
      catchError((error: unknown) => {
        return throwError(() => mapGrpcError(error))
      })
    )
  }

  login(request: LoginRequest): Observable<LoginResponse> {
    return this.authClient.login(request, createRequestMetadata()).pipe(
      catchError((error: unknown) => {
        return throwError(() => mapGrpcError(error))
      })
    )
  }

  refresh(request: RefreshRequest): Observable<RefreshResponse> {
    return this.authClient.refresh(request, createRequestMetadata()).pipe(
      catchError((error: unknown) => {
        return throwError(() => mapGrpcError(error))
      })
    )
  }

  logout(request: LogoutRequest): Observable<LogoutResponse> {
    return this.authClient.logout(request, createRequestMetadata()).pipe(
      catchError((error: unknown) => {
        return throwError(() => mapGrpcError(error))
      })
    )
  }

  updateUser(request: UpdateUserRequest, authorization: string): Observable<AuthUser> {
    return this.authClient.updateUser(request, createRequestMetadata({ authorization })).pipe(
      catchError((error: unknown) => {
        return throwError(() => mapGrpcError(error))
      })
    )
  }

  updatePassword(request: UpdatePasswordRequest, authorization: string): Observable<UpdatePasswordResponse> {
    return this.authClient.updatePassword(request, createRequestMetadata({ authorization })).pipe(
      catchError((error: unknown) => {
        return throwError(() => mapGrpcError(error))
      })
    )
  }
}

function mapGrpcError(error: unknown): Error {
  const code = getProperty(error, 'code')
  const details = getProperty(error, 'details')
  const message = typeof details === 'string' ? details : 'Auth service request failed'

  switch (code) {
    case status.INVALID_ARGUMENT:
      return new BadRequestException(message)
    case status.ALREADY_EXISTS:
      return new ConflictException(message)
    case status.UNAUTHENTICATED:
      return new UnauthorizedException(message)
    case status.UNAVAILABLE:
      return new ServiceUnavailableException('Auth service is unavailable')
    case status.NOT_FOUND:
      return new NotFoundException(message)
    default:
      return new InternalServerErrorException('Auth service request failed')
  }
}

function getProperty(value: unknown, property: string): unknown {
  if (typeof value !== 'object' || value === null || !(property in value)) {
    return undefined
  }

  return value[property as keyof typeof value]
}
