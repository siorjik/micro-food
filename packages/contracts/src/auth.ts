import { fileURLToPath } from 'node:url'

export * from './generated/auth.js'

export const AUTH_PROTO_PATH = fileURLToPath(new URL('../proto/auth.proto', import.meta.url))
