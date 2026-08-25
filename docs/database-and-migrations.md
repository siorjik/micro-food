---
title: Database and Migrations
last_updated: 2026-08-25
doc_sync:
  triggers:
    - apps/*/src/db/**
    - apps/*/src/repositories/**
    - apps/*/drizzle/**
    - apps/*/drizzle.config.ts
    - apps/*/package.json
    - compose.yaml
  instructions:
    - Recheck schema ownership, tables, constraints, migration commands, metadata locations, and transaction behavior.
    - Update last_updated when this document changes materially.
---

# Database and migrations

Auth, Catalog, Order, Payment, and Kitchen use PostgreSQL through Drizzle ORM. They share a database but exclusively own separate schemas.

## Ownership

| Service         | Schema    | Tables                                        |
| --------------- | --------- | --------------------------------------------- |
| Auth Service    | `auth`    | `users`, `sessions`                           |
| Catalog Service | `catalog` | `categories`, `menu_items`                    |
| Order Service   | `orders`  | `orders`, `order_items`, `outbox`             |
| Payment Service | `payment` | `payments`, `stripe_webhook_events`, `outbox` |
| Kitchen Service | `kitchen` | `kitchen_tickets`                             |

A service must not import another service's schema definitions or query its tables. Cross-domain data is obtained through explicit contracts. There are no foreign keys across schemas: `orders.customer_id`, `order_items.menu_item_id`, and `kitchen_tickets.order_id` are external identity references, not database constraints.

## Runtime connection

Each service creates its own `pg` pool from `DATABASE_URL`, verifies the connection with `SELECT 1`, exposes a typed Drizzle client through NestJS dependency injection, and closes the pool on application shutdown.

Connection lifecycle logs identify safe endpoints where already documented and retain sanitized error stacks on failures. They never print database credentials or the complete `DATABASE_URL`.

Drizzle does not create the database. The Compose stack creates `micro_food`; for another setup, create the database first and update `DATABASE_URL`.

Neither the containerized nor host-development Prometheus/Grafana mode queries PostgreSQL or any service-owned schema. Gateway metrics are collected from process memory and HTTP request completion; Auth metrics observe gRPC handling and bounded outcomes around existing repository operations. Monitoring therefore creates no migration or cross-schema access.

## Applying migrations

Run migrations for all owning services:

```bash
pnpm --filter @food/auth-service db:migrate
pnpm --filter @food/catalog-service db:migrate
pnpm --filter @food/order-service db:migrate
pnpm --filter @food/payment-service db:migrate
pnpm --filter @food/kitchen-service db:migrate
```

Run them before starting code that depends on new schema changes. Catalog, Order, Payment, and Kitchen store Drizzle migration history in their owned schemas. Auth uses the current Drizzle default migration-history configuration.

The full Compose workflow applies these same commands through the `auth-migrate`, `catalog-migrate`, `order-migrate`, `payment-migrate`, and `kitchen-migrate` one-shot services. Database-owning application containers start only after their migration job exits successfully.

## Generating migrations

```bash
pnpm --filter @food/auth-service db:generate <migration-name>
pnpm --filter @food/catalog-service db:generate <migration-name>
pnpm --filter @food/order-service db:generate <migration-name>
pnpm --filter @food/payment-service db:generate <migration-name>
pnpm --filter @food/kitchen-service db:generate <migration-name>
```

Auth generation uses `--custom`; the generated SQL file must be filled manually. Catalog, Order, Payment, and Kitchen use schema-diff generation. Always inspect generated SQL and metadata before applying or committing it.

Do not edit an already-applied migration to represent a new change. Add a new migration so existing environments can advance safely.

## Transactions and constraints

- Auth refresh rotation performs a conditional hash replacement to prevent competing reuse.
- Catalog seed inserts categories and items in one transaction.
- Order creation inserts the order and all order items in one transaction.
- Order payment reconciliation changes a matching order to `paid` and inserts its deterministic outbox event in one transaction. Pending events are atomically claimed across instances with `FOR UPDATE SKIP LOCKED` and expiring leases. Confirmed publication is recorded only by the lease owner; failed attempts are recorded and released for an immediate wake-up or the 10-second recovery poll.
- Payment creation reserves one record per order before calling Stripe. Webhook receipt, lifecycle transition, provider-event deduplication, and outbox insertion share one transaction.
- Repeated matching payment success is accepted without another order transition or duplicate outbox row.
- Kitchen tickets default to `queued`; a unique `order_id` makes RabbitMQ redelivery idempotent. BullMQ simulation jobs conditionally populate `started_at` and `ready_at` during lifecycle transitions.
- Database checks reinforce normalized auth values, valid names, non-negative prices, positive quantities, and valid session timestamps.
- Update triggers maintain `updated_at` columns.

## Catalog seed

```bash
pnpm --filter @food/catalog-service db:seed
pnpm compose:seed
```

The first command seeds a host-configured Catalog Service; the second runs the seed against Compose PostgreSQL. The seed uses fixed UUIDs and conflict-safe inserts. It can be run repeatedly.

## Drizzle Studio

```bash
pnpm --filter @food/auth-service db:studio
pnpm --filter @food/catalog-service db:studio
pnpm --filter @food/order-service db:studio
pnpm --filter @food/payment-service db:studio
pnpm --filter @food/kitchen-service db:studio
```

Use the owning service's environment and inspect only the relevant schema when making domain changes.

For the Compose database, start all five isolated Studio instances with:

```bash
pnpm compose:studio
```

| Owner   | Local server | Open Studio                                                             |
| ------- | ------------ | ----------------------------------------------------------------------- |
| Auth    | `4983`       | [Auth Studio](https://local.drizzle.studio?host=127.0.0.1&port=4983)    |
| Catalog | `4984`       | [Catalog Studio](https://local.drizzle.studio?host=127.0.0.1&port=4984) |
| Order   | `4985`       | [Order Studio](https://local.drizzle.studio?host=127.0.0.1&port=4985)   |
| Kitchen | `4986`       | [Kitchen Studio](https://local.drizzle.studio?host=127.0.0.1&port=4986) |
| Payment | `4987`       | [Payment Studio](https://local.drizzle.studio?host=127.0.0.1&port=4987) |

The command starts PostgreSQL when needed, applies each owner's migrations, and waits for all Studio health checks. Drizzle's hosted local UI uses the selected link to connect to the matching backend on your machine. The `host` and `port` query parameters must remain separate. Override a published port in the root `.env` and use the same value in the link's `port` query parameter. Run `pnpm compose:studio:stop` to stop only Studio; PostgreSQL and its named volume remain available.
