---
title: Infrastructure
last_updated: 2026-08-25
doc_sync:
  triggers:
    - compose.yaml
    - .dockerignore
    - .env.example
    - package.json
    - apps/*/Dockerfile
    - packages/redis/src/**
    - packages/messaging/src/**
    - apps/order-service/src/order/**
    - apps/api-gateway/src/throttling/**
    - apps/api-gateway/src/payment/**
    - apps/payment-service/src/**
    - apps/kitchen-service/src/**
    - apps/kitchen-service/package.json
    - infrastructure/monitoring/**
  instructions:
    - Recheck images, ports, credentials, health checks, volumes, network, Redis usage, and RabbitMQ implementation status.
    - Update last_updated when this document changes materially.
---

# Infrastructure

The root Compose stack runs PostgreSQL, Redis, RabbitMQ, all six applications, five one-shot migration jobs, and an optional catalog seed job on the shared `micro_food` network. An optional `monitoring` profile adds Prometheus and Grafana. Only the Gateway and infrastructure development ports are published to `127.0.0.1`; application gRPC and the Gateway/Auth metrics listeners remain internal.

## Commands

```bash
pnpm compose:up
pnpm compose:build
pnpm compose:seed
pnpm compose:studio
pnpm compose:studio:stop
pnpm compose:logs
pnpm compose:down

pnpm infra:up
pnpm infra:rabbitmq:up
pnpm infra:logs
pnpm infra:down

pnpm monitoring:up
pnpm monitoring:logs
pnpm monitoring:down
pnpm monitoring:dev:up
pnpm monitoring:dev:down
```

`compose:up` builds with one operation at a time, runs migrations before database-owning applications, starts the full application stack, and waits for Gateway health. `compose:studio` starts the five Studio profile services and their PostgreSQL and migration dependencies; `compose:studio:stop` stops only those UIs. `infra:up` starts only PostgreSQL, Redis, and RabbitMQ for host-based development. `monitoring:up` starts the Gateway dependency path plus Prometheus and Grafana for containerized application monitoring. `monitoring:dev:up` starts only Prometheus and Grafana in a separate Compose project and scrapes host-run Gateway/Auth processes. The corresponding down commands stop and remove only their two monitoring containers; application containers and named volumes remain. The modes use the same published ports and therefore cannot run simultaneously. Run `docker compose down --volumes` only when intentionally deleting all local data.

## Connections

| Service    | Host connection                                                | Container connection                                          |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | `postgresql://micro_food:micro_food@localhost:5432/micro_food` | `postgresql://micro_food:micro_food@postgres:5432/micro_food` |
| Redis      | `redis://localhost:6379`                                       | `redis://redis:6379`                                          |
| RabbitMQ   | `amqp://micro_food:micro_food@localhost:5672`                  | `amqp://micro_food:micro_food@rabbitmq:5672`                  |

RabbitMQ management UI defaults to [http://localhost:15672](http://localhost:15672), using the default local username and password `micro_food`.

The optional Prometheus UI defaults to [http://localhost:9090](http://localhost:9090). Grafana defaults to [http://localhost:3000](http://localhost:3000) and uses the root `.env` administrator credentials. Both ports bind to `127.0.0.1`.

All published ports bind to `127.0.0.1`. PostgreSQL, Redis, and RabbitMQ each use a persistent named volume and a health check. Redis enables append-only persistence and the `noeviction` memory policy because it stores BullMQ jobs as well as Gateway throttling keys.

## Compose overrides

The root `.env.example` lists image, credential, published-port, and network settings:

```bash
cp .env.example .env
```

Changing a published host port does not affect container-to-container addresses. Changing PostgreSQL or RabbitMQ credentials is applied consistently to infrastructure and containerized application connection URLs, but does not update host-oriented service `.env` files.

## Application images and startup

Each runnable workspace has a multi-stage Dockerfile. A shared cached build compiles all workspaces, then creates production deployments for each application. Runtime containers run as the unprivileged `node` user. The Docker build context excludes Git data, dependencies, build output, logs, and every ignored `.env` secret file.

Auth, Catalog, Order, Payment, and Kitchen migrations run as one-shot Compose services after PostgreSQL becomes healthy. Each owning application waits for its migration job to complete successfully. `catalog-seed` is under the `tools` profile and runs explicitly through `pnpm compose:seed`; it is safe to repeat.

The Gateway health check calls `/api/v1/auth/check`, so `pnpm compose:up` verifies both the public HTTP process and its Auth gRPC dependency before succeeding. Other services fail fast on their required startup connections and use `unless-stopped` restarts.

Drizzle Studio services are opt-in through the `studio` profile and bind only to `127.0.0.1`. Auth, Catalog, Order, Kitchen, and Payment use host ports `4983` through `4987` by default. Each Studio instance uses its owning Drizzle configuration and waits for that service's migration job before starting.

## Current application usage

- Auth, Catalog, Order, Payment, and Kitchen connect directly to PostgreSQL.
- API Gateway connects to Redis for shared throttling state.
- Kitchen uses BullMQ on Redis for delayed preparation simulation jobs.
- `@food/redis` manages the Redis client lifecycle and graceful shutdown.
- Payment publishes succeeded, failed, processing, and canceled lifecycle events from its PostgreSQL outbox. Order consumes `payment.succeeded.v1`, transactionally records `order.paid.v1` in its own outbox, and publishes claimed batches with RabbitMQ confirmation and ownership-checked database updates.
- Order retries failed payment-success messages three times, then routes them to `order.payment-succeeded.v1.dead`.
- `@food/messaging` supplies the generic connection, confirmed publisher, mandatory-route detection, and retrying consumer. Durable outbox events that require a consumer route remain pending when RabbitMQ returns them as unroutable.
- API Gateway receives Stripe webhook HTTPS requests and forwards them to Payment Service over gRPC for signature verification and transactional persistence. Payment's outbox publishes independently.
- Order calls Payment over gRPC, and Payment uses Stripe as an external HTTPS dependency for PaymentIntent creation.

Feature-specific Redis behavior belongs outside `@food/redis`. The package provides generic connection infrastructure, Gateway owns throttling, and Kitchen owns its BullMQ queues and worker configuration.

Applications write through the shared `@food/observability` logger to stdout and stderr. Production output is structured JSON; local host output remains readable. Order, Payment, RabbitMQ delivery, and Kitchen lifecycle records include stable event names and parsed identifiers, statuses, retry counts, timing, or safe error summaries where applicable. The same package supplies a reusable Prometheus registry and internal scrape server. Gateway exposes bounded HTTP metrics and Auth exposes bounded gRPC and authentication-outcome metrics; both also expose default Node.js process metrics. Containerized monitoring scrapes both on their container-local port `9091`; development monitoring reaches host ports `9091` and `9092` through `host.docker.internal`. Prometheus scrapes every five seconds and retains seven days in a named volume. Grafana provisions the Prometheus data source, Gateway HTTP and Auth dashboards, and an adapted pinned Grafana Labs Node.js runtime dashboard from `infrastructure/monitoring`. This repository still does not add a log collector or persistent application log files. See [Logging, metrics, and request correlation](observability.md) for conventions and redaction behavior.

## Operational notes

- Database services verify connectivity during application startup and fail fast.
- Prometheus and Grafana are opt-in Compose services under the `monitoring` profile and persist data in separate named volumes.
- Prometheus waits for the public Gateway health check before starting. Grafana waits for Prometheus readiness and loads its data source and dashboards from read-only provisioning mounts.
- Redis is required for Gateway startup; throttling has no in-memory fallback.
- RabbitMQ is required for Order, Payment, and Kitchen startup, but no public health endpoint reports it.
- Redis is required for Kitchen simulation startup. BullMQ uses separate fail-fast producer and persistent worker connections rather than Gateway's generic Redis client.
- Order owns and declares `order.payment-succeeded.v1`; Kitchen owns and declares `kitchen.order-paid.v1`. Both queues are durable and retain events while their consumer is offline after declaration.
- Payment requires a route for `payment.succeeded.v1`, and Order requires a route for `order.paid.v1`. On a fresh broker, unroutable events remain pending in the owning outbox and retry after the consumer declares its queue, so application startup order does not lose these lifecycle events.
- The local stack shares one Redis instance for convenience. Production deployments should isolate durable BullMQ jobs from disposable throttling state when independent scaling or failure boundaries are required.
- RabbitMQ lifecycle logs use `🐇` for connection and publication activity, `🔁` for scheduled retries, and `☠️` for dead-lettered messages. Delivery records also expose `queue`, `routingKey`, `retryCount`, `maxRetries`, and `errorMessage` fields under `messaging.*` events.
- Stripe CLI webhook forwarding is not containerized; run `pnpm dev:stripe` on the host when local webhook delivery is required.
- Payment Service requires outbound HTTPS access to Stripe when PaymentIntent creation is invoked.
- Production ingress must expose the Gateway webhook route over HTTPS; Payment Service remains internal.
