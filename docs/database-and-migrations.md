---
title: Database and Migrations
last_updated: 2026-08-18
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

Auth, Catalog, Order, and Kitchen use PostgreSQL through Drizzle ORM. They share a database but exclusively own separate schemas.

## Ownership

| Service         | Schema    | Tables                     |
| --------------- | --------- | -------------------------- |
| Auth Service    | `auth`    | `users`, `sessions`        |
| Catalog Service | `catalog` | `categories`, `menu_items` |
| Order Service   | `orders`  | `orders`, `order_items`    |
| Kitchen Service | `kitchen` | `kitchen_tickets`          |

A service must not import another service's schema definitions or query its tables. Cross-domain data is obtained through explicit contracts. There are no foreign keys across schemas: `orders.customer_id`, `order_items.menu_item_id`, and `kitchen_tickets.order_id` are external identity references, not database constraints.

## Runtime connection

Each service creates its own `pg` pool from `DATABASE_URL`, verifies the connection with `SELECT 1`, exposes a typed Drizzle client through NestJS dependency injection, and closes the pool on application shutdown.

Drizzle does not create the database. The Compose stack creates `micro_food`; for another setup, create the database first and update `DATABASE_URL`.

## Applying migrations

Run migrations for all owning services:

```bash
pnpm --filter @food/auth-service db:migrate
pnpm --filter @food/catalog-service db:migrate
pnpm --filter @food/order-service db:migrate
pnpm --filter @food/kitchen-service db:migrate
```

Run them before starting code that depends on new schema changes. Catalog, Order, and Kitchen store Drizzle migration history in their owned schemas. Auth uses the current Drizzle default migration-history configuration.

## Generating migrations

```bash
pnpm --filter @food/auth-service db:generate <migration-name>
pnpm --filter @food/catalog-service db:generate <migration-name>
pnpm --filter @food/order-service db:generate <migration-name>
pnpm --filter @food/kitchen-service db:generate <migration-name>
```

Auth generation uses `--custom`; the generated SQL file must be filled manually. Catalog, Order, and Kitchen use schema-diff generation. Always inspect generated SQL and metadata before applying or committing it.

Do not edit an already-applied migration to represent a new change. Add a new migration so existing environments can advance safely.

## Transactions and constraints

- Auth refresh rotation performs a conditional hash replacement to prevent competing reuse.
- Catalog seed inserts categories and items in one transaction.
- Order creation inserts the order and all order items in one transaction.
- Order payment reconciliation conditionally changes only a matching `pending` order to `paid`; a repeated matching success is accepted without another transition.
- Kitchen tickets default to `queued`; a unique `order_id` makes RabbitMQ redelivery idempotent. BullMQ simulation jobs conditionally populate `started_at` and `ready_at` during lifecycle transitions.
- Database checks reinforce normalized auth values, valid names, non-negative prices, positive quantities, and valid session timestamps.
- Update triggers maintain `updated_at` columns.

## Catalog seed

```bash
pnpm --filter @food/catalog-service db:seed
```

The seed uses fixed UUIDs and conflict-safe inserts. It can be run repeatedly.

## Drizzle Studio

```bash
pnpm --filter @food/auth-service db:studio
pnpm --filter @food/catalog-service db:studio
pnpm --filter @food/order-service db:studio
pnpm --filter @food/kitchen-service db:studio
```

Use the owning service's environment and inspect only the relevant schema when making domain changes.
