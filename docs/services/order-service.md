---
title: Order Service
service: '@food/order-service'
status: implemented
last_updated: 2026-08-20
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

Order Service owns order creation, persistence, and order status. It calls Catalog during checkout, calls Payment synchronously to initiate payment, and consumes verified payment-success events from RabbitMQ.

## Responsibilities

- Authenticate the customer from bearer metadata.
- Validate the requested order shape and reject duplicate menu-item entries.
- Retrieve authoritative menu-item data from Catalog Service.
- Reject missing or unavailable items.
- Calculate item totals and the order total without floating-point arithmetic.
- Snapshot item names and prices at checkout time.
- Insert the order and all items in one PostgreSQL transaction.
- Verify order ownership and pending status before requesting a PaymentIntent with the stored total.
- Proxy owned payment-status reads from Payment Service without exposing an unauthenticated Payment RPC.
- Consume `payment.succeeded.v1` and idempotently change a matching pending order to `paid`.
- Publish `order.paid.v1` after accepting either a new or repeated matching payment-success event.

Clients cannot provide a customer ID, price, total, status, or snapshot value.

## gRPC API

The source contract is `packages/contracts/proto/order.proto` in package `order.v1`.

| RPC                  | Authentication  | Purpose                                                    |
| -------------------- | --------------- | ---------------------------------------------------------- |
| `CreateOrder`        | Bearer metadata | Validates current catalog data and creates a pending order |
| `CreateOrderPayment` | Bearer metadata | Starts payment using the owned order's authoritative total |
| `GetOrderPayment`    | Bearer metadata | Returns current Payment-owned lifecycle status             |

The service currently exposes no order reads, cancellation, or kitchen workflow RPCs.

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
  -> return pending order
```

The original bearer metadata is forwarded to Catalog Service, which independently verifies it. Catalog failures retain their gRPC status when propagated where possible; unrecognized client failures become `UNAVAILABLE`.

## Validation and money handling

- An order contains 1–100 item entries.
- Each `menu_item_id` must be a UUID and may appear only once.
- Quantity must be an integer from 1 through 100.
- Catalog prices must use the supported non-negative decimal format.
- The order total must be positive and cannot exceed `99,999,999` cents (`999,999.99`), the supported Stripe PaymentIntent limit.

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

Defined order statuses are `pending`, `paid`, `preparing`, `ready`, and `cancelled`. New orders start as `pending`; a matching verified payment-success event implements the `pending` to `paid` transition. Customer, order, and menu-item lookup indexes support future reads. There is intentionally no cross-schema foreign key to Auth, Catalog, or Payment.

## Payment flow

```text
CreateOrderPayment request
  -> verify ES256 access token
  -> find the order by ID and authenticated customer ID
  -> require pending status
  -> validate and send the stored decimal total
  -> PaymentService.CreatePaymentIntent over gRPC
  -> return paymentIntentId, clientSecret, and Stripe status

payment.succeeded.v1
  -> require the event amount to match the stored order total
  -> update pending to paid
  -> accept a repeated matching event when the order is already paid
  -> publish order.paid.v1 with a deterministic event ID
```

Order never trusts a client-supplied amount. Monetary values cross gRPC and RabbitMQ boundaries as two-decimal strings and are converted to integer cents inside Payment for Stripe. Payment persists one provider mapping per order and retrieves the stored PaymentIntent on repeated requests. A failed attempt leaves the order pending and is visible through `GetOrderPayment`; only a verified matching success changes order state. Order owns the `order.payment-succeeded.v1` queue, its `payment.succeeded.v1` binding, and its three-retry/five-second-delay policy; the shared messaging consumer applies that configuration and routes exhausted messages to `order.payment-succeeded.v1.dead`.

Order publishes `order.paid.v1` only after its database accepts the payment. Publication is awaited before the incoming payment message is acknowledged. If publication fails, RabbitMQ redelivers the payment event; Order accepts the already-paid state and republishes the same deterministic `order:<order-id>:paid:v1` event. Downstream consumers must still be idempotent because a crash after publisher confirmation but before acknowledgement can produce a duplicate.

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
| Order absent or not owned by customer          | `NOT_FOUND`           |
| Unavailable catalog item                       | `FAILED_PRECONDITION` |
| Order is not pending                           | `FAILED_PRECONDITION` |
| Catalog, Payment, or Stripe unavailable        | `UNAVAILABLE`         |

## Configuration

| Variable            | Required | Default           | Description                     |
| ------------------- | -------- | ----------------- | ------------------------------- |
| `ORDER_GRPC_URL`    | No       | `0.0.0.0:5053`    | gRPC listen address             |
| `CATALOG_GRPC_URL`  | No       | `localhost:5052`  | Catalog Service client address  |
| `PAYMENT_GRPC_URL`  | No       | `localhost:5054`  | Payment Service client address  |
| `DATABASE_URL`      | Yes      | —                 | PostgreSQL connection URL       |
| `RABBITMQ_URL`      | No       | local Compose URL | RabbitMQ connection URL         |
| `JWT_ACCESS_PUBLIC` | Yes      | —                 | Base64-encoded P-256 public key |
| `JWT_ISSUER`        | No       | `micro-food-auth` | Expected token issuer           |
| `JWT_AUDIENCE`      | No       | `micro-food-api`  | Expected token audience         |

## Development and testing

Order lifecycle logs provide a compact trace using order, Stripe event, and PaymentIntent IDs. They record order creation (`🧾`), PaymentIntent initiation/result (`💳`/`✅`), RabbitMQ receipt/publication (`🐇`), the paid transition (`✅`), and harmless duplicate success delivery (`♻️`). They do not include bearer metadata, customer identity, or PaymentIntent client secrets.

```bash
pnpm dev:order
pnpm --filter @food/order-service build
```

Order Service currently has no package-level test script or local test files. The Gateway E2E suite verifies payment initiation and reuse, failure-status reads, webhook success, duplicate delivery, and the resulting paid-order transition.

## Source map

```text
apps/order-service/
├── src/order/            # RPC, checkout/payment logic, clients, JWT guard, and RabbitMQ consumer
├── src/db/               # Drizzle connection and Orders schema
├── src/repositories/     # Transactional order persistence
└── drizzle/              # SQL migrations and metadata
```

## Documentation maintenance

When a trigger path changes, verify RPC behavior, authentication, Catalog propagation, validation, calculation limits, snapshots, transaction boundaries, statuses, schema constraints, configuration, and test coverage.
