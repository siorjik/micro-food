import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import { Observable } from 'rxjs'
import { readRequestIdFromMetadata, runWithRequestId } from './request-context.js'

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'rpc') return next.handle()

    const requestId = readRequestIdFromMetadata(context.switchToRpc().getContext<unknown>())

    return new Observable((subscriber) => runWithRequestId(requestId, () => next.handle().subscribe(subscriber)))
  }
}
