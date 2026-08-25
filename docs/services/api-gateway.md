---
title: API Gateway
service: '@food/api-gateway'
status: implemented
last_updated: 2026-08-25
doc_sync:
  triggers:
    - apps/api-gateway/src/**
    - apps/api-gateway/test/**
    - apps/api-gateway/package.json
    - packages/contracts/proto/auth.proto
    - packages/contracts/proto/catalog.proto
    - packages/contracts/proto/kitchen.proto
    - packages/contracts/proto/order.proto
    - packages/contracts/proto/payment.proto
    - packages/contracts/src/access-token.ts
    - packages/contracts/src/roles.ts
    - packages/redis/src/**
    - package.json
    - compose.yaml
  instructions:
    - Recheck routes, validation, authentication, authorization, cookies, throttling, and gRPC error mappings.
    - Update last_updated when this document changes materially.
---

# API Gateway

The API Gateway is the public HTTP entry point for Micro Food. It validates incoming requests, authenticates access tokens, applies rate limits, exposes OpenAPI documentation, and translates HTTP requests into internal gRPC calls.

The Gateway does not own business data or a PostgreSQL schema. Domain rules and persistence remain in the downstream services, which independently authenticate protected gRPC calls.

## Responsibilities

- Expose the versioned REST API under `/api/v1`.
- Validate and normalize HTTP request data.
- Verify ES256 access tokens and attach the authenticated identity to requests.
- Enforce route-level roles before forwarding privileged operations.
- Manage the refresh token cookie without exposing the token in JSON responses.
- Forward bearer credentials to protected downstream gRPC methods.
- Preserve Stripe webhook bytes and forward them with the provider signature to Payment Service.
- Convert known gRPC failures into appropriate HTTP exceptions.
- Apply Redis-backed rate limits across Gateway instances.
- Produce request completion logs and Swagger documentation.
- Expose bounded-label Prometheus HTTP and Node.js process metrics on a dedicated internal listener.

HTTP completion logs show the method, path, status, duration, client IP, and request ID. Their leading status marker is `🟢` for 2xx responses, `🟡` for 3xx, `🟠` for 4xx, and `🔴` for 5xx; 4xx and 5xx responses also retain Nest warning and error severity respectively. Aborted responses produce a separate completion event.

The Gateway does not:

- Issue or persist authentication tokens.
- Read or write domain tables directly.
- calculate catalog prices or order totals.
- Replace authorization checks inside downstream services.

## Runtime dependencies

| Dependency        | Default address        | Purpose                                                                   |
| ----------------- | ---------------------- | ------------------------------------------------------------------------- |
| Auth Service      | `localhost:5051`       | Registration, login, refresh sessions, logout, and user updates           |
| Catalog Service   | `localhost:5052`       | Categories, menu items, and menu reads                                    |
| Order Service     | `localhost:5053`       | Order creation, payment initiation, and owned payment-status reads        |
| Payment Service   | `localhost:5054`       | Stripe webhook verification and durable payment lifecycle                 |
| Kitchen Service   | `localhost:5055`       | Role-protected kitchen-ticket reads                                       |
| Redis             | No application default | Shared throttling counters and blocks                                     |
| `@food/contracts` | Workspace package      | Protobuf files, generated gRPC types, roles, and token payload validation |
| `@food/redis`     | Workspace package      | Redis connection and lifecycle management                                 |

PostgreSQL and RabbitMQ are not direct Gateway dependencies.

## Request flow

```text
HTTP client
  -> request logging
  -> cookie parsing
  -> URI versioning and /api prefix
  -> global validation
  -> Redis-backed throttling
  -> JWT and optional role guards
  -> controller
  -> gRPC client with bearer metadata when required
  -> domain service
  -> mapped HTTP response
```

Protected domain operations are checked twice. The Gateway verifies the access token before accepting the HTTP request, then forwards the original `Authorization` header so the receiving service can verify it independently.

Stripe webhooks use a separate provider flow. Gateway captures the unmodified body, forwards it with the `Stripe-Signature` header, and trusts only Payment Service's verification result. The webhook route does not use a customer JWT and is excluded from Swagger and IP throttling.

## HTTP API

All API routes use the `/api/v1` prefix. Interactive OpenAPI documentation is served separately at `/docs`.

### General

| Method | Route     | Authentication | Description                                             |
| ------ | --------- | -------------- | ------------------------------------------------------- |
| `GET`  | `/api/v1` | None           | Returns the current placeholder `Hello World!` response |

### Authentication

| Method  | Route                      | Authentication          | Description                                                    |
| ------- | -------------------------- | ----------------------- | -------------------------------------------------------------- |
| `GET`   | `/api/v1/auth/check`       | None                    | Checks Auth Service availability                               |
| `POST`  | `/api/v1/auth/register`    | None                    | Registers a user with the customer role                        |
| `POST`  | `/api/v1/auth/login`       | None                    | Returns an access token and sets a refresh cookie              |
| `POST`  | `/api/v1/auth/refresh`     | Refresh cookie          | Rotates the refresh token and returns a new access token       |
| `POST`  | `/api/v1/auth/logout`      | Optional refresh cookie | Revokes the current session when present and clears the cookie |
| `GET`   | `/api/v1/auth/me`          | Bearer token            | Returns the identity contained in the access token             |
| `PATCH` | `/api/v1/auth/me`          | Bearer token            | Updates the authenticated user's email and/or name             |
| `PATCH` | `/api/v1/auth/me/password` | Bearer token            | Changes the password and clears the current refresh cookie     |

### Catalog

Every catalog route requires a bearer token.

| Method | Route                            | Required role          | Description                                                       |
| ------ | -------------------------------- | ---------------------- | ----------------------------------------------------------------- |
| `POST` | `/api/v1/catalog/categories`     | `admin` or `kitchen`   | Creates a category                                                |
| `POST` | `/api/v1/catalog/menu-items`     | `admin` or `kitchen`   | Creates a menu item                                               |
| `GET`  | `/api/v1/catalog/menu`           | Any authenticated role | Returns categories and their available items                      |
| `GET`  | `/api/v1/catalog/menu-items`     | Any authenticated role | Returns 1–100 items selected with repeated `ids` query parameters |
| `GET`  | `/api/v1/catalog/menu-items/:id` | Any authenticated role | Returns one menu item by UUID                                     |

### Orders

| Method | Route                             | Authentication | Description                                                    |
| ------ | --------------------------------- | -------------- | -------------------------------------------------------------- |
| `POST` | `/api/v1/orders`                  | Bearer token   | Creates an order containing 1–100 requested item entries       |
| `POST` | `/api/v1/orders/:orderId/payment` | Bearer token   | Returns the pending order's Stripe PaymentIntent client secret |
| `GET`  | `/api/v1/orders/:orderId/payment` | Bearer token   | Returns the owned order's current payment lifecycle status     |

Each requested order item requires a menu-item UUID and an integer quantity from 1 through 100. Prices and customer IDs are not accepted from the client.

Payment initiation accepts only the order UUID. Order Service independently verifies the bearer token, ownership, pending status, and authoritative stored total before it asks Payment Service to create or retrieve the PaymentIntent. The response contains `paymentIntentId`, `clientSecret`, and the current Stripe status; the client secret must only be used by the authenticated client to confirm that payment through Stripe.js. The authenticated status route returns `orderId`, optional `paymentIntentId`, normalized provider status, retryability, and an optional safe failure code without exposing the client secret.

### Kitchen

Every kitchen route requires a bearer token with the `admin` or `kitchen` role. Kitchen Service independently verifies the forwarded token and role before reading its database.

| Method | Route                         | Description                                        |
| ------ | ----------------------------- | -------------------------------------------------- |
| `GET`  | `/api/v1/kitchen/tickets`     | Returns all tickets, newest first                  |
| `GET`  | `/api/v1/kitchen/tickets/:id` | Returns one ticket by UUID or `404` when not found |

Ticket responses contain `id`, `orderId`, `status`, `createdAt`, `updatedAt`, and optional `startedAt` and `readyAt` timestamps. Status is one of `queued`, `preparing`, `ready`, or `failed`.

### Provider callbacks

| Method | Route                             | Authentication               | Description                                      |
| ------ | --------------------------------- | ---------------------------- | ------------------------------------------------ |
| `POST` | `/api/v1/payments/stripe/webhook` | Stripe signature, downstream | Forwards the raw Stripe event to Payment Service |

The route returns `200` after Payment Service verifies the signature and transactionally records a managed succeeded, failed, processing, or canceled event with its outbox message. A missing or invalid payload or signature returns `400`; Payment Service or PostgreSQL unavailability returns `503` so Stripe can retry. RabbitMQ publication happens asynchronously from the outbox. The response is `{ "received": true }` for a verified event.

## Request validation

The global `ValidationPipe` enables transformation, removes no declared fields, and rejects unknown fields with `forbidNonWhitelisted`. Notable constraints include:

- Emails are trimmed, converted to lowercase, validated, and limited to 100 characters.
- Passwords are limited to 128 characters; new passwords require at least 8 characters.
- User and catalog names are trimmed and must contain 2–100 characters.
- Catalog descriptions are optional and limited to 500 characters.
- Menu-item prices are decimal strings with no more than eight integer digits and two fractional digits.
- Path and item identifiers must be UUIDs.
- Menu-item lookup and order item arrays contain 1–100 entries.

Validation is repeated where appropriate by downstream services; HTTP DTO validation is not the domain's only trust boundary.

## Authentication and authorization

The Passport JWT strategy reads a bearer token from the `Authorization` header and verifies:

- ES256 signature using `JWT_ACCESS_PUBLIC`.
- Token expiration.
- Issuer, defaulting to `micro-food-auth`.
- Audience, defaulting to `micro-food-api`.
- The shared access-token payload shape.

A valid payload becomes an authenticated request identity containing `id`, `email`, and `role`. Catalog write routes and Kitchen read routes additionally use `RolesGuard` and accept only `admin` and `kitchen` roles.

## Refresh cookie

The refresh token is stored in the cookie named by `REFRESH_TOKEN_COOKIE` and is never returned in public login or refresh JSON.

Cookie properties:

| Property   | Value                                    |
| ---------- | ---------------------------------------- |
| `HttpOnly` | Always enabled                           |
| `SameSite` | `Strict`                                 |
| `Secure`   | Enabled when `NODE_ENV=production`       |
| Path       | `/api/v1/auth`                           |
| Domain     | Optional `COOKIE_DOMAIN` hostname        |
| Lifetime   | Supplied by Auth Service for the session |

`COOKIE_DOMAIN` must be a hostname without a protocol, port, path, or whitespace. Leave it empty during localhost development.

Refresh failures clear the cookie. Logout is intentionally idempotent from the HTTP client's perspective: a missing cookie still returns success.

## Throttling

Throttling is applied globally per route and client IP. Redis stores counters and block markers atomically, allowing multiple Gateway instances to share limits.

Default values are configurable. Sensitive authentication routes override them:

| Route                            | Limit            | Block duration |
| -------------------------------- | ---------------- | -------------- |
| `POST /api/v1/auth/register`     | 5 per 10 minutes | 10 minutes     |
| `POST /api/v1/auth/login`        | 10 per minute    | 5 minutes      |
| `POST /api/v1/auth/refresh`      | 30 per minute    | 1 minute       |
| `PATCH /api/v1/auth/me/password` | 5 per 15 minutes | 15 minutes     |

Invalid throttling environment values prevent startup. When running behind a reverse proxy, Express trust-proxy configuration must be reviewed so rate limits use the actual client IP.

## gRPC error mapping

The Gateway translates recognized downstream status codes into HTTP exceptions.

| gRPC status           | HTTP behavior                                                       |
| --------------------- | ------------------------------------------------------------------- |
| `INVALID_ARGUMENT`    | `400 Bad Request`                                                   |
| `UNAUTHENTICATED`     | `401 Unauthorized`                                                  |
| `PERMISSION_DENIED`   | `403 Forbidden`                                                     |
| `NOT_FOUND`           | `404 Not Found`                                                     |
| `ALREADY_EXISTS`      | `409 Conflict` for Auth operations                                  |
| `FAILED_PRECONDITION` | `409 Conflict` for Order operations                                 |
| `UNAVAILABLE`         | `503 Service Unavailable`                                           |
| Other failures        | `500 Internal Server Error` with a generic service-specific message |

This mapping is implemented separately in the Auth, Catalog, Order, Payment, and Kitchen Gateway clients. For Stripe webhooks, Payment `INVALID_ARGUMENT` becomes a generic signature `400`, and Payment `UNAVAILABLE` becomes `503`. When a protobuf service adds a new error status, update both the relevant mapping and this table.

## Configuration

Create `apps/api-gateway/.env` for local development.

| Variable                     | Required | Default           | Description                                             |
| ---------------------------- | -------- | ----------------- | ------------------------------------------------------- |
| `PORT`                       | No       | `8080`            | Public HTTP port                                        |
| `METRICS_ENABLED`            | No       | `true`            | Start the internal Prometheus metrics listener          |
| `METRICS_PORT`               | No       | `9091`            | Internal Prometheus metrics port                        |
| `AUTH_GRPC_URL`              | No       | `localhost:5051`  | Auth Service gRPC address                               |
| `CATALOG_GRPC_URL`           | No       | `localhost:5052`  | Catalog Service gRPC address                            |
| `ORDER_GRPC_URL`             | No       | `localhost:5053`  | Order Service gRPC address                              |
| `PAYMENT_GRPC_URL`           | No       | `localhost:5054`  | Payment Service gRPC address                            |
| `KITCHEN_GRPC_URL`           | No       | `localhost:5055`  | Kitchen Service gRPC address                            |
| `REDIS_URL`                  | Yes      | —                 | Redis connection URL                                    |
| `JWT_ACCESS_PUBLIC`          | Yes      | —                 | Base64-encoded P-256 public key                         |
| `JWT_ISSUER`                 | No       | `micro-food-auth` | Expected access-token issuer                            |
| `JWT_AUDIENCE`               | No       | `micro-food-api`  | Expected access-token audience                          |
| `THROTTLE_TTL_MS`            | No       | `60000`           | Default rate-limit window in milliseconds               |
| `THROTTLE_LIMIT`             | No       | `100`             | Default maximum requests per route and client IP        |
| `THROTTLE_BLOCK_DURATION_MS` | No       | `60000`           | Default block duration in milliseconds                  |
| `COOKIE_DOMAIN`              | No       | Host-only cookie  | Optional refresh-cookie domain                          |
| `NODE_ENV`                   | No       | —                 | Enables secure refresh cookies when set to `production` |

The Gateway requires only the public JWT key. The private signing key must remain exclusive to Auth Service.

## Development and operations

From the repository root:

```bash
pnpm infra:up
pnpm dev
pnpm dev:gateway
pnpm dev:payments
pnpm monitoring:up
pnpm monitoring:dev:up
```

`dev` runs every application plus Stripe CLI in one terminal; `dev:payments` is the focused Gateway and Payment workflow. Both require Redis and stop the remaining child processes when any one exits. Obtain the CLI signing secret with `pnpm dev:stripe` before the first combined start. Use `pnpm dev:apps` to run every application without Stripe CLI. When Gateway runs on the host, `monitoring:dev:up` scrapes its default metrics port `9091`; `monitoring:up` is for the containerized application stack.

Useful commands:

```bash
pnpm --filter @food/api-gateway build
pnpm --filter @food/api-gateway test
pnpm test:component
```

The Gateway accepts a valid UUID in `x-request-id` or generates one, returns the normalized value in the response, and forwards it to every downstream gRPC call. Completed or aborted request logs include the same identifier. Responses below 400 use the normal log level, 4xx responses use warning, and 5xx responses use error. The dedicated metrics listener is not mounted under the public `/api` prefix or published by Compose; Prometheus reaches it through the internal network. HTTP metrics use normalized route templates and never use request or domain identifiers as labels. See [Logging, metrics, and request correlation](../observability.md) for formats, metrics, and redaction.

## Testing

The fast component test suite uses separate Auth, Catalog, Order, Payment, and Kitchen files and runs in its own CI job. The tests exercise the real NestJS HTTP layer and shared production bootstrap configuration with in-memory Redis and downstream gRPC boundaries. They require no Docker or external services. Coverage includes every public route, JWT rejection paths, role and DTO enforcement, cookie behavior, request metadata forwarding, blocked-request handling, raw webhook forwarding, and every implemented gRPC-to-HTTP error mapping.

The package also declares a Jest unit-test command, but there are currently no matching unit tests under `apps/api-gateway/src`.

## Source map

```text
apps/api-gateway/
├── src/
│   ├── app.factory.ts             # Shared production/test HTTP configuration and application factory
│   ├── app.module.ts              # Root dependency composition
│   ├── gateway-metrics.ts         # Bounded HTTP metrics and shared Gateway registry
│   ├── http-request-logger.ts     # Request completion logging
│   ├── auth/                      # Auth routes, JWT, roles, cookies, and Auth gRPC client
│   ├── catalog/                   # Catalog routes and Catalog gRPC client
│   ├── kitchen/                   # Kitchen-ticket routes and Kitchen gRPC client
│   ├── order/                     # Order routes and Order gRPC client
│   ├── payment/                   # Stripe webhook ingress and Payment gRPC client
│   └── throttling/                # Global Redis-backed throttling
├── test/                          # Entity-separated Gateway component suites and boundary doubles
└── package.json
```

## Documentation maintenance

The `doc_sync.triggers` front matter identifies source paths whose changes can make this page stale. The documentation automation should compare changed paths with these patterns, request a review of this file, and update `last_updated` only after its contents have been reconciled with the implementation.

When updating the Gateway, verify at minimum:

- Route paths, methods, status codes, and Swagger descriptions.
- DTO normalization and validation constraints.
- Public versus protected routes and role requirements.
- Bearer metadata forwarding to downstream services.
- Refresh-cookie attributes and clearing behavior.
- Rate limits and Redis key behavior.
- gRPC-to-HTTP status mappings.
- Environment variables, defaults, and startup requirements.
- Unit and E2E coverage statements.
