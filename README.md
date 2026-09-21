---
title: Micro Food
last_updated: 2026-09-21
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
             -> Payment Service -> payment PostgreSQL schema -> Stripe API
        -> Kitchen Service -> kitchen PostgreSQL schema

Stripe webhook -> API Gateway -> Payment Service -> RabbitMQ -> Order Service
Order Service -> PostgreSQL outbox -> RabbitMQ -> Kitchen Service -> BullMQ/Redis delayed simulation

API Gateway -> Redis throttling
```

| Workspace               | Purpose                                | Default address                |
| ----------------------- | -------------------------------------- | ------------------------------ |
| `@food/api-gateway`     | Public HTTP API                        | `http://localhost:8080/api/v1` |
| `@food/auth-service`    | Users, JWTs, and refresh sessions      | `localhost:5051`               |
| `@food/catalog-service` | Categories and menu items              | `localhost:5052`               |
| `@food/order-service`   | Order creation and persistence         | `localhost:5053`               |
| `@food/payment-service` | Stripe and durable payment lifecycle   | `localhost:5054`               |
| `@food/kitchen-service` | Kitchen tickets and preparation state  | `localhost:5055`               |
| `@food/contracts`       | Shared protobuf contracts and types    | Library                        |
| `@food/messaging`       | Shared RabbitMQ infrastructure         | Library                        |
| `@food/observability`   | Structured logging and correlation     | Library                        |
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

Compose starts PostgreSQL, Redis, RabbitMQ, the six applications, and one-shot migration containers. The seed command adds the idempotent starter catalog. Verify the Gateway at [http://localhost:8080/api/v1/auth/check](http://localhost:8080/api/v1/auth/check); Swagger UI is at [http://localhost:8080/docs](http://localhost:8080/docs). Start the optional Prometheus and Grafana profile with `pnpm monitoring:up`, then open the provisioned Gateway, Auth, and Node.js dashboards in Grafana at [http://localhost:3000](http://localhost:3000).

Start containerized Drizzle Studio instances for all five owned database schemas with `pnpm compose:studio`. Open Auth, Catalog, Order, Payment, or Kitchen through the links in [Database and migrations](docs/database-and-migrations.md). Stop the Studio containers with `pnpm compose:studio:stop`.

For host-based application development, complete the [host setup](docs/getting-started.md#run-applications-on-the-host), including application configuration and migrations, then build the host workspaces and use the development runner:

```bash
pnpm infra:up
pnpm build
pnpm monitoring:dev:up
pnpm dev
```

The development monitoring command runs only Prometheus and Grafana in Docker and scrapes the host-run Gateway and Auth processes.

## Remove local Docker data

The following command is destructive. It stops this Compose project and permanently removes its containers, locally built service images, orphaned containers, and PostgreSQL, Redis, and RabbitMQ volumes:

```bash
docker compose down --volumes --remove-orphans --rmi local
```

Use it only when you intentionally want a completely fresh local stack. The database, queues, sessions, and other persisted development data cannot be recovered afterward. It does not prune Docker build cache or resources belonging to other Compose projects.

To also remove all unused Docker build cache, run the following separately:

```bash
docker builder prune --all --force
```

Unlike the Compose command, build-cache cleanup is global: it removes unused cache shared by every local Docker project, so subsequent builds may need to download dependencies and rebuild every layer.

## Test a payment with Swagger

Until a client application integrates Stripe.js, use Swagger for the application requests and Stripe CLI for local webhook forwarding and to simulate the browser confirmation:

For the Compose stack, first configure and keep running [local Stripe webhook forwarding](docs/getting-started.md#forward-stripe-webhooks-to-compose). Payment Service must use that listener's signing secret; recreate its container after changing the environment file. Without forwarding, confirming a payment will not update the local order.

1. Open [Swagger UI](http://localhost:8080/docs), register if needed, then log in and copy the returned access token. Registration returns the user profile only.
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

Seeing several successful Stripe webhook requests is normal. Payment Service deduplicates Stripe event IDs and publishes managed lifecycle events through its transactional outbox; Order consumes `payment.succeeded.v1`. Do not commit or log the returned `clientSecret`.

## Documentation

The [documentation index](docs/README.md) is the canonical guide.

- [Getting started](docs/getting-started.md)
- [Architecture](docs/architecture.md)
- [Configuration](docs/configuration.md)
- [Infrastructure](docs/infrastructure.md)
- [Database and migrations](docs/database-and-migrations.md)
- [Testing](docs/testing.md)
- [gRPC contracts](docs/contracts.md)
- [Logging, metrics, and request correlation](docs/observability.md)
- [API Gateway](docs/services/api-gateway.md)
- [Auth Service](docs/services/auth-service.md)
- [Catalog Service](docs/services/catalog-service.md)
- [Order Service](docs/services/order-service.md)
- [Payment Service](docs/services/payment-service.md)
- [Kitchen Service](docs/services/kitchen-service.md)

## Common commands

| Command                    | Purpose                                        |
| -------------------------- | ---------------------------------------------- |
| `pnpm compose:up`          | Build and start the complete stack             |
| `pnpm compose:seed`        | Seed the containerized starter catalog         |
| `pnpm compose:logs`        | Follow complete-stack container logs           |
| `pnpm compose:down`        | Stop the complete stack                        |
| `pnpm compose:studio`      | Start all five Drizzle Studio UIs              |
| `pnpm monitoring:up`       | Monitor containerized Gateway and Auth         |
| `pnpm monitoring:down`     | Remove Prometheus and Grafana containers       |
| `pnpm monitoring:dev:up`   | Monitor host-run Gateway and Auth              |
| `pnpm monitoring:dev:down` | Remove development monitoring containers       |
| `pnpm dev`                 | Start all applications and Stripe CLI          |
| `pnpm dev:apps`            | Start applications without Stripe CLI          |
| `pnpm dev:payments`        | Start Gateway, Payment, and Stripe CLI         |
| `pnpm dev:kitchen`         | Start Kitchen Service                          |
| `pnpm build`               | Build every workspace                          |
| `pnpm test`                | Run declared workspace unit tests              |
| `pnpm test:component`      | Run Gateway component tests                    |
| `pnpm docs:check`          | Validate docs and change-trigger reviews       |
| `pnpm lint`                | Run workspace linters                          |
| `pnpm lint:fix`            | Apply workspace lint fixes                     |
| `pnpm format:check`        | Check repository formatting                    |
| `pnpm infra:up`            | Start only PostgreSQL, Redis, RabbitMQ         |
| `pnpm infra:down`          | Remove the Compose stack; retain named volumes |

New runnable services belong under `apps/`; shared contracts and runtime libraries belong under `packages/`.
