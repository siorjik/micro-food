---
title: Architecture
last_updated: 2026-09-21
doc_sync:
  triggers:
    - apps/**/src/**
    - packages/**/src/**
    - packages/contracts/proto/**
    - pnpm-workspace.yaml
    - compose.yaml
  instructions:
    - Recheck components, ownership boundaries, communication paths, security boundaries, and infrastructure usage.
    - Update last_updated when this document changes materially.
---

# Architecture

Micro Food is a NestJS backend organized as a pnpm monorepo. External clients use HTTP through API Gateway; internal synchronous communication uses gRPC and shared protobuf contracts.

## Components

| Workspace               | Type             | Responsibility                                                                 | Owned data                  |
| ----------------------- | ---------------- | ------------------------------------------------------------------------------ | --------------------------- |
| `@food/api-gateway`     | HTTP application | Public API, validation, cookies, JWT/role guards, throttling, gRPC translation | None                        |
| `@food/auth-service`    | gRPC service     | Users, credentials, JWTs, refresh sessions                                     | PostgreSQL `auth` schema    |
| `@food/catalog-service` | gRPC service     | Categories, menu items, availability                                           | PostgreSQL `catalog` schema |
| `@food/order-service`   | gRPC service     | Checkout, payment initiation, order persistence, paid-state transitions        | PostgreSQL `orders` schema  |
| `@food/payment-service` | gRPC service     | Stripe integration, durable payment state, webhook inbox, and event outbox     | PostgreSQL `payment` schema |
| `@food/kitchen-service` | gRPC service     | Kitchen tickets and preparation state                                          | PostgreSQL `kitchen` schema |
| `@food/contracts`       | Shared library   | Protobuf definitions, generated NestJS types, token/role types                 | None                        |
| `@food/messaging`       | Shared library   | Generic RabbitMQ connection, publishing, consumption/retry, and event shapes   | None                        |
| `@food/observability`   | Shared library   | Logging, redaction, request correlation, and Prometheus primitives             | None                        |
| `@food/redis`           | Shared library   | NestJS Redis connection infrastructure                                         | None                        |

## Communication map

```text
HTTP client
    |
    v
API Gateway -----> Auth Service
    |                  |
    |                  v
    |              auth schema
    |
    +-----------> Catalog Service <----------+
    |                  |                     |
    |                  v                     |
    |              catalog schema            |
    |                                        |
    +-----------> Order Service -------------+
                       |
                       v
                   orders schema

API Gateway -----> Redis (rate limits)

Prometheus -----> API Gateway internal metrics listener
     |
     +---------> Auth Service internal metrics listener
     |
     +---------> Grafana dashboards

API Gateway -----> Kitchen Service -----> kitchen schema
                       |
                       +-----> BullMQ / Redis (simulated preparation delays)

Order Service -----> Payment Service -----> payment schema -----> Stripe API

Stripe webhook -----> API Gateway -----> Payment Service -----> RabbitMQ -----> Order Service
                                                                                 |
                                                                                 +-----> orders outbox

orders outbox -----> RabbitMQ -----> Kitchen Service
```

All services currently share one PostgreSQL database server and database, but schema ownership is exclusive. Services must not query another service's schema directly. Order Service obtains catalog data through gRPC and stores checkout snapshots rather than joining Catalog tables.

Gateway assigns or validates `x-request-id`, returns it to the client, and propagates it through synchronous gRPC metadata. Each service restores the request context so its logs include the same identifier; Order forwards it to Catalog and Payment. Asynchronous workflows use their persisted domain and event identifiers rather than treating an HTTP request ID as durable tracing state. Order, Payment, shared RabbitMQ delivery, and Kitchen lifecycle logs expose namespaced event names plus identifiers and statuses as structured fields while preserving readable messages.

The optional Compose monitoring profile runs Prometheus and Grafana without changing a domain ownership boundary. Containerized monitoring scrapes the Gateway and Auth listeners over Compose networking; development monitoring runs only Prometheus/Grafana in containers and reaches the host-run applications through `host.docker.internal`. Gateway records bounded HTTP metrics; Auth records bounded gRPC and authentication-outcome metrics; both expose default Node.js process metrics. Grafana reads those time series through its provisioned Prometheus data source. Metrics are operational observations and do not become gRPC, RabbitMQ, or database contracts.

Payment Service owns the Stripe SDK, API secret key, webhook signing secret, and durable mapping between orders and Stripe PaymentIntents. API Gateway is the only public HTTP entry point, so it receives Stripe's raw webhook request and forwards the unchanged bytes plus `Stripe-Signature` header through gRPC. Payment Service verifies the signature and transactionally records managed lifecycle events before Gateway acknowledges the delivery.

Kitchen Service owns persisted kitchen tickets in its exclusive `kitchen` schema. It exposes an internal health check plus authenticated `GetAll` and `GetById` reads; Gateway maps those reads to role-protected HTTP routes for `admin` and `kitchen` users. It consumes `order.paid.v1`, creates one queued ticket per order, and uses delayed BullMQ jobs to simulate preparation. It does not query Order data directly.

For payment initiation, Gateway sends the authenticated order ID to Order Service. Order verifies ownership and pending status, reads its authoritative stored total, and calls Payment Service synchronously over gRPC. Payment creates one durable record per order before calling Stripe. The record owns a random operation-scoped idempotency key and the resulting provider ID, so repeated requests retrieve the stored PaymentIntent instead of depending indefinitely on Stripe's idempotency cache.

After the client confirms or attempts payment, Stripe sends webhooks through Gateway. Payment handles succeeded, failed, processing, and canceled PaymentIntent events. It requires the provider ID, order metadata, amount, and currency to match its stored record; deduplicates Stripe event IDs; applies ordering-safe transitions; and inserts a RabbitMQ outbox record in the same transaction. Order consumes `payment.succeeded.v1` and changes a matching `pending` order to `paid`; duplicate deliveries remain harmless.

## Security boundaries

API Gateway validates access tokens and roles for HTTP requests. Auth, Catalog, Order, and Kitchen services validate protected gRPC requests again. This defense-in-depth boundary matters because internal services may eventually be reached by callers other than the Gateway.

Auth Service alone receives the JWT private key. Other services receive only the matching public key. Bearer tokens are forwarded through gRPC metadata where downstream identity is required.

Refresh tokens are different: Gateway manages their `HttpOnly` cookie, while Auth Service verifies, rotates, hashes, and revokes them.

Stripe webhooks do not use customer JWT authentication. Gateway preserves the raw body but cannot trust it; Payment Service verifies the provider signature with its exclusive endpoint secret. Invalid signatures are rejected before event processing.

## Data consistency

- Service-local writes use PostgreSQL transactions where required.
- There are no foreign keys across service-owned schemas.
- Order creation reads Catalog synchronously, then writes Orders transactionally.
- Catalog changes between lookup and order persistence are not covered by a distributed transaction.
- Payment Service owns durable payment state, Stripe webhook-event deduplication, and its publication outbox; Stripe remains the provider authority and Order owns order state.
- Kitchen ticket records are local preparation projections; `order_id` is an external identity reference without a cross-schema foreign key.
- Payment's outbox publishes succeeded, failed, processing, and canceled lifecycle events. `payment.succeeded.v1` requires a bound route; RabbitMQ carries it to Order with three delayed retries and a dead-letter queue.
- Order records deterministic `order.paid.v1` in its outbox transactionally with the paid transition. After commit it wakes the publisher for immediate delivery; a 10-second recovery poll covers crashes and failed publication. The publisher claims batches across instances, requires a bound route, publishes with RabbitMQ confirmation, and records success or failure without holding a database transaction open. Kitchen owns its consumer queue and creates tickets idempotently through a unique `order_id`.
- BullMQ carries only Kitchen-local delayed simulation jobs. Conditional database updates keep PostgreSQL authoritative and make repeated jobs harmless.
- Payment owns the transactional outbox and event publisher. Order owns its success queue, binding, retry policy, parser selection, and domain handler; the shared package does not hardcode either service's topology.
- Order updates only a pending order whose stored total matches the verified Stripe payment amount. Repeated success deliveries leave an already-paid matching order unchanged.

## Synchronous failure behavior

Gateway maps known gRPC errors to HTTP responses. Order creation depends synchronously on Catalog. Payment initiation depends synchronously on Order, Payment, PostgreSQL, and Stripe; the persisted provider mapping makes retried requests return the same PaymentIntent. Stripe webhook acknowledgement waits for signature verification and the Payment database transaction, not RabbitMQ. The outbox retries broker publication independently. Order consumer failures retry three times after five-second delays, then move to `order.payment-succeeded.v1.dead`. Order acknowledges payment success after its paid-state/outbox transaction commits; its publisher retries broker delivery independently. Kitchen ticket-ingestion failures similarly retry and then move to `kitchen.order-paid.v1.dead`. BullMQ retries simulation jobs three times with exponential backoff.

## Extension rules

- Add independently runnable services under `apps/`.
- Add shared runtime libraries and contracts under `packages/`.
- Define cross-service APIs in protobuf rather than importing another service's implementation.
- Keep database access within the owning service and schema.
- Treat monetary values as decimal strings at boundaries and integer cents during calculations.
- Update the affected service and shared documentation when a `doc_sync` trigger matches.
