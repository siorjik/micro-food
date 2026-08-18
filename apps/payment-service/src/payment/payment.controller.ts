import { Controller } from '@nestjs/common'
import {
  type CheckResponse,
  type PaymentServiceController,
  PaymentServiceControllerMethods
} from '@food/contracts/payment'

@Controller()
@PaymentServiceControllerMethods()
export class PaymentController implements PaymentServiceController {
  check(): CheckResponse {
    return { service: 'payment-service', status: 'ok' }
  }
}
