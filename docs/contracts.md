---
title: gRPC Contracts
last_updated: 2026-08-25
doc_sync:
  triggers:
    - packages/contracts/proto/**
    - packages/contracts/src/**
    - packages/contracts/package.json
    - packages/messaging/src/**
    - apps/**/src/**
    - package.json
  instructions:
    - Recheck RPCs, messages, exports, generation commands, shared types, and compatibility guidance.
    - Update last_updated when this document changes materially.
---

# gRPC contracts

`@food/contracts` is the public gRPC interface between applications. Source protobuf files live in `packages/contracts/proto`; generated TypeScript/NestJS files live in `packages/contracts/src/generated` and must not be edited manually. RabbitMQ event contracts such as the payment lifecycle events and `order.paid.v1` are exported separately by `@food/messaging`. Structured log `event` names, Prometheus metric names, and Auth's normalized gRPC method/status labels describe operational observations only; they are not protobuf or RabbitMQ contract names and must not be consumed as application messages.

## Contract files

| File            | Package      | Service                                                  |
| --------------- | ------------ | -------------------------------------------------------- |
| `auth.proto`    | `auth.v1`    | Registration, tokens, sessions, and user updates         |
| `catalog.proto` | `catalog.v1` | Categories, menu items, and menu reads                   |
| `kitchen.proto` | `kitchen.v1` | Kitchen health and ticket reads                          |
| `order.proto`   | `order.v1`   | Order creation, payment initiation/status, and snapshots |
| `payment.proto` | `payment.v1` | PaymentIntent creation/status and webhook verification   |

The package also owns hand-written shared access-token validation and user-role definitions.

## Generate and build

After changing a protobuf file:

```bash
pnpm contracts:generate
pnpm contracts:build
```

`contracts:build` regenerates code before compiling it. Generated output uses NestJS helpers, gRPC metadata parameters, ESM `.js` import suffixes, and `ts-proto` field mappings.

`x-request-id` correlation travels through existing gRPC metadata and does not change protobuf messages or generated types. It is operational context rather than a domain contract field.

Switching between containerized and host-development Prometheus targets changes only scrape addresses and metrics ports; it does not change protobuf services or messages.

## Imports

Applications must use declared package exports:

```ts
import { AUTH_SERVICE_NAME, type CheckResponse } from '@food/contracts/auth'
import { UserRole } from '@food/contracts/roles'
```

Do not import from `@food/contracts/src` or `src/generated`. Those implementation paths are intentionally hidden.

Available exports include the package root, `access-token`, `auth`, `catalog`, `kitchen`, `order`, `payment`, `roles`, and the five raw `.proto` files.

The Kitchen export also provides the shared `KitchenTicketStatus` union and `KITCHEN_TICKET_STATUSES` values used to describe the public `queued`, `preparing`, `ready`, and `failed` states without importing Kitchen's Drizzle schema.

## Compatibility rules

- Never reuse a protobuf field number for a different meaning.
- Add new fields with new numbers and prefer optional fields where absence is meaningful.
- Do not renumber existing fields.
- Coordinate breaking RPC or message changes across every producer and consumer.
- Preserve monetary values as decimal strings.
- Regenerate, build, and test all consumers after contract changes.
- Update affected service documentation and this page.

The contracts package provides transport shapes, not domain persistence models. Services should map their database records into contract responses explicitly.
