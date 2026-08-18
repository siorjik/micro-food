import { fileURLToPath } from 'node:url'

export * from './generated/kitchen.js'

export const KITCHEN_PROTO_PATH = fileURLToPath(new URL('../proto/kitchen.proto', import.meta.url))
