---
title: Testing
last_updated: 2026-08-25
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
pnpm test:component
```

`pnpm test` recursively runs declared package-level Jest scripts. It currently fails because Gateway, Auth, and Catalog declare unit-test scripts but contain no matching tests. Order Service declares no test script.

`pnpm test:component` runs the fast Gateway component test suite. It starts the real NestJS HTTP application, including HTTP metrics collection, request logging, routing, validation, JWT authentication, role guards, cookie handling, gRPC error mapping, throttling behavior, Swagger setup, and raw Stripe webhook handling used by the production bootstrap. Dedicated Gateway and Auth metrics listeners belong to their `main.ts` bootstraps and are not opened by component tests. Redis and all downstream gRPC services are deterministic in-memory test doubles, so this command does not require Docker, PostgreSQL, Redis, RabbitMQ, Prometheus, Grafana, or Stripe.

The full-container and host-development monitoring modes are operational workflows, not test runners. Validate both Compose configurations and smoke-test their Prometheus targets separately from the component suite.

## Continuous integration

GitHub Actions runs on pull requests, pushes to `develop`, and manual dispatches. The workflow grants the repository token read-only content access and cancels superseded runs for the same ref.

The `Quality and build` job checks out full Git history, installs the frozen pnpm lockfile, validates documentation and formatting, validates both the default and Studio Compose configurations, and builds every workspace before running non-mutating type-aware lint checks. Documentation validation compares the pull-request base to its head, the pre-push commit to the new push head, or the latest commit for a manual run. This keeps `doc_sync` trigger enforcement effective in the clean CI checkout. Building first makes generated workspace types available on a clean checkout. The job also fails if contract generation changed a committed file, preventing stale generated types. Compose validation creates empty ignored service `.env` files only to satisfy Compose file resolution; it does not start containers or require secrets.

After `Quality and build` succeeds, CI runs the complete Gateway component test suite in a separate `Gateway component tests` job. Because jobs use separate clean checkouts, that job builds the Contracts, Observability, and Redis packages required by the Gateway before Jest starts. No infrastructure services are started for tests.

The root `pnpm test` command is not a CI gate until packages with declared Jest scripts have matching unit tests. Generated Drizzle metadata is excluded from the repository-wide Prettier check; migration SQL and metadata remain reviewed as migration artifacts.

## Test-file policy

Do not create new `*.spec.ts` files by default. Add spec-based tests only when the user explicitly requests them. When verification coverage is requested, prefer updating an existing appropriate test file before introducing a new test file.

## Gateway component test architecture

The fast suite replaces infrastructure at explicit application boundaries:

- `REDIS_CLIENT` is a controllable in-memory boundary double that returns scripted throttling results.
- Auth, Catalog, Order, Payment, and Kitchen gRPC clients are Nest provider overrides.
- JWT signing and verification remain real and use an ephemeral P-256 key pair.
- Gateway controllers, DTO validation, guards, service adapters, error mapping, HTTP status codes, and raw webhook bytes remain real.

Gateway tests are separated by controller responsibility into Auth, Catalog, Order, Payment, and Kitchen suites under `apps/api-gateway/test`. Shared setup and token helpers are kept in a non-test helper module. The Gateway Jest configuration discovers only `*.component-test.ts` files and does not execute tests from downstream services.

Mocking repositories or service clients is preferred over substituting SQLite for PostgreSQL because SQLite would not reproduce PostgreSQL schemas, constraints, locking, or transaction behavior. The active test commands intentionally avoid PostgreSQL, Redis, RabbitMQ, Docker, and Stripe.

## Current coverage

Gateway component test coverage currently consists of 32 tests across five suites:

- All Auth controller endpoints: health check, registration, login, refresh, logout, identity, user update, and password update.
- Auth DTO normalization and validation, expired/malformed/incorrectly scoped JWT rejection, refresh-cookie creation/rotation/clearing, authorization metadata forwarding, and every implemented Auth gRPC error mapping.
- All Catalog controller endpoints: category and menu-item creation, menu reads, multi-item reads, and single-item reads.
- Catalog JWT protection, admin/kitchen write roles, customer rejection, DTO normalization, unknown-field rejection, UUID queries, authorization metadata forwarding, and every implemented Catalog gRPC error mapping.
- All Order controller endpoints: order creation, PaymentIntent creation, and payment-status reads.
- Order JWT authentication, request and route validation, response shapes, authorization metadata forwarding, and every implemented Order gRPC error mapping.
- PaymentIntent creation proxy and payment-status response shapes.
- Both Kitchen ticket reads, admin/kitchen role enforcement, customer rejection, UUID validation, metadata forwarding, and every implemented Kitchen gRPC error mapping.
- Raw Stripe webhook byte/signature forwarding, required-input rejection, throttling bypass, and every implemented Payment gRPC error mapping.
- Gateway root routing, `x-request-id` normalization, response exposure, and Auth/Kitchen gRPC metadata forwarding.
- Gateway `429` handling when the throttling storage boundary reports a blocked request.

## Known gaps

- No matching unit tests in Gateway, Auth, or Catalog source trees.
- Order Service has no package-level test command or local automated tests.
- No Payment Service test command or local tests.
- No Kitchen Service test command or local tests.
- Migrations, SQL transactions, `SKIP LOCKED`, publisher confirms, RabbitMQ retries/dead letters, and BullMQ are not exercised against real infrastructure.
- Domain lifecycle event names and structured field values are compiled and linted but do not yet have dedicated automated assertions.
- Auth's gRPC and authentication-outcome metrics are compile-checked and live-smoke-tested through Compose, but do not yet have dedicated automated assertions.
- Downstream services, real gRPC serialization and transport, and Kitchen Service workers are not started by the component suite.
- The Redis Lua throttling algorithm and actual limit exhaustion are not exercised against Redis; the suite verifies Gateway behavior against scripted storage results.
- Production-only refresh-cookie configuration does not have a dedicated automated assertion.
- No formal coverage threshold is configured.

New Gateway component tests should preserve the in-memory external-boundary design unless the test strategy is explicitly changed. Full system E2E tests must use separately named commands and isolated real infrastructure.
