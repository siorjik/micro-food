import { fileURLToPath } from 'node:url'

export * from './generated/payment.js'

export const PAYMENT_PROTO_PATH = fileURLToPath(new URL('../proto/payment.proto', import.meta.url))
