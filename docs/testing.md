---
title: Testing
last_updated: 2026-08-20
doc_sync:
  triggers:
    - .github/workflows/**
    - .prettierignore
    - apps/**/test/**
    - apps/**/*.spec.ts
    - apps/**/*.test.ts
    - apps/*/package.json
    - apps/api-gateway/src/payment/**
    - apps/payment-service/src/**
    - apps/kitchen-service/src/**
    - package.json
    - compose.yaml
  instructions:
    - Recheck commands, coverage, dependencies, isolation defaults, safety checks, and known gaps.
    - Update last_updated when this document changes materially.
---

# Testing

## Commands

```bash
pnpm test
pnpm test:e2e
pnpm test:integration
```

`pnpm test` recursively runs declared package-level Jest scripts. It currently fails because Gateway, Auth, and Catalog declare unit-test scripts but contain no matching tests. Order Service declares no test script.

`pnpm test:e2e` runs the fast Gateway payment suite. It starts the real NestJS HTTP application, including routing, validation, JWT authentication, gRPC error mapping, throttling integration, and raw Stripe webhook handling. Redis and all downstream gRPC services are deterministic in-memory test doubles, so this command does not require Docker, PostgreSQL, Redis, RabbitMQ, or Stripe.

`pnpm test:integration` runs the multi-service integration suite against isolated PostgreSQL, Redis, and RabbitMQ instances. Stripe remains a deterministic test double. Use this slower command to verify migrations, repository transactions, gRPC transport, the payment outbox, RabbitMQ delivery, and cross-service state changes.

## Continuous integration

GitHub Actions runs on pull requests, pushes to `develop`, and manual dispatches. The workflow grants the repository token read-only content access and cancels superseded runs for the same ref.

The `Quality and build` job installs the frozen pnpm lockfile, validates documentation and formatting, validates both the default and Studio Compose configurations, and builds every workspace before running non-mutating type-aware lint checks. Building first makes generated workspace types available on a clean checkout. The job also fails if contract generation changed a committed file, preventing stale generated types. Compose validation creates empty ignored service `.env` files only to satisfy Compose file resolution; it does not start containers or require secrets.

The `Quality and build` job also runs `pnpm test:e2e`; no infrastructure services are needed for that step. The independent `E2E` job starts disposable PostgreSQL, Redis, and RabbitMQ service containers and runs `pnpm test:integration` against `micro_food_e2e` and Redis database `15`. The runner creates and migrates the isolated database, generates ephemeral JWT keys, builds the workspaces, and executes the multi-service HTTP/gRPC suite. Payment uses a deterministic Stripe test double, so no Stripe account or network request is required.

The root `pnpm test` command is not a CI gate until packages with declared Jest scripts have matching unit tests. Generated Drizzle metadata is excluded from the repository-wide Prettier check; migration SQL and metadata remain reviewed as migration artifacts.

## Test-file policy

Do not create new `*.spec.ts` files by default. Add spec-based tests only when the user explicitly requests them. When verification coverage is requested, prefer updating an existing appropriate test file before introducing a new test file.

## Mocked Gateway E2E architecture

The fast suite replaces infrastructure at explicit application boundaries:

- `REDIS_CLIENT` is an in-memory double that returns valid throttling results.
- Auth, Catalog, Order, Payment, and Kitchen gRPC clients are Nest provider overrides.
- JWT signing and verification remain real and use an ephemeral P-256 key pair.
- Gateway controllers, DTO validation, guards, service adapters, error mapping, HTTP status codes, and raw webhook bytes remain real.

Mocking repositories or service clients is preferred over substituting SQLite for PostgreSQL because SQLite would not reproduce PostgreSQL schemas, constraints, locking, or transaction behavior. The mocked suite intentionally does not claim coverage for migrations, SQL, RabbitMQ acknowledgements, publisher confirms, or outbox concurrency; those belong to the integration suite.

## Integration architecture

The root runner:

1. Loads the local Auth Service environment as a base.
2. Derives or accepts an isolated E2E database URL.
3. Verifies that the database name contains `test` or `e2e`.
4. Verifies that Redis uses a dedicated non-zero database.
5. Verifies that RabbitMQ uses a dedicated vhost containing `test` or `e2e`.
6. Creates the PostgreSQL test database when missing.
7. Builds all workspaces.
8. Applies Auth, Catalog, Order, and Payment migrations.
9. Starts Gateway, Auth, Catalog, Order, and Payment in the Jest process.
10. Runs HTTP requests across real gRPC, PostgreSQL, Redis, and RabbitMQ boundaries.

Ephemeral P-256 keys are generated for the suite. Default gRPC ports are `55051`–`55054`, the database is `micro_food_e2e`, Redis database `15` is used, and RabbitMQ uses the configured E2E broker. Payment replaces outbound Stripe API operations and signature construction with a deterministic signed test double; the application boundaries remain real.

## Overrides

| Variable               | Purpose                                |
| ---------------------- | -------------------------------------- |
| `E2E_DATABASE_URL`     | Explicit safe PostgreSQL test database |
| `E2E_REDIS_URL`        | Dedicated non-zero Redis database      |
| `E2E_AUTH_GRPC_URL`    | Auth test address                      |
| `E2E_CATALOG_GRPC_URL` | Catalog test address                   |
| `E2E_ORDER_GRPC_URL`   | Order test address                     |
| `E2E_PAYMENT_GRPC_URL` | Payment test address                   |
| `E2E_RABBITMQ_URL`     | Dedicated E2E RabbitMQ vhost URL       |

PostgreSQL, Redis, and RabbitMQ must already be reachable. The runner can create the test database but does not start Compose automatically.

For a local Compose broker, create the isolated vhost once and grant the local development user access before running the suite:

```bash
docker compose exec rabbitmq rabbitmqctl add_vhost micro_food_e2e
docker compose exec rabbitmq rabbitmqctl set_permissions -p micro_food_e2e micro_food '.*' '.*' '.*'
pnpm test:integration
```

If the vhost already exists, skip the `add_vhost` command and reapply only the permissions when needed. CI creates the same vhost through the RabbitMQ container environment.

## Current coverage

Fast mocked Gateway coverage:

- JWT authentication for payment routes.
- PaymentIntent creation proxy and payment-status response shapes.
- Authorization metadata forwarding to Order Service.
- Raw Stripe webhook byte/signature forwarding and gRPC-to-HTTP error mapping.

Real-infrastructure integration coverage:

- Registration success, invalid input, and duplicate email.
- Login success, session creation, invalid credentials, and invalid input.
- Catalog authentication, write authorization, and menu-item reads.
- Authentication requirement and a successful order-creation flow.
- PaymentIntent creation and reuse through Gateway.
- Failed-payment webhook persistence and authenticated status reads.
- Successful and duplicate webhook delivery, outbox deduplication, and the paid-order transition.

## Known gaps

- No matching unit tests in Gateway, Auth, or Catalog source trees.
- No Order Service test command or local tests.
- No Payment Service test command or local tests.
- No Kitchen Service test command or local tests.
- RabbitMQ retry/dead-letter failure paths still lack integration coverage.
- No BullMQ integration coverage; Kitchen disables its queue and worker under `NODE_ENV=test`.
- Kitchen Service is not included in the multi-service E2E runner; only its compilation is currently verified automatically.
- Refresh rotation/reuse, logout, user updates, password changes, and throttling need explicit E2E coverage.
- No formal coverage threshold is configured.

When adding tests, keep destructive cleanup behind the existing test database and Redis safety checks.
