---
title: Testing
last_updated: 2026-08-19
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
```

`pnpm test` recursively runs declared package-level Jest scripts. It currently fails because Gateway, Auth, and Catalog declare unit-test scripts but contain no matching tests. Order Service declares no test script.

`pnpm test:e2e` is the meaningful current integration suite.

## Continuous integration

GitHub Actions runs on pull requests, pushes to `develop`, and manual dispatches. The workflow grants the repository token read-only content access and cancels superseded runs for the same ref.

The `Quality and build` job installs the frozen pnpm lockfile, validates documentation and formatting, validates both the default and Studio Compose configurations, and builds every workspace before running non-mutating type-aware lint checks. Building first makes generated workspace types available on a clean checkout. The job also fails if contract generation changed a committed file, preventing stale generated types. Compose validation creates empty ignored service `.env` files only to satisfy Compose file resolution; it does not start containers or require secrets.

The independent `E2E` job starts disposable PostgreSQL and Redis service containers and runs `pnpm test:e2e` against `micro_food_e2e` and Redis database `15`. The existing runner creates and migrates the isolated database, generates ephemeral JWT keys, builds the workspaces, and executes the multi-service HTTP/gRPC suite. RabbitMQ and Stripe are not required by the current E2E coverage.

The root `pnpm test` command is not a CI gate until packages with declared Jest scripts have matching unit tests. Generated Drizzle metadata is excluded from the repository-wide Prettier check; migration SQL and metadata remain reviewed as migration artifacts.

## Test-file policy

Do not create new `*.spec.ts` files by default. Add spec-based tests only when the user explicitly requests them. When verification coverage is requested, prefer updating an existing appropriate test file before introducing a new test file.

## E2E architecture

The root runner:

1. Loads the local Auth Service environment as a base.
2. Derives or accepts an isolated E2E database URL.
3. Verifies that the database name contains `test` or `e2e`.
4. Verifies that Redis uses a dedicated non-zero database.
5. Creates the PostgreSQL test database when missing.
6. Builds all workspaces.
7. Applies Auth, Catalog, and Order migrations.
8. Starts Gateway, Auth, Catalog, and Order in the Jest process.
9. Runs HTTP requests across real gRPC, PostgreSQL, and Redis boundaries.

Ephemeral P-256 keys are generated for the suite. Default ports are `55051`–`55053`, the database is `micro_food_e2e`, and Redis database `15` is used.

## Overrides

| Variable               | Purpose                                |
| ---------------------- | -------------------------------------- |
| `E2E_DATABASE_URL`     | Explicit safe PostgreSQL test database |
| `E2E_REDIS_URL`        | Dedicated non-zero Redis database      |
| `E2E_AUTH_GRPC_URL`    | Auth test address                      |
| `E2E_CATALOG_GRPC_URL` | Catalog test address                   |
| `E2E_ORDER_GRPC_URL`   | Order test address                     |

PostgreSQL and Redis must already be reachable. The runner can create the test database but does not start Compose automatically.

## Current coverage

- Registration success, invalid input, and duplicate email.
- Login success, session creation, invalid credentials, and invalid input.
- Catalog authentication, write authorization, and menu-item reads.
- Authentication requirement and a successful order-creation flow.

## Known gaps

- No matching unit tests in Gateway, Auth, or Catalog source trees.
- No Order Service test command or local tests.
- No Payment Service test command or local tests.
- No Kitchen Service test command or local tests.
- No RabbitMQ integration coverage; broker I/O is disabled under `NODE_ENV=test` to preserve test isolation.
- No BullMQ integration coverage; Kitchen disables its queue and worker under `NODE_ENV=test`.
- Payment Service is not included in the multi-service E2E runner, so PaymentIntent creation, Stripe webhook verification, and the resulting paid-order transition are not covered automatically.
- Kitchen Service is not included in the multi-service E2E runner; only its compilation is currently verified automatically.
- No dedicated successful order-payment E2E test.
- Refresh rotation/reuse, logout, user updates, password changes, and throttling need explicit E2E coverage.
- No formal coverage threshold is configured.

When adding tests, keep destructive cleanup behind the existing test database and Redis safety checks.
