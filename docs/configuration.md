---
title: Configuration
last_updated: 2026-08-18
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

Application `.env` files are service-specific and excluded from Git. The root `.env.example` configures Docker Compose only.

## API Gateway

```dotenv
PORT=8080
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
RABBITMQ_URL=amqp://micro_food:micro_food@localhost:5672
STRIPE_CURRENCY=usd
STRIPE_SECRET_KEY=<stripe-secret-key>
STRIPE_WEBHOOK_SECRET=<stripe-webhook-signing-secret>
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

| Variable                       | Service scope                                | Required | Default                                            |
| ------------------------------ | -------------------------------------------- | -------- | -------------------------------------------------- |
| `PORT`                         | Gateway                                      | No       | `8080`                                             |
| `AUTH_GRPC_URL`                | Gateway client / Auth listener               | No       | Context-specific `localhost:5051` / `0.0.0.0:5051` |
| `CATALOG_GRPC_URL`             | Gateway and Order clients / Catalog listener | No       | Context-specific port `5052`                       |
| `ORDER_GRPC_URL`               | Gateway client / Order listener              | No       | Context-specific port `5053`                       |
| `PAYMENT_GRPC_URL`             | Gateway and Order clients / Payment listener | No       | Context-specific `localhost:5054` / `0.0.0.0:5054` |
| `KITCHEN_GRPC_URL`             | Gateway client / Kitchen listener            | No       | Context-specific `localhost:5055` / `0.0.0.0:5055` |
| `DATABASE_URL`                 | Auth, Catalog, Order, Kitchen                | Yes      | —                                                  |
| `RABBITMQ_URL`                 | Order, Payment, Kitchen                      | No       | `amqp://micro_food:micro_food@localhost:5672`      |
| `REDIS_URL`                    | Gateway and Kitchen                          | Context  | Gateway: —; Kitchen: `redis://localhost:6379`      |
| `KITCHEN_QUEUE_DELAY_MS`       | Kitchen                                      | No       | `5000`                                             |
| `KITCHEN_PREPARATION_DELAY_MS` | Kitchen                                      | No       | `15000`                                            |
| `JWT_ACCESS_PRIVATE`           | Auth only                                    | Yes      | —                                                  |
| `JWT_ACCESS_PUBLIC`            | Gateway, Auth, Catalog, Order, Kitchen       | Yes      | —                                                  |
| `ACCESS_TOKEN_TTL_SECONDS`     | Auth                                         | Yes      | —                                                  |
| `REFRESH_TOKEN_TTL_SECONDS`    | Auth                                         | Yes      | —                                                  |
| `JWT_ISSUER`                   | Gateway, Auth, Catalog, Order, Kitchen       | No       | `micro-food-auth`                                  |
| `JWT_AUDIENCE`                 | Gateway, Auth, Catalog, Order, Kitchen       | No       | `micro-food-api`                                   |
| `COOKIE_DOMAIN`                | Gateway                                      | No       | Host-only cookie                                   |
| `THROTTLE_TTL_MS`              | Gateway                                      | No       | `60000`                                            |
| `THROTTLE_LIMIT`               | Gateway                                      | No       | `100`                                              |
| `THROTTLE_BLOCK_DURATION_MS`   | Gateway                                      | No       | `60000`                                            |
| `STRIPE_SECRET_KEY`            | Payment                                      | Yes      | —                                                  |
| `STRIPE_WEBHOOK_SECRET`        | Payment                                      | Yes      | —                                                  |
| `STRIPE_CURRENCY`              | Payment                                      | No       | `usd`                                              |

## JWT key requirements

Use a matching P-256 key pair encoded as base64 PEM values. The private key belongs only in Auth Service. Gateway, Auth, Catalog, Order, and Kitchen use the public key for access-token verification.

Issuer and audience must match across all applications. TTL variables, throttling values, and Kitchen delay values must be positive integers or startup/token issuance will fail.

## Hostnames

Use `localhost` addresses when applications run directly on the development machine. Containerized applications must use Compose network service names such as `postgres` or `redis` instead.

`COOKIE_DOMAIN` accepts a hostname only, such as `api.example.com` or `.example.com`. It must not contain a protocol, port, path, or whitespace. Leave it empty for localhost.

Use a Stripe test-mode API key and the signing secret for the exact local or Dashboard webhook endpoint during development. Both secrets belong only in Payment Service and must never be exposed to clients, other services, logs, or committed environment files. Stripe CLI and Dashboard endpoints use different signing secrets.

`STRIPE_CURRENCY` must be a lowercase three-letter currency code and is owned by Payment Service; it is not included in gRPC requests or RabbitMQ events. Order, Payment, and Kitchen disable RabbitMQ connections under `NODE_ENV=test` so the existing E2E suite cannot publish into a developer queue. Kitchen also disables BullMQ in test mode.
