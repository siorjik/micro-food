---
title: Payment Service
service: '@food/payment-service'
status: implemented
last_updated: 2026-08-25
doc_sync:
  triggers:
    - apps/api-gateway/src/app.factory.ts
    - apps/api-gateway/src/payment/**
    - apps/api-gateway/.env.example
    - apps/payment-service/src/**
    - apps/payment-service/drizzle/**
    - apps/payment-service/drizzle.config.ts
    - apps/payment-service/package.json
    - apps/payment-service/.env.example
    - packages/contracts/proto/payment.proto
    - packages/contracts/src/payment.ts
    - packages/messaging/src/**
    - package.json
    - compose.yaml
  instructions:
    - Recheck Stripe operations, transport exposure, configuration, secrets, idempotency, tests, and deferred integrations.
    - Update last_updated when this document changes materially.
---

# Payment Service

Payment Service is the exclusive owner of the server-side Stripe integration. It creates PaymentIntents requested by Order Service and verifies webhook deliveries forwarded by API Gateway.

## Current responsibilities

- Initialize the official Stripe Node SDK from a service-local secret key.
- Create PaymentIntents using the authoritative decimal amount from Order, Payment-owned currency, automatic payment methods, and order metadata.
- Return the provider ID, status, and client secret synchronously to Order Service.
- Persist one payment per order, including amount, currency, provider ID, status, safe failure code, and an operation-scoped idempotency key.
- Expose `payment.v1.PaymentService.Check` over internal gRPC.
- Expose `payment.v1.PaymentService.CreatePaymentIntent` to Order Service.
- Expose `payment.v1.PaymentService.GetPayment` for authenticated Order-owned status reads.
- Verify raw Stripe webhook payloads through `payment.v1.PaymentService.HandleStripeWebhook`.
- Handle succeeded, failed, processing, and canceled PaymentIntent webhooks.
- Deduplicate provider events and insert lifecycle messages into a transactional outbox.
- Publish outbox events through RabbitMQ with independent retry.
- Remove expired webhook history and already-published outbox messages in bounded batches.

Payment Service owns the PostgreSQL `payment` schema. It accepts no public HTTP traffic and does not update orders directly, confirm card details, or issue refunds.

## Stripe boundary

`StripePaymentService.createPaymentIntent` requires:

| Field         | Requirement                                             |
| ------------- | ------------------------------------------------------- |
| `amountCents` | Positive safe integer, at most `99,999,999` minor units |
| `orderId`     | Non-empty internal order reference stored as metadata   |

Order Service derives the amount from its stored order and sends a two-decimal string over internal gRPC. Payment converts it to integer cents and applies `STRIPE_CURRENCY`. Before calling Stripe it inserts or retrieves a unique payment row for the order. The row owns a random idempotency key and the Stripe PaymentIntent ID; repeated requests retrieve that stored intent and reject an amount or currency mismatch. If Stripe creation never produced a stored provider ID, automatic recovery stops before the provider's 24-hour idempotency window expires and requires reconciliation rather than risking a second intent.

Stripe calls use automatic payment methods, two SDK-level network retries, and a ten-second request timeout. SDK initialization does not make a network request, so the gRPC check confirms process configuration rather than live Stripe reachability.

## Webhook flow

```text
Stripe
  -> POST /api/v1/payments/stripe/webhook
  -> API Gateway preserves raw bytes and Stripe-Signature
  -> PaymentService.HandleStripeWebhook over gRPC
  -> Stripe SDK signature verification
  -> payment transaction: inbox + state transition + outbox
  -> HTTP 200 { "received": true }
  -> background confirmed RabbitMQ publication
```

Gateway performs basic presence checks but does not own or use the webhook signing secret. Payment Service calls Stripe's `constructEvent` with the exact payload bytes, signature header, and `STRIPE_WEBHOOK_SECRET`. Missing or invalid input becomes gRPC `INVALID_ARGUMENT`, which Gateway maps to HTTP `400`.

Managed `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.processing`, and `payment_intent.canceled` events must match the stored provider ID, order metadata, amount, and currency. If a process failure happened after Stripe creation but before the provider ID was attached, a webhook may recover only the matching reserved `creating` payment. Payment stores each Stripe event ID once, prevents an older non-success event from regressing a succeeded or canceled payment, updates the payment status, and inserts an outbox message in one transaction. Unknown or mismatched managed payments are quarantined as webhook outcomes and logged without publishing a domain event.

The endpoint intentionally bypasses client-IP throttling because Stripe controls retries and multiple deliveries can share provider addresses. Signature verification is the authentication boundary. A database failure returns `UNAVAILABLE` so Stripe retries. After a managed event transaction commits, Payment wakes its outbox publisher for immediate delivery; wake-ups do not overlap an active flush. RabbitMQ outages do not fail an already-persisted webhook: a 10-second recovery poll retries until confirmed. Stripe event IDs and outbox message IDs are unique, while downstream consumers remain idempotent for at-least-once delivery.

`payment_intent.payment_failed` maps to the retryable `requires_payment_method` state and retains a safe Stripe failure or decline code. It does not cancel the order. A canceled PaymentIntent is terminal and the current API rejects another creation attempt; creating a versioned replacement intent remains a future extension.

## Database ownership

| Table                           | Purpose                                                         |
| ------------------------------- | --------------------------------------------------------------- |
| `payment.payments`              | One order-to-PaymentIntent mapping and current lifecycle state  |
| `payment.stripe_webhook_events` | Provider-event inbox, deduplication key, and processing outcome |
| `payment.outbox`                | Durable RabbitMQ messages and publication attempts              |

Application services use the repository as one lifecycle boundary through intention-revealing operations such as `reservePayment`, `getPayment`, `saveProviderIntent`, and `applyWebhook`. Webhook processing performs inbox deduplication, payment state changes, and outbox insertion through that single `applyWebhook` operation. The background publisher uses one `publishPendingEvents` operation; it does not coordinate database reads, success markers, and failure attempts itself.

Webhook history and published outbox messages are retained for 30 days by default. Cleanup runs every 24 hours and deletes at most 1,000 records from each history table per batch; when a batch is full, another batch is scheduled instead of waiting until the next daily run. It never deletes `payment.payments` rows or unpublished outbox messages. Retention keeps recent Stripe delivery evidence available while preventing operational history from growing without a bound.

## Configuration

Create `apps/payment-service/.env`:

```dotenv
PAYMENT_GRPC_URL=0.0.0.0:5054
DATABASE_URL=postgresql://micro_food:micro_food@localhost:5432/micro_food
RABBITMQ_URL=amqp://micro_food:micro_food@localhost:5672
STRIPE_CURRENCY=usd
STRIPE_SECRET_KEY=<stripe-test-secret-key>
STRIPE_WEBHOOK_SECRET=<stripe-webhook-signing-secret>
PAYMENT_EVENT_RETENTION_DAYS=30
PAYMENT_CLEANUP_INTERVAL_HOURS=24
```

Both Stripe secrets are required and must remain exclusive to Payment Service. Use test-mode values locally. Never commit them or log raw webhook payloads, signatures, or PaymentIntent client secrets. Retention and cleanup interval values must be positive integers.

## Run and verify

Payment lifecycle logs identify PaymentIntent creation (`💳`), verified webhook event type and ID (`📩`), RabbitMQ publication (`🐇`), and safe failure summaries (`⚠️`/`❌`). They expose `payment.*` event names with fields such as `orderId`, `eventId`, `eventType`, `paymentIntentId`, status/outcome, and `errorMessage`; the readable messages remain unchanged. Synchronous gRPC logs preserve `x-request-id`; later Stripe and RabbitMQ work uses durable Stripe event, PaymentIntent, and order IDs. Logs may include those identifiers plus the authoritative amount, but never include card data, `clientSecret`, Stripe keys, webhook bodies, or signature headers. Unexpected failures retain sanitized stacks. See [Logging and request correlation](../observability.md).

From the repository root:

```bash
pnpm dev
pnpm dev:payment
pnpm dev:payments
pnpm --filter @food/payment-service build
```

`dev` runs all applications and Stripe CLI in one terminal; `dev:payments` runs only Gateway, Payment Service, and Stripe CLI. Redis must already be running, and Stripe CLI must be installed and authenticated with `stripe login`. Before the first combined start, run `pnpm dev:stripe` alone to obtain the signing secret, put it in Payment Service's environment, and stop that listener. Each combined command stops the other processes if any one exits. Use `pnpm dev:apps` when Stripe forwarding is intentionally not needed.

The service listens on `0.0.0.0:5054` by default. Its current gRPC `Check` response is:

```json
{
  "service": "payment-service",
  "status": "ok"
}
```

Payment Service currently has no Prometheus listener; both monitoring modes scrape only Gateway and Auth application metrics. Payment also has no local test command or test files. Repository policy does not permit creating `*.spec.ts` files by default; add them only when the user explicitly requests spec-based tests.

The Gateway component test suite replaces the Payment gRPC boundary and requires no infrastructure. It covers raw webhook bytes and signatures, missing-input rejection, throttling bypass, and every implemented Payment gRPC failure mapping. It does not execute Stripe verification or Payment Service persistence and outbox behavior.

For manual local delivery with Stripe CLI, start Gateway and Payment Service, then use the CLI-provided signing secret in Payment Service and forward events:

```bash
stripe listen --forward-to localhost:8080/api/v1/payments/stripe/webhook
```

## RabbitMQ behavior

Payment's outbox publisher emits `payment.succeeded.v1`, `payment.failed.v1`, `payment.processing.v1`, and `payment.canceled.v1` to the durable `micro_food.events` topic exchange. It knows routing keys but does not declare consumer queues. `payment.succeeded.v1` requires a bound route, so it remains pending when Order has not yet declared `order.payment-succeeded.v1`. Order's consumer failures retry three times after five-second delays, then move to `order.payment-succeeded.v1.dead`. Failed, processing, and canceled events do not require a current route because their consumers are future work.

## Source map

```text
apps/payment-service/
├── src/
│   ├── app.factory.ts                 # Internal gRPC application factory
│   ├── app.module.ts                  # Root dependency composition
│   ├── main.ts                        # Process entry point
│   ├── db/                            # Drizzle connection and payment schema
│   ├── repositories/
│   │   └── payment.repository.ts      # Durable creation, webhook inbox, and outbox
│   └── payment/
│       ├── payment.controller.ts      # Internal health, creation, and webhook RPCs
│       ├── payment-outbox.publisher.ts # Retrying confirmed RabbitMQ publisher
│       ├── payment.module.ts          # Payment composition boundary
│       ├── stripe.provider.ts         # Stripe SDK configuration
│       ├── stripe-payment.service.ts  # PaymentIntent adapter
│       └── stripe-webhook.service.ts  # Signature verification and lifecycle persistence
├── drizzle/                           # Payment-owned SQL migrations and metadata
└── package.json
```
