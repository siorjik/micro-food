import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { Metadata } from '@grpc/grpc-js'

export const REQUEST_ID_HEADER = 'x-request-id'

interface RequestContext {
  requestId: string
}

const storage = new AsyncLocalStorage<RequestContext>()
const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function createRequestId(candidate?: string): string {
  return candidate && REQUEST_ID_PATTERN.test(candidate) ? candidate.toLowerCase() : randomUUID()
}

export function getRequestId(): string | undefined {
  return storage.getStore()?.requestId
}

export function runWithRequestId<T>(requestId: string, callback: () => T): T {
  return storage.run({ requestId }, callback)
}

export function createRequestMetadata(values: Record<string, string | undefined> = {}): Metadata {
  const metadata = new Metadata()

  for (const [key, value] of Object.entries(values)) {
    if (value) metadata.set(key, value)
  }

  const requestId = getRequestId()
  if (requestId) metadata.set(REQUEST_ID_HEADER, requestId)

  return metadata
}

export function readRequestIdFromMetadata(metadata: unknown): string {
  if (!hasMetadataGet(metadata)) return createRequestId()
  const value = metadata.get(REQUEST_ID_HEADER)[0]
  return createRequestId(typeof value === 'string' ? value : undefined)
}

function hasMetadataGet(value: unknown): value is { get(key: string): unknown[] } {
  return typeof value === 'object' && value !== null && 'get' in value && typeof value.get === 'function'
}
