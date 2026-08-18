---
title: Order Service
service: '@food/order-service'
status: implemented
last_updated: 2026-08-18
doc_sync:
  triggers:
    - apps/order-service/src/**
    - apps/order-service/drizzle/**
    - apps/order-service/drizzle.config.ts
    - apps/order-service/package.json
    - packages/contracts/proto/order.proto
    - packages/contracts/proto/catalog.proto
    - packages/contracts/src/access-token.ts
    - packages/messaging/src/**
  instructions:
    - Recheck RPCs, catalog integration, calculations, snapshots, transaction boundaries, schema, migrations, and configuration.
    - Update last_updated when this document changes materially.
---

# Order Service

Order Service owns order creation and persistence. It calls Catalog during checkout and publishes created orders to Payment through RabbitMQ.

## Responsibilities

- Authenticate the customer from bearer metadata.
- Validate the requested order shape and reject duplicate menu-item entries.
- Retrieve authoritative menu-item data from Catalog Service.
- Reject missing or unavailable items.
- Calculate item totals and the order total without floating-point arithmetic.
- Snapshot item names and prices at checkout time.
- Insert the order and all items in one PostgreSQL transaction.
- Publish `order.created.v1` after the transaction receives RabbitMQ confirmation.

Clients cannot provide a customer ID, price, total, status, or snapshot value.

## gRPC API

The source contract is `packages/contracts/proto/order.proto` in package `order.v1`.

| RPC           | Authentication  | Purpose                                                    |
| ------------- | --------------- | ---------------------------------------------------------- |
| `CreateOrder` | Bearer metadata | Validates current catalog data and creates a pending order |

The service currently exposes no order reads, status transitions, cancellation, payment, or kitchen workflow RPCs.

## Creation flow

```text
CreateOrder request
  -> verify ES256 access token
  -> derive customer ID from token subject
  -> reject duplicate item IDs
  -> CatalogService.GetMenuItemsByIds with original bearer metadata
  -> detect missing and unavailable items
  -> calculate totals in integer cents
  -> snapshot name and unit price
  -> insert order and items in one transaction
  -> publish order ID and authoritative total
  -> return pending order
```

The original bearer metadata is forwarded to Catalog Service, which independently verifies it. Catalog failures retain their gRPC status when propagated where possible; unrecognized client failures become `UNAVAILABLE`.

## Validation and money handling

- An order contains 1–100 item entries.
- Each `menu_item_id` must be a UUID and may appear only once.
- Quantity must be an integer from 1 through 100.
- Catalog prices must use the supported non-negative decimal format.
- Item and order totals cannot exceed `9,999,999,999` cents (`99,999,999.99`).

Prices are parsed into integer cents, multiplied and summed as safe integers, then formatted back into two-decimal strings. Do not replace this with JavaScript floating-point calculations.

## Snapshots and consistency

Each order item stores:

- The source menu-item UUID.
- The checkout-time name.
- The checkout-time unit price.
- Quantity and calculated total price.

This preserves the commercial record if Catalog data changes later. The Catalog lookup and Orders transaction are not a distributed transaction: availability or price can change after lookup and before persistence. Future stricter reservation semantics would require an explicit cross-service design.

## Database ownership

Order Service owns the `orders` schema.

| Table                | Important fields                                          | Notes                           |
| -------------------- | --------------------------------------------------------- | ------------------------------- |
| `orders.orders`      | `id`, `customer_id`, `status`, `total_amount`, timestamps | New orders default to `pending` |
| `orders.order_items` | order/menu IDs, snapshots, quantity, total price          | Deleted with the owning order   |

Defined order statuses are `pending`, `paid`, `preparing`, `ready`, and `cancelled`, although only initial `pending` creation is implemented. Customer, order, and menu-item lookup indexes support future reads. There is intentionally no cross-schema foreign key to Auth or Catalog.

```bash
pnpm --filter @food/order-service db:generate <migration-name>
pnpm --filter @food/order-service db:migrate
pnpm --filter @food/order-service db:studio
```

Migration history is recorded in `orders.__drizzle_migrations`.

## Error behavior

| Condition                                      | gRPC status           |
| ---------------------------------------------- | --------------------- |
| Invalid shape, duplicate item, price, or total | `INVALID_ARGUMENT`    |
| Missing or invalid token                       | `UNAUTHENTICATED`     |
| Missing catalog item                           | `NOT_FOUND`           |
| Unavailable catalog item                       | `FAILED_PRECONDITION` |
| Catalog unavailable or unknown client error    | `UNAVAILABLE`         |

## Configuration

| Variable            | Required | Default           | Description                     |
| ------------------- | -------- | ----------------- | ------------------------------- |
| `ORDER_GRPC_URL`    | No       | `0.0.0.0:5053`    | gRPC listen address             |
| `CATALOG_GRPC_URL`  | No       | `localhost:5052`  | Catalog Service client address  |
| `DATABASE_URL`      | Yes      | —                 | PostgreSQL connection URL       |
| `RABBITMQ_URL`      | No       | local Compose URL | RabbitMQ connection URL         |
| `JWT_ACCESS_PUBLIC` | Yes      | —                 | Base64-encoded P-256 public key |
| `JWT_ISSUER`        | No       | `micro-food-auth` | Expected token issuer           |
| `JWT_AUDIENCE`      | No       | `micro-food-api`  | Expected token audience         |

## Development and testing

```bash
pnpm dev:order
pnpm --filter @food/order-service build
```

Order Service currently has no package-level test script or local test files. The Gateway catalog E2E suite verifies that order requests require authentication, but there is no dedicated successful order-creation E2E suite yet.

The RabbitMQ publish occurs after the database transaction. If confirmation fails, the RPC fails even though the order is already stored; a transactional outbox is intentionally outside this initial messaging package.

## Source map

```text
apps/order-service/
├── src/order/            # RPC, checkout logic, JWT guard, and Catalog client
├── src/db/               # Drizzle connection and Orders schema
├── src/repositories/     # Transactional order persistence
└── drizzle/              # SQL migrations and metadata
```

## Documentation maintenance

When a trigger path changes, verify RPC behavior, authentication, Catalog propagation, validation, calculation limits, snapshots, transaction boundaries, statuses, schema constraints, configuration, and test coverage.
