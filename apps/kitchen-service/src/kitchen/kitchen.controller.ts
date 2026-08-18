import { Controller } from '@nestjs/common'
import {
  type CheckResponse,
  type KitchenServiceController,
  KitchenServiceControllerMethods
} from '@food/contracts/kitchen'

@Controller()
@KitchenServiceControllerMethods()
export class KitchenController implements KitchenServiceController {
  check(): CheckResponse {
    return { service: 'kitchen-service', status: 'ok' }
  }
}
