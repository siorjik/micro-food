import { Injectable } from '@nestjs/common'

export interface ServiceStatus {
  service: 'order-service'
  status: 'ok'
}

@Injectable()
export class AppService {
  getStatus(): ServiceStatus {
    return {
      service: 'order-service',
      status: 'ok'
    }
  }
}
