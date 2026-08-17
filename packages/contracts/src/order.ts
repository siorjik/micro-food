import { fileURLToPath } from 'node:url'

export * from './generated/order.js'

export const ORDER_PROTO_PATH = fileURLToPath(new URL('../proto/order.proto', import.meta.url))
