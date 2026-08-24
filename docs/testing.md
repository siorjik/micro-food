---
title: Testing
last_updated: 2026-08-24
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

`pnpm test:e2e` runs the fast mocked Gateway suite. It starts the real NestJS HTTP application, including routing, validation, JWT authentication, role guards, cookie handling, gRPC error mapping, throttling integration, and raw Stripe webhook handling. Redis and all downstream gRPC services are deterministic in-memory test doubles, so this command does not require Docker, PostgreSQL, Redis, RabbitMQ, or Stripe.

## Continuous integration

GitHub Actions runs on pull requests, pushes to `develop`, and manual dispatches. The workflow grants the repository token read-only content access and cancels superseded runs for the same ref.

The `Quality and build` job installs the frozen pnpm lockfile, validates documentation and formatting, validates both the default and Studio Compose configurations, and builds every workspace before running non-mutating type-aware lint checks. Building first makes generated workspace types available on a clean checkout. The job also fails if contract generation changed a committed file, preventing stale generated types. Compose validation creates empty ignored service `.env` files only to satisfy Compose file resolution; it does not start containers or require secrets.

After `Quality and build` succeeds, CI runs the complete mocked Gateway E2E suite in a separate `Gateway E2E` job. Because jobs use separate clean checkouts, that job builds the Contracts, Observability, and Redis packages required by the Gateway before Jest starts. No infrastructure services are started for tests.

The root `pnpm test` command is not a CI gate until packages with declared Jest scripts have matching unit tests. Generated Drizzle metadata is excluded from the repository-wide Prettier check; migration SQL and metadata remain reviewed as migration artifacts.

## Test-file policy

Do not create new `*.spec.ts` files by default. Add spec-based tests only when the user explicitly requests them. When verification coverage is requested, prefer updating an existing appropriate test file before introducing a new test file.

## Mocked Gateway E2E architecture

The fast suite replaces infrastructure at explicit application boundaries:

- `REDIS_CLIENT` is an in-memory double that returns valid throttling results.
- Auth, Catalog, Order, Payment, and Kitchen gRPC clients are Nest provider overrides.
- JWT signing and verification remain real and use an ephemeral P-256 key pair.
- Gateway controllers, DTO validation, guards, service adapters, error mapping, HTTP status codes, and raw webhook bytes remain real.

Gateway tests are separated by controller responsibility into Auth, Catalog, Order, and Payment suites under `apps/api-gateway/test`. Shared setup and token helpers are kept in a non-test helper module. The Gateway Jest configuration does not discover or execute tests from downstream services.

Mocking repositories or service clients is preferred over substituting SQLite for PostgreSQL because SQLite would not reproduce PostgreSQL schemas, constraints, locking, or transaction behavior. The active test commands intentionally avoid PostgreSQL, Redis, RabbitMQ, Docker, and Stripe.

## Current coverage

Fast mocked Gateway coverage:

- All Auth controller endpoints: health check, registration, login, refresh, logout, identity, user update, and password update.
- Auth DTO normalization and validation, JWT protection, refresh-cookie creation/rotation/clearing, and authorization metadata forwarding.
- All Catalog controller endpoints: category and menu-item creation, menu reads, multi-item reads, and single-item reads.
- Catalog JWT protection, admin/kitchen write roles, customer rejection, DTO normalization, UUID queries, and authorization metadata forwarding.
- All Order controller endpoints: order creation, PaymentIntent creation, and payment-status reads.
- Order JWT authentication, request and route validation, response shapes, and authorization metadata forwarding.
- PaymentIntent creation proxy and payment-status response shapes.
- Raw Stripe webhook byte/signature forwarding and gRPC-to-HTTP error mapping.
- Gateway `x-request-id` normalization, response exposure, and Auth gRPC metadata forwarding.

## Known gaps

- No matching unit tests in Gateway, Auth, or Catalog source trees.
- Order Service has no package-level test command or local automated tests.
- No Payment Service test command or local tests.
- No Kitchen Service test command or local tests.
- Migrations, SQL transactions, `SKIP LOCKED`, publisher confirms, RabbitMQ retries/dead letters, and BullMQ are not exercised against real infrastructure.
- Domain lifecycle event names and structured field values are compiled and linted but do not yet have dedicated automated assertions.
- Kitchen Service is compiled but not started by the mocked suite.
- Auth and Catalog downstream gRPC error branches and actual throttling-limit exhaustion need broader E2E coverage.
- No formal coverage threshold is configured.

New automated tests should preserve the mocked-infrastructure boundary unless the test strategy is explicitly changed.
