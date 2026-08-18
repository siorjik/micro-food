# Micro Food

Micro Food is a pnpm monorepo for a food-platform backend built with NestJS microservices. External clients communicate with the HTTP API gateway, while internal services communicate through gRPC contracts shared by the workspace.

## Architecture

| Workspace               | Description                                                               | Default address                |
| ----------------------- | ------------------------------------------------------------------------- | ------------------------------ |
| `@food/api-gateway`     | Public HTTP entry point. Converts HTTP requests into internal gRPC calls. | `http://localhost:8080/api/v1` |
| `@food/auth-service`    | Authentication microservice and owner of the `auth` PostgreSQL schema.    | `localhost:5051` (gRPC)        |
| `@food/catalog-service` | Catalog microservice and owner of the `catalog` PostgreSQL schema.        | `localhost:5052` (gRPC)        |
| `@food/order-service`   | Order microservice and owner of the `orders` PostgreSQL schema.           | `localhost:5053` (gRPC)        |
| `@food/contracts`       | Shared protobuf definitions and generated TypeScript/NestJS types.        | Not a runnable service         |
| `@food/redis`           | Shared NestJS/ioredis connection infrastructure for future services.      | Not a runnable service         |

Current request flow:

```text
HTTP client
    -> GET /api/v1/auth/check
    -> API Gateway
    -> AuthService.Check (gRPC)
    -> Auth Service
```

Catalog request flow:

```text
Authenticated HTTP client
    -> API Gateway JWT and role guards
    -> CatalogService method (gRPC with bearer metadata)
    -> Catalog Service JWT and role guards
    -> catalog PostgreSQL schema
```

Order creation flow:

```text
Authenticated HTTP client
    -> POST /api/v1/orders
    -> API Gateway JWT guard
    -> OrderService.CreateOrder (gRPC with bearer metadata)
    -> Order Service JWT guard
    -> CatalogService.GetMenuItemsByIds (gRPC with bearer metadata)
    -> orders PostgreSQL schema transaction
```

## Requirements

- Node.js 24 or newer
- pnpm 11.20.0
- Docker with Docker Compose (for PostgreSQL, Redis, and RabbitMQ)

Enable the package manager declared by the project and install dependencies:

```bash
corepack enable
pnpm install
```

## Application settings

Environment files are app-specific and excluded from Git.

Create `apps/api-gateway/.env`:

```dotenv
PORT=8080
AUTH_GRPC_URL=localhost:5051
CATALOG_GRPC_URL=localhost:5052
ORDER_GRPC_URL=localhost:5053
REDIS_URL=redis://localhost:6379
THROTTLE_TTL_MS=60000
THROTTLE_LIMIT=100
THROTTLE_BLOCK_DURATION_MS=60000
COOKIE_DOMAIN=
JWT_ACCESS_PUBLIC=<base64-encoded-P-256-public-key>
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

Create `apps/auth-service/.env`:

```dotenv
AUTH_GRPC_URL=0.0.0.0:5051
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
JWT_ACCESS_PRIVATE=<base64-encoded-P-256-private-key>
JWT_ACCESS_PUBLIC=<base64-encoded-P-256-public-key>
ACCESS_TOKEN_TTL_SECONDS=900
REFRESH_TOKEN_TTL_SECONDS=2592000
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

Create `apps/catalog-service/.env` using the same PostgreSQL database as the auth service:

```dotenv
CATALOG_GRPC_URL=0.0.0.0:5052
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
JWT_ACCESS_PUBLIC=<base64-encoded-P-256-public-key>
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

Create `apps/order-service/.env` using the same PostgreSQL database as the auth and catalog services:

```dotenv
ORDER_GRPC_URL=0.0.0.0:5053
CATALOG_GRPC_URL=localhost:5052
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
JWT_ACCESS_PUBLIC=<base64-encoded-P-256-public-key>
JWT_ISSUER=micro-food-auth
JWT_AUDIENCE=micro-food-api
```

| Variable                     | App          | Description                                        | Default           |
| ---------------------------- | ------------ | -------------------------------------------------- | ----------------- |
| `PORT`                       | API gateway  | Public HTTP port                                   | `8080`            |
| `AUTH_GRPC_URL`              | API gateway  | Address used to reach the auth service             | `localhost:5051`  |
| `CATALOG_GRPC_URL`           | API gateway  | Address used to reach the catalog service          | `localhost:5052`  |
| `ORDER_GRPC_URL`             | API gateway  | Address used to reach the order service            | `localhost:5053`  |
| `REDIS_URL`                  | API gateway  | Redis connection URL                               | Required          |
| `THROTTLE_TTL_MS`            | API gateway  | Default rate-limit window in milliseconds          | `60000`           |
| `THROTTLE_LIMIT`             | API gateway  | Default maximum requests per route and IP address  | `100`             |
| `THROTTLE_BLOCK_DURATION_MS` | API gateway  | Default block duration in milliseconds             | `60000`           |
| `COOKIE_DOMAIN`              | API gateway  | Optional refresh-cookie domain; omit for localhost | Not set           |
| `AUTH_GRPC_URL`              | Auth service | Address on which the gRPC server listens           | `0.0.0.0:5051`    |
| `DATABASE_URL`               | Auth service | PostgreSQL connection string used by Drizzle       | Required          |
| `JWT_ACCESS_PRIVATE`         | Auth service | Base64 P-256 private key used to sign JWTs         | Required          |
| `JWT_ACCESS_PUBLIC`          | All services | Base64 P-256 public key used to verify JWTs        | Required          |
| `ACCESS_TOKEN_TTL_SECONDS`   | Auth service | Access-token lifetime in seconds                   | Required          |
| `REFRESH_TOKEN_TTL_SECONDS`  | Auth service | Absolute refresh-session lifetime in seconds       | Required          |
| `JWT_ISSUER`                 | All services | Expected JWT issuer                                | `micro-food-auth` |
| `JWT_AUDIENCE`               | All services | Expected JWT audience                              | `micro-food-api`  |
| `CATALOG_GRPC_URL`           | Catalog      | Address on which the gRPC server listens           | `0.0.0.0:5052`    |
| `DATABASE_URL`               | Catalog      | Shared PostgreSQL database containing `catalog`    | Required          |
| `ORDER_GRPC_URL`             | Order        | Address on which the gRPC server listens           | `0.0.0.0:5053`    |
| `CATALOG_GRPC_URL`           | Order        | Address used to reach the catalog service          | `localhost:5052`  |
| `DATABASE_URL`               | Order        | Shared PostgreSQL database containing `orders`     | Required          |

The private value belongs only in the auth service environment. The matching public value is shared with the API Gateway, auth service, catalog service, and order service so each can verify access tokens.

Leave `COOKIE_DOMAIN` empty for localhost. In production, use only a hostname such as `api.example.com` or `.example.com`; do not include `http://`, a port, or a URL path. The refresh-cookie path is configured separately as `/api/v1/auth`.

The API gateway should use a reachable auth-service host. `localhost` is appropriate when both apps run directly on the same machine; containerized deployments should use the auth service's network hostname instead.

## Development

Start all services from the repository root:

```bash
pnpm dev
```

Start one service:

```bash
pnpm dev:gateway
pnpm dev:auth
pnpm dev:catalog
pnpm dev:order
```

Check the current HTTP-to-gRPC integration:

```bash
curl http://localhost:8080/api/v1/auth/check
```

Expected response:

```json
{
  "service": "auth-service",
  "status": "ok"
}
```

### Local infrastructure

The root Compose stack provides PostgreSQL, Redis, and RabbitMQ on a shared `micro_food` network. Start all infrastructure from the repository root:

```bash
pnpm infra:up
```

Start only RabbitMQ when the other infrastructure is already available locally:

```bash
pnpm infra:rabbitmq:up
```

| Service    | Host connection                                                | Container connection                                          |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | `postgresql://micro_food:micro_food@localhost:5432/micro_food` | `postgresql://micro_food:micro_food@postgres:5432/micro_food` |
| Redis      | `redis://localhost:6379`                                       | `redis://redis:6379`                                          |
| RabbitMQ   | `amqp://micro_food:micro_food@localhost:5672`                  | `amqp://micro_food:micro_food@rabbitmq:5672`                  |

The RabbitMQ management UI is available at [http://localhost:15672](http://localhost:15672) with username `micro_food` and password `micro_food`. Ports bind only to localhost, while future application containers can join the `micro_food` network and use the container connection addresses above.

Compose defaults are documented in the root `.env.example`. Copy it to the root `.env` only when you need to override images, credentials, ports, or the network name:

```bash
cp .env.example .env
```

Follow infrastructure logs or stop the stack without deleting persisted data:

```bash
pnpm infra:logs
pnpm infra:down
```

PostgreSQL, Redis, and RabbitMQ data is retained in named volumes. Run `docker compose down --volumes` only when you intentionally want to delete all local infrastructure data.

Register a customer:

```bash
curl --request POST http://localhost:8080/api/v1/auth/register \
  --header 'Content-Type: application/json' \
  --data '{"email":"user@example.com","name":"Test User","password":"password1"}'
```

Registration is validated with NestJS `ValidationPipe` and `class-validator`, normalizes the email to lowercase, hashes the password with Argon2, and creates a user with the `customer` role. Passwords must be 8–128 characters.

Log in with a registered user:

```bash
curl --request POST http://localhost:8080/api/v1/auth/login \
  --cookie-jar cookies.txt \
  --header 'Content-Type: application/json' \
  --data '{"email":"user@example.com","password":"password1"}'
```

Successful login returns the authenticated user's public fields nested under `user`, together with an ES256 access token. It creates a separate database session and writes the refresh token to an `HttpOnly` cookie. The refresh token is never included in the public JSON response. Invalid credentials return the same `401 Unauthorized` response whether the email or password is incorrect.

Rotate the refresh token and obtain a new access token:

```bash
curl --request POST http://localhost:8080/api/v1/auth/refresh \
  --cookie cookies.txt \
  --cookie-jar cookies.txt
```

Log out the current session:

```bash
curl --request POST http://localhost:8080/api/v1/auth/logout \
  --cookie cookies.txt \
  --cookie-jar cookies.txt
```

Verify the access token through the protected endpoint:

```bash
curl http://localhost:8080/api/v1/auth/me \
  --header 'Authorization: Bearer <access-token>'
```

Update the authenticated user's email, name, or both:

```bash
curl --request PATCH http://localhost:8080/api/v1/auth/me \
  --header 'Authorization: Bearer <access-token>' \
  --header 'Content-Type: application/json' \
  --data '{"email":"updated@example.com","name":"Updated User"}'
```

Update the authenticated user's password:

```bash
curl --request PATCH http://localhost:8080/api/v1/auth/me/password \
  --header 'Authorization: Bearer <access-token>' \
  --header 'Content-Type: application/json' \
  --data '{"currentPassword":"password1","newPassword":"new-password1"}'
```

Both update endpoints require an access token. The API Gateway validates it for the HTTP request, forwards it as gRPC metadata, and the auth service validates it again before changing auth-owned data.

Changing the password revokes all refresh sessions and clears the current refresh cookie. Already issued access tokens remain valid until their short expiration.

Create an order from current Catalog menu items:

```bash
curl --request POST http://localhost:8080/api/v1/orders \
  --header 'Authorization: Bearer <access-token>' \
  --header 'Content-Type: application/json' \
  --data '{"items":[{"menuItemId":"<menu-item-uuid>","quantity":2}]}'
```

Order Service retrieves the authoritative name, price, and availability from Catalog Service. The client cannot submit prices or customer IDs.

## Refresh sessions

Each login creates an independent row in `auth.sessions`, allowing the same user to remain logged in on multiple devices. The row stores the user agent and only a SHA-256 hash of the current refresh token; the token itself is never stored in PostgreSQL.

Every refresh operation atomically replaces the stored hash and returns a rotated `HttpOnly`, `SameSite=Strict` cookie. In production the cookie is also `Secure`. The session retains its original absolute expiration, so repeated rotations cannot extend it indefinitely.

If an older correctly signed refresh token is presented after rotation, the stored hash no longer matches and the affected session is revoked. Other sessions belonging to the same user remain active. Clients should serialize refresh requests because strict reuse detection intentionally treats competing refresh requests as token reuse.

Interactive OpenAPI documentation for the API Gateway is available at:

```text
http://localhost:8080/docs
```

## Database and migrations

The auth service uses PostgreSQL through Drizzle ORM. `DatabaseModule` provides a typed Drizzle connection through NestJS dependency injection and closes the PostgreSQL pool during application shutdown.

Drizzle does not create the PostgreSQL database itself. Create `micro_food` first, or use another existing database and update `DATABASE_URL`:

```bash
createdb micro_food
```

Apply pending migrations from the repository root:

```bash
pnpm --filter @food/auth-service db:migrate
```

Create a named custom migration:

```bash
pnpm --filter @food/auth-service db:generate create-users
```

The migration name is required. Because generation uses `--custom`, Drizzle creates the migration file but its SQL must be filled manually.

Open Drizzle Studio:

```bash
pnpm --filter @food/auth-service db:studio
```

Database-related files:

```text
apps/auth-service/
├── drizzle.config.ts
├── drizzle/                  # SQL migrations and Drizzle metadata
└── src/db/
    ├── database.module.ts    # NestJS providers and pool lifecycle
    ├── database.ts           # Typed Drizzle client factory
    └── schema/               # Drizzle table definitions
```

To inject the database into a NestJS provider:

```ts
import { Inject, Injectable } from '@nestjs/common'
import { DATABASE_CONNECTION, type Database } from '../db'

@Injectable()
export class UserRepository {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly db: Database
  ) {}
}
```

The module containing that provider must import `DatabaseModule`.

## Redis infrastructure

`@food/redis` provides a reusable NestJS dynamic module, typed `ioredis` client, connection lifecycle, error logging, and graceful shutdown. It shares infrastructure code; each independently running service creates and owns its own Redis connection.

The API Gateway imports the package and connects during startup using `REDIS_URL`:

```ts
RedisModule.forRootAsync({
  isGlobal: true,
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => ({
    url: configService.getOrThrow<string>('REDIS_URL')
  })
})
```

Feature-specific behavior such as throttling, access-token revocation, caching, and future BullMQ queues stays outside the generic connection package.

### API throttling

The API Gateway applies NestJS throttling globally and stores counters in Redis, so future gateway replicas share the same limits. The default limit is configurable through the gateway environment and applies per route and client IP address.

Sensitive auth routes override the default:

| Route                            | Limit        | Block duration |
| -------------------------------- | ------------ | -------------- |
| `POST /api/v1/auth/register`     | 5/10 minutes | 10 minutes     |
| `POST /api/v1/auth/login`        | 10/minute    | 5 minutes      |
| `POST /api/v1/auth/refresh`      | 30/minute    | 1 minute       |
| `PATCH /api/v1/auth/me/password` | 5/15 minutes | 15 minutes     |

Blocked requests return `429 Too Many Requests` with standard rate-limit and retry headers. Redis operations are atomic, and counter/block keys expire automatically. If the gateway is deployed behind a trusted reverse proxy, configure Express `trust proxy` correctly so `request.ip` contains the original client address.

### End-to-end tests

The API Gateway E2E suite starts the real Gateway, Auth, Catalog, and Order services in the same test process and exercises the HTTP, gRPC, PostgreSQL, and Redis boundaries. It uses `micro_food_e2e` and Redis database `15` by default, creates the PostgreSQL database when it is missing, applies migrations, and cleans test data automatically.

```bash
pnpm test:e2e
```

By default, the runner reuses the PostgreSQL connection from `apps/auth-service/.env`, replacing only its database name with `micro_food_e2e`. It uses Redis at `redis://localhost:6379/15` and service ports `55051`–`55053`. No E2E-specific environment file is needed. CI or non-standard local setups can override these defaults with `E2E_DATABASE_URL`, `E2E_REDIS_URL`, `E2E_AUTH_GRPC_URL`, `E2E_CATALOG_GRPC_URL`, and `E2E_ORDER_GRPC_URL`. Safety checks require the PostgreSQL database name to contain `test` or `e2e` and Redis to use a non-zero database.

## gRPC contracts

Source contracts live in `packages/contracts/proto`, including `auth.proto`, `catalog.proto`, and `order.proto`. Generated code belongs in `packages/contracts/src/generated` and should not be edited manually.

After changing a `.proto` file, regenerate and build the contracts:

```bash
pnpm contracts:generate
pnpm contracts:build
```

Applications import the public package entry point:

```ts
import { AUTH_SERVICE_NAME, type CheckResponse } from '@food/contracts/auth'
```

Do not import from `@food/contracts/src` or `src/generated`; package exports intentionally hide those implementation paths.

## Common commands

Run these commands from the repository root:

| Command                   | Description                                  |
| ------------------------- | -------------------------------------------- |
| `pnpm dev`                | Start all runnable apps in watch mode        |
| `pnpm start`              | Start all runnable apps                      |
| `pnpm build`              | Build all workspaces in dependency order     |
| `pnpm test`               | Run workspace test suites                    |
| `pnpm lint`               | Run workspace linters                        |
| `pnpm format`             | Format the repository with Prettier          |
| `pnpm format:check`       | Check formatting without changing files      |
| `pnpm contracts:generate` | Regenerate TypeScript code from protobuf     |
| `pnpm contracts:build`    | Regenerate and compile the contracts package |

For a production-style local start:

```bash
pnpm build
pnpm start:prod
```

## Repository layout

```text
micro-food/
├── apps/
│   ├── api-gateway/
│   ├── auth-service/
│   ├── catalog-service/
│   └── order-service/
├── packages/
│   ├── contracts/
│   └── redis/
├── package.json
└── pnpm-workspace.yaml
```

New microservices should be added under `apps/`; shared runtime libraries and contracts belong under `packages/`.
