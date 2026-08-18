---
title: Micro Food
last_updated: 2026-08-18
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
             -> RabbitMQ -> Payment Service -> Stripe API

Stripe webhook -> API Gateway -> Payment Service -> Stripe API

API Gateway -> Redis throttling
```

| Workspace               | Purpose                                | Default address                |
| ----------------------- | -------------------------------------- | ------------------------------ |
| `@food/api-gateway`     | Public HTTP API                        | `http://localhost:8080/api/v1` |
| `@food/auth-service`    | Users, JWTs, and refresh sessions      | `localhost:5051`               |
| `@food/catalog-service` | Categories and menu items              | `localhost:5052`               |
| `@food/order-service`   | Order creation and persistence         | `localhost:5053`               |
| `@food/payment-service` | Stripe PaymentIntent integration       | `localhost:5054`               |
| `@food/contracts`       | Shared protobuf contracts and types    | Library                        |
| `@food/messaging`       | Shared RabbitMQ infrastructure         | Library                        |
| `@food/redis`           | Shared Redis connection infrastructure | Library                        |

## Quick start

Requirements: Node.js 24+, pnpm 11.20.0, and Docker with Docker Compose.

```bash
corepack enable
pnpm install
pnpm infra:up
```

Create the five application `.env` files described in [Configuration](docs/configuration.md), then apply migrations:

```bash
pnpm --filter @food/auth-service db:migrate
pnpm --filter @food/catalog-service db:migrate
pnpm --filter @food/order-service db:migrate
pnpm --filter @food/catalog-service db:seed
```

Start all applications and local Stripe webhook forwarding in one terminal:

```bash
pnpm dev
```

Verify Auth Service through the Gateway:

```bash
curl http://localhost:8080/api/v1/auth/check
```

Swagger UI is available at [http://localhost:8080/docs](http://localhost:8080/docs).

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

## Common commands

| Command             | Purpose                                |
| ------------------- | -------------------------------------- |
| `pnpm dev`          | Start all applications and Stripe CLI  |
| `pnpm dev:apps`     | Start applications without Stripe CLI  |
| `pnpm dev:payments` | Start Gateway, Payment, and Stripe CLI |
| `pnpm build`        | Build every workspace                  |
| `pnpm test`         | Run declared workspace unit tests      |
| `pnpm test:e2e`     | Run the multi-service E2E suite        |
| `pnpm docs:check`   | Validate docs and report triggers      |
| `pnpm lint`         | Run workspace linters                  |
| `pnpm format:check` | Check repository formatting            |
| `pnpm infra:down`   | Stop local infrastructure              |

New runnable services belong under `apps/`; shared contracts and runtime libraries belong under `packages/`.
