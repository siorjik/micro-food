import { Inject, Injectable, type OnModuleInit } from '@nestjs/common'
import { type ClientGrpc } from '@nestjs/microservices'
import { type Observable } from 'rxjs'
import {
  type AuthServiceClient,
  AUTH_SERVICE_NAME,
  AUTH_V1_PACKAGE_NAME,
  type CheckResponse
} from '@food/contracts/auth'

@Injectable()
export class AuthService implements OnModuleInit {
  private authClient!: AuthServiceClient

  constructor(@Inject(AUTH_V1_PACKAGE_NAME) private readonly client: ClientGrpc) {}

  onModuleInit(): void {
    this.authClient = this.client.getService<AuthServiceClient>(AUTH_SERVICE_NAME)
  }

  check(): Observable<CheckResponse> {
    return this.authClient.check({})
  }
}
