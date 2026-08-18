---
title: Infrastructure
last_updated: 2026-08-18
doc_sync:
  triggers:
    - compose.yaml
    - .env.example
    - package.json
    - packages/redis/src/**
    - packages/messaging/src/**
    - apps/order-service/src/order/**
    - apps/api-gateway/src/throttling/**
    - apps/api-gateway/src/payment/**
    - apps/payment-service/src/**
    - apps/kitchen-service/src/**
    - apps/kitchen-service/package.json
  instructions:
    - Recheck images, ports, credentials, health checks, volumes, network, Redis usage, and RabbitMQ implementation status.
    - Update last_updated when this document changes materially.
---

# Infrastructure

The root Compose stack supplies PostgreSQL, Redis, and RabbitMQ on the shared `micro_food` network. It does not currently build or run application containers.

## Commands

```bash
pnpm infra:up
pnpm infra:rabbitmq:up
pnpm infra:logs
pnpm infra:down
```

`infra:down` retains named volumes. Run `docker compose down --volumes` only when intentionally deleting all local infrastructure data.

## Connections

| Service    | Host connection                                                | Container connection                                          |
| ---------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| PostgreSQL | `postgresql://micro_food:micro_food@localhost:5432/micro_food` | `postgresql://micro_food:micro_food@postgres:5432/micro_food` |
| Redis      | `redis://localhost:6379`                                       | `redis://redis:6379`                                          |
| RabbitMQ   | `amqp://micro_food:micro_food@localhost:5672`                  | `amqp://micro_food:micro_food@rabbitmq:5672`                  |

RabbitMQ management UI: [http://localhost:15672](http://localhost:15672), using the default local username and password `micro_food`.

All published ports bind to `127.0.0.1`. PostgreSQL, Redis, and RabbitMQ each use a persistent named volume and a health check. Redis enables append-only persistence and the `noeviction` memory policy because it stores BullMQ jobs as well as Gateway throttling keys.

## Compose overrides

The root `.env.example` lists optional image, credential, port, and network overrides. Copy it only when overrides are needed:

```bash
cp .env.example .env
```

Changing Compose credentials or ports does not update application `.env` files automatically.

## Current application usage

- Auth, Catalog, Order, and Kitchen connect directly to PostgreSQL.
- API Gateway connects to Redis for shared throttling state.
- Kitchen uses BullMQ on Redis for delayed preparation simulation jobs.
- `@food/redis` manages the Redis client lifecycle and graceful shutdown.
- Order and Payment use RabbitMQ through `@food/messaging` for `payment.succeeded.v1` delivery; Order and Kitchen use it for `order.paid.v1` delivery.
- Order retries failed payment-success messages three times, then routes them to `order.payment-succeeded.v1.dead`.
- `@food/messaging` supplies the generic connection, confirmed publisher, and retrying consumer. Payment owns publication while Order owns the queue, binding, and retry configuration.
- API Gateway receives Stripe webhook HTTPS requests and forwards them to Payment Service over gRPC for signature verification and event publication.
- Order calls Payment over gRPC, and Payment uses Stripe as an external HTTPS dependency for PaymentIntent creation.

Feature-specific Redis behavior belongs outside `@food/redis`. The package provides generic connection infrastructure, Gateway owns throttling, and Kitchen owns its BullMQ queues and worker configuration.

## Operational notes

- Database services verify connectivity during application startup and fail fast.
- Redis is required for Gateway startup; throttling has no in-memory fallback.
- RabbitMQ is required for Order, Payment, and Kitchen startup, but no public health endpoint reports it.
- Redis is required for Kitchen simulation startup. BullMQ uses separate fail-fast producer and persistent worker connections rather than Gateway's generic Redis client.
- On a new RabbitMQ broker, start Order Service before accepting payment webhooks so it can declare its durable payment-success queue. Once declared, the queue survives Order restarts and retains events while Order is offline.
- Start Kitchen at least once before relying on paid-order delivery so it can declare `kitchen.order-paid.v1`; the durable queue then retains events while Kitchen is offline.
- The local stack shares one Redis instance for convenience. Production deployments should isolate durable BullMQ jobs from disposable throttling state when independent scaling or failure boundaries are required.
- RabbitMQ lifecycle logs use `🐇` for connection and publication activity, `🔁` for scheduled retries, and `☠️` for dead-lettered messages.
- No production container or deployment definitions are currently present.
- Payment Service requires outbound HTTPS access to Stripe when PaymentIntent creation is invoked.
- Production ingress must expose the Gateway webhook route over HTTPS; Payment Service remains internal.
