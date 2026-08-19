---
title: Micro Food
last_updated: 2026-08-19
doc_sync:
  triggers:
    - docs/README.md
    - docs/getting-started.md
    - docs/architecture.md
    - package.json
    - pnpm-workspace.yaml
  instructions:
    - Keep this page concise and synchronize only the overview, quick start, workspace list, and documentation links.
    - Update last_updated when this document changes materially.
---

# Micro Food

Micro Food is a pnpm monorepo for a food-platform backend built with NestJS microservices. Clients use the HTTP API Gateway, while internal services communicate through shared gRPC contracts.

## Architecture

```text
HTTP client
    -> API Gateway
        -> Auth Service    -> auth PostgreSQL schema
        -> Catalog Service -> catalog PostgreSQL schema
        -> Order Service   -> orders PostgreSQL schema
             -> Catalog Service
             -> Payment Service -> Stripe API
        -> Kitchen Service -> kitchen PostgreSQL schema

Stripe webhook -> API Gateway -> Payment Service -> RabbitMQ -> Order Service
Order Service -> RabbitMQ -> Kitchen Service -> BullMQ/Redis delayed simulation

API Gateway -> Redis throttling
```

| Workspace               | Purpose                                | Default address                |
| ----------------------- | -------------------------------------- | ------------------------------ |
| `@food/api-gateway`     | Public HTTP API                        | `http://localhost:8080/api/v1` |
| `@food/auth-service`    | Users, JWTs, and refresh sessions      | `localhost:5051`               |
| `@food/catalog-service` | Categories and menu items              | `localhost:5052`               |
| `@food/order-service`   | Order creation and persistence         | `localhost:5053`               |
| `@food/payment-service` | Stripe PaymentIntent integration       | `localhost:5054`               |
| `@food/kitchen-service` | Kitchen tickets and preparation state  | `localhost:5055`               |
| `@food/contracts`       | Shared protobuf contracts and types    | Library                        |
| `@food/messaging`       | Shared RabbitMQ infrastructure         | Library                        |
| `@food/redis`           | Shared Redis connection infrastructure | Library                        |

## Quick start

Requirements: Node.js 24+, pnpm 11.20.0, and Docker with Docker Compose.

```bash
corepack enable
pnpm install
cp .env.example .env
```

Create the six application `.env` files described in [Configuration](docs/configuration.md), then build and start the complete containerized stack:

```bash
pnpm compose:up
pnpm compose:seed
```

Compose starts PostgreSQL, Redis, RabbitMQ, the six applications, and one-shot migration containers. The seed command adds the idempotent starter catalog. Verify the Gateway at [http://localhost:8080/api/v1/auth/check](http://localhost:8080/api/v1/auth/check); Swagger UI is at [http://localhost:8080/docs](http://localhost:8080/docs).

Start containerized Drizzle Studio instances for all four owned database schemas with `pnpm compose:studio`. Open Auth, Catalog, Order, or Kitchen through the links in [Database and migrations](docs/database-and-migrations.md). Stop the Studio containers with `pnpm compose:studio:stop`.

For host-based application development, start only the infrastructure and then use the existing development runner:

```bash
pnpm infra:up
pnpm dev
```

## Test a payment with Swagger

Until a client application integrates Stripe.js, use Swagger for the application requests and Stripe CLI only to simulate the browser confirmation:

1. Open [Swagger UI](http://localhost:8080/docs), register or log in, and copy the returned access token.
2. Select **Authorize** and enter the access token. Swagger adds the `Bearer` prefix.
3. Use `GET /api/v1/catalog/menu` to choose a menu-item ID.
4. Create an order with `POST /api/v1/orders`:

   ```json
   {
     "items": [{ "menuItemId": "<menu-item-uuid>", "quantity": 1 }]
   }
   ```

5. Copy the returned order ID and call `POST /api/v1/orders/{orderId}/payment`. The response contains the Stripe PaymentIntent ID and `clientSecret`.
6. Confirm the test PaymentIntent from a terminal; `pm_card_visa` represents Stripe's successful `4242 4242 4242 4242` test card:

   ```bash
   stripe payment_intents confirm <payment-intent-id> \
     --payment-method=pm_card_visa \
     --return-url=http://localhost:8080
   ```

7. After Stripe delivers the webhook, verify that Order Service changed the order to `paid`:

   ```bash
   docker compose exec postgres psql -U micro_food -d micro_food \
     -c "SELECT id, status, total_amount, updated_at FROM orders.orders WHERE id = '<order-id>';"
   ```

Seeing several successful Stripe webhook requests is normal. Payment Service publishes only `payment_intent.succeeded` to RabbitMQ, and Order Service usually consumes it before the RabbitMQ dashboard refreshes. Do not commit or log the returned `clientSecret`.

## Documentation

The [documentation index](docs/README.md) is the canonical guide.

- [Getting started](docs/getting-started.md)
- [Architecture](docs/architecture.md)
- [Configuration](docs/configuration.md)
- [Infrastructure](docs/infrastructure.md)
- [Database and migrations](docs/database-and-migrations.md)
- [Testing](docs/testing.md)
- [gRPC contracts](docs/contracts.md)
- [API Gateway](docs/services/api-gateway.md)
- [Auth Service](docs/services/auth-service.md)
- [Catalog Service](docs/services/catalog-service.md)
- [Order Service](docs/services/order-service.md)
- [Payment Service](docs/services/payment-service.md)
- [Kitchen Service](docs/services/kitchen-service.md)

## Common commands

| Command               | Purpose                                |
| --------------------- | -------------------------------------- |
| `pnpm compose:up`     | Build and start the complete stack     |
| `pnpm compose:seed`   | Seed the containerized starter catalog |
| `pnpm compose:logs`   | Follow complete-stack container logs   |
| `pnpm compose:down`   | Stop the complete stack                |
| `pnpm compose:studio` | Start all four Drizzle Studio UIs      |
| `pnpm dev`            | Start all applications and Stripe CLI  |
| `pnpm dev:apps`       | Start applications without Stripe CLI  |
| `pnpm dev:payments`   | Start Gateway, Payment, and Stripe CLI |
| `pnpm dev:kitchen`    | Start Kitchen Service                  |
| `pnpm build`          | Build every workspace                  |
| `pnpm test`           | Run declared workspace unit tests      |
| `pnpm test:e2e`       | Run the multi-service E2E suite        |
| `pnpm docs:check`     | Validate docs and report triggers      |
| `pnpm lint`           | Run workspace linters                  |
| `pnpm lint:fix`       | Apply workspace lint fixes             |
| `pnpm format:check`   | Check repository formatting            |
| `pnpm infra:up`       | Start only PostgreSQL, Redis, RabbitMQ |
| `pnpm infra:down`     | Stop local infrastructure              |

New runnable services belong under `apps/`; shared contracts and runtime libraries belong under `packages/`.
