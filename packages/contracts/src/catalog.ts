import { fileURLToPath } from 'node:url'

export * from './generated/catalog.js'

export const CATALOG_PROTO_PATH = fileURLToPath(new URL('../proto/catalog.proto', import.meta.url))
