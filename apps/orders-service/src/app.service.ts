import { Injectable } from '@nestjs/common'

export interface ServiceStatus {
  service: 'orders-service'
  status: 'ok'
}

@Injectable()
export class AppService {
  getStatus(): ServiceStatus {
    return {
      service: 'orders-service',
      status: 'ok'
    }
  }
}
