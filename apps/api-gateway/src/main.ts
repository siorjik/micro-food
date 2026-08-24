import 'dotenv/config'

import { Logger } from '@nestjs/common'
import { createApiGateway } from './app.factory'

const logger = new Logger('Bootstrap')

async function bootstrap() {
  const app = await createApiGateway()

  await app.listen(process.env.PORT ?? 8080)

  const port = process.env.PORT ?? '8080'
  logger.log({ event: 'service.started', message: `🚀 API Gateway running on port ${port}`, port })
}
void bootstrap()
