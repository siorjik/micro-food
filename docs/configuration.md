---
title: Configuration
last_updated: 2026-08-25
doc_sync:
  triggers:
    - apps/**/src/**
    - apps/*/package.json
    - .env.example
    - compose.yaml
  instructions:
    - Recheck environment names, required values, defaults, service scope, and security notes.
    - Update last_updated when this document changes materially.
---

# Configuration

Application `.env` files are service-specific and excluded from Git. Compose loads them for application credentials and feature settings. The ignored root `.env`, created from `.env.example`, controls Compose images, published ports, infrastructure credentials, and network naming.

Compose overrides service listener and dependency addresses so containers use `postgres`, `redis`, `rabbitmq`, and application service names. Keep the examples below host-oriented; the same service-local files support both host and container workflows.

## Shared logging

Every application accepts optional `LOG_FORMAT` and `LOG_LEVEL` settings. `LOG_FORMAT` is `json` in production and `pretty` otherwise; `LOG_LEVEL` is `log` in production and `debug` otherwise. Supported formats are `pretty` and `json`. Supported levels are `verbose`, `debug`, `info`, `log`, `warn`, `error`, and `fatal`; invalid values fail startup. The format setting changes serialization, not content: structured domain fields are available in JSON and the same readable `message` is retained locally. See [Logging and request correlation](observability.md).

## Docker Compose

| Variable                   | Required | Default                          | Purpose                                       |
| -------------------------- | -------- | -------------------------------- | --------------------------------------------- |
| `COMPOSE_PROJECT_NAME`     | No       | `micro-food`                     | Container, volume, and generated image prefix |
| `COMPOSE_NETWORK_NAME`     | No       | `micro_food`                     | Shared Compose network name                   |
| `NODE_IMAGE`               | No       | `node:24-bookworm-slim`          | Application build and runtime base image      |
| `GATEWAY_PORT`             | No       | `8080`                           | Gateway port published on `127.0.0.1`         |
| `PROMETHEUS_PORT`          | No       | `9090`                           | Prometheus UI published on `127.0.0.1`        |
| `GRAFANA_PORT`             | No       | `3000`                           | Grafana UI published on `127.0.0.1`           |
| `AUTH_STUDIO_PORT`         | No       | `4983`                           | Auth Drizzle Studio host port                 |
| `CATALOG_STUDIO_PORT`      | No       | `4984`                           | Catalog Drizzle Studio host port              |
| `ORDER_STUDIO_PORT`        | No       | `4985`                           | Order Drizzle Studio host port                |
| `KITCHEN_STUDIO_PORT`      | No       | `4986`                           | Kitchen Drizzle Studio host port              |
| `PAYMENT_STUDIO_PORT`      | No       | `4987`                           | Payment Drizzle Studio host port              |
| `POSTGRES_IMAGE`           | No       | `postgres:18-alpine`             | PostgreSQL image                              |
| `POSTGRES_DB`              | No       | `micro_food`                     | Shared database name                          |
| `POSTGRES_USER`            | No       | `micro_food`                     | Local PostgreSQL user                         |
| `POSTGRES_PASSWORD`        | No       | `micro_food`                     | Local PostgreSQL password                     |
| `POSTGRES_PORT`            | No       | `5432`                           | PostgreSQL host port                          |
| `REDIS_IMAGE`              | No       | `redis:8-alpine`                 | Redis image                                   |
| `REDIS_PORT`               | No       | `6379`                           | Redis host port                               |
| `RABBITMQ_IMAGE`           | No       | `rabbitmq:4.3-management-alpine` | RabbitMQ image                                |
| `RABBITMQ_DEFAULT_USER`    | No       | `micro_food`                     | Local RabbitMQ user                           |
| `RABBITMQ_DEFAULT_PASS`    | No       | `micro_food`                     | Local RabbitMQ password                       |
| `RABBITMQ_PORT`            | No       | `5672`                           | AMQP host port                                |
| `RABBITMQ_MANAGEMENT_PORT` | No       | `15672`                          | Management UI host port                       |
| `PROMETHEUS_IMAGE`         | No       | `prom/prometheus:v3.13.0`        | Prometheus image for observability            |
| `GRAFANA_IMAGE`            | No       | `grafana/grafana:13.2.0`         | Grafana image for observability               |
| `GRAFANA_ADMIN_USER`       | No       | `admin`                          | Local Grafana administrator name              |
| `GRAFANA_ADMIN_PASSWORD`   | No       | `admin`                          | Local Grafana administrator password          |

Root values are Compose interpolation inputs, not automatically injected into host-run applications. Prometheus and Grafana bind only to `127.0.0.1`. The default Grafana credentials are for local development; replace the password before making Grafana reachable beyond the local machine. Do not place JWT or Stripe secrets in the tracked `.env.example`; those remain in the owning service-local ignored files.

## API Gateway

```dotenv
PORT=8080
METRICS_ENABLED=true
METRICS_PORT=9091
AUTH_GRPC_URL=localhost:5051
CATALOG_GRPC_URL=localhost:5052
ORDER_GRPC_URL=localhost:5053
PAYMENT_GRPC_URL=localhost:5054
KITCHEN_GRPC_URL=localhost:5055
REDIS_URL=redis://localhost:6379
THROTTLE_TTL_MS=60000
THROTTLE_LIMIT=100
THROTTLE_BLOCK_DURATION_MS=60000
COOKIE_DOMAIN=
JWT_ACCESS_PUBLIC=<base64-public-key>
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

## Auth Service

```dotenv
AUTH_GRPC_URL=0.0.0.0:5051
METRICS_ENABLED=true
METRICS_PORT=9092
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
RABBITMQ_URL=amqp://micro_food:micro_food@localhost:5672
JWT_ACCESS_PRIVATE=<base64-private-key>
JWT_ACCESS_PUBLIC=<base64-public-key>
ACCESS_TOKEN_TTL_SECONDS=900
REFRESH_TOKEN_TTL_SECONDS=2592000
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

## Catalog Service

```dotenv
CATALOG_GRPC_URL=0.0.0.0:5052
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
JWT_ACCESS_PUBLIC=<base64-public-key>
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

## Order Service

```dotenv
ORDER_GRPC_URL=0.0.0.0:5053
CATALOG_GRPC_URL=localhost:5052
PAYMENT_GRPC_URL=localhost:5054
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
RABBITMQ_URL=amqp://micro_food:micro_food@localhost:5672
JWT_ACCESS_PUBLIC=<base64-public-key>
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

## Payment Service

```dotenv
PAYMENT_GRPC_URL=0.0.0.0:5054
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
RABBITMQ_URL=amqp://micro_food:micro_food@localhost:5672
STRIPE_CURRENCY=usd
STRIPE_SECRET_KEY=<stripe-secret-key>
STRIPE_WEBHOOK_SECRET=<stripe-webhook-signing-secret>
PAYMENT_EVENT_RETENTION_DAYS=30
PAYMENT_CLEANUP_INTERVAL_HOURS=24
```

## Kitchen Service

```dotenv
KITCHEN_GRPC_URL=0.0.0.0:5055
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
RABBITMQ_URL=amqp://micro_food:micro_food@localhost:5672
REDIS_URL=redis://localhost:6379
KITCHEN_QUEUE_DELAY_MS=5000
KITCHEN_PREPARATION_DELAY_MS=15000
JWT_ACCESS_PUBLIC=<base64-public-key>
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

## Variable reference

| Variable                         | Service scope                                | Required | Default                                            |
| -------------------------------- | -------------------------------------------- | -------- | -------------------------------------------------- |
| `PORT`                           | Gateway                                      | No       | `8080`                                             |
| `METRICS_ENABLED`                | Gateway and Auth                             | No       | `true`                                             |
| `METRICS_PORT`                   | Gateway and Auth                             | No       | Gateway `9091`; Auth `9092`                        |
| `AUTH_GRPC_URL`                  | Gateway client / Auth listener               | No       | Context-specific `localhost:5051` / `0.0.0.0:5051` |
| `CATALOG_GRPC_URL`               | Gateway and Order clients / Catalog listener | No       | Context-specific port `5052`                       |
| `ORDER_GRPC_URL`                 | Gateway client / Order listener              | No       | Context-specific port `5053`                       |
| `PAYMENT_GRPC_URL`               | Gateway and Order clients / Payment listener | No       | Context-specific `localhost:5054` / `0.0.0.0:5054` |
| `KITCHEN_GRPC_URL`               | Gateway client / Kitchen listener            | No       | Context-specific `localhost:5055` / `0.0.0.0:5055` |
| `DATABASE_URL`                   | Auth, Catalog, Order, Payment, Kitchen       | Yes      | —                                                  |
| `RABBITMQ_URL`                   | Order, Payment, Kitchen                      | No       | `amqp://micro_food:micro_food@localhost:5672`      |
| `REDIS_URL`                      | Gateway and Kitchen                          | Context  | Gateway: —; Kitchen: `redis://localhost:6379`      |
| `KITCHEN_QUEUE_DELAY_MS`         | Kitchen                                      | No       | `5000`                                             |
| `KITCHEN_PREPARATION_DELAY_MS`   | Kitchen                                      | No       | `15000`                                            |
| `JWT_ACCESS_PRIVATE`             | Auth only                                    | Yes      | —                                                  |
| `JWT_ACCESS_PUBLIC`              | Gateway, Auth, Catalog, Order, Kitchen       | Yes      | —                                                  |
| `ACCESS_TOKEN_TTL_SECONDS`       | Auth                                         | Yes      | —                                                  |
| `REFRESH_TOKEN_TTL_SECONDS`      | Auth                                         | Yes      | —                                                  |
| `JWT_ISSUER`                     | Gateway, Auth, Catalog, Order, Kitchen       | No       | `micro-food-auth`                                  |
| `JWT_AUDIENCE`                   | Gateway, Auth, Catalog, Order, Kitchen       | No       | `micro-food-api`                                   |
| `COOKIE_DOMAIN`                  | Gateway                                      | No       | Host-only cookie                                   |
| `THROTTLE_TTL_MS`                | Gateway                                      | No       | `60000`                                            |
| `THROTTLE_LIMIT`                 | Gateway                                      | No       | `100`                                              |
| `THROTTLE_BLOCK_DURATION_MS`     | Gateway                                      | No       | `60000`                                            |
| `STRIPE_SECRET_KEY`              | Payment                                      | Yes      | —                                                  |
| `STRIPE_WEBHOOK_SECRET`          | Payment                                      | Yes      | —                                                  |
| `STRIPE_CURRENCY`                | Payment                                      | No       | `usd`                                              |
| `PAYMENT_EVENT_RETENTION_DAYS`   | Payment                                      | No       | `30`                                               |
| `PAYMENT_CLEANUP_INTERVAL_HOURS` | Payment                                      | No       | `24`                                               |
| `LOG_FORMAT`                     | All applications                             | No       | Production: `json`; otherwise `pretty`             |
| `LOG_LEVEL`                      | All applications                             | No       | Production: `log`; otherwise `debug`               |

## JWT key requirements

Use a matching P-256 key pair encoded as base64 PEM values. The private key belongs only in Auth Service. Gateway, Auth, Catalog, Order, and Kitchen use the public key for access-token verification.

Issuer and audience must match across all applications. TTL variables, throttling values, and Kitchen delay values must be positive integers or startup/token issuance will fail.

## Hostnames

Use `localhost` addresses when applications run directly on the development machine. Containerized applications use Compose network service names automatically through `compose.yaml` environment overrides.

Gateway and Auth need distinct metrics ports when both run on the host. Their examples use `9091` and `9092`. Compose runs them in separate containers and explicitly overrides Auth back to container-local port `9091`.

`COOKIE_DOMAIN` accepts a hostname only, such as `api.example.com` or `.example.com`. It must not contain a protocol, port, path, or whitespace. Leave it empty for localhost.

Use a Stripe test-mode API key and the signing secret for the exact local or Dashboard webhook endpoint during development. Both secrets belong only in Payment Service and must never be exposed to clients, other services, logs, or committed environment files. Stripe CLI and Dashboard endpoints use different signing secrets.

`STRIPE_CURRENCY` must be a lowercase three-letter currency code and is owned by Payment Service; it is not included in gRPC requests. Payment retention values must be positive integers. Cleanup removes only webhook records and published outbox messages older than the configured retention; payment rows and pending messages are preserved. Order and Payment disable RabbitMQ connections under `NODE_ENV=test` unless the explicit test-only `RABBITMQ_ENABLED=true` override is present. Kitchen always disables RabbitMQ and BullMQ in test mode. The active E2E suite uses in-memory doubles and cannot publish into a developer queue.
