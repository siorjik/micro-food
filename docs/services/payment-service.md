---
title: Payment Service
service: '@food/payment-service'
status: foundation implemented
last_updated: 2026-08-18
doc_sync:
  triggers:
    - apps/api-gateway/src/app.factory.ts
    - apps/api-gateway/src/payment/**
    - apps/api-gateway/.env.example
    - apps/payment-service/src/**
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

Payment Service is the exclusive owner of the server-side Stripe integration. It consumes created orders through RabbitMQ, creates Stripe PaymentIntents, and verifies webhook deliveries forwarded by API Gateway.

## Current responsibilities

- Initialize the official Stripe Node SDK from a service-local secret key.
- Create PaymentIntents using integer minor units, a lowercase currency, automatic payment methods, order metadata, and a caller-supplied idempotency key.
- Return the provider ID, amount, currency, status, and client secret to a future trusted application layer.
- Consume `order.created.v1` using a stable `order:<id>:payment-intent:v1` Stripe idempotency key.
- Expose `payment.v1.PaymentService.Check` over internal gRPC.
- Verify raw Stripe webhook payloads through `payment.v1.PaymentService.HandleStripeWebhook`.

Payment Service currently owns no database schema. It accepts no public HTTP traffic and does not update orders, publish payment results, confirm payments, issue refunds, or store payment state.

## Stripe boundary

`StripePaymentService.createPaymentIntent` requires:

| Field            | Requirement                                                |
| ---------------- | ---------------------------------------------------------- |
| `amountCents`    | Positive safe integer, at most `99,999,999` minor units    |
| `currency`       | Lowercase three-letter ISO currency code                   |
| `orderId`        | Non-empty internal order reference stored as metadata      |
| `idempotencyKey` | Non-empty key of at most 255 characters supplied to Stripe |

The RabbitMQ consumer derives the amount from trusted Order data and applies Payment Service's `STRIPE_CURRENCY`. Currency is not part of the RabbitMQ event. Its stable idempotency key prevents message redelivery from creating duplicate PaymentIntents.

Stripe calls use automatic payment methods, two SDK-level network retries, and a ten-second request timeout. SDK initialization does not make a network request, so the gRPC check confirms process configuration rather than live Stripe reachability.

## Webhook flow

```text
Stripe
  -> POST /api/v1/payments/stripe/webhook
  -> API Gateway preserves raw bytes and Stripe-Signature
  -> PaymentService.HandleStripeWebhook over gRPC
  -> Stripe SDK signature verification
  -> HTTP 200 { "received": true }
```

Gateway performs basic presence checks but does not own or use the webhook signing secret. Payment Service calls Stripe's `constructEvent` with the exact payload bytes, signature header, and `STRIPE_WEBHOOK_SECRET`. Missing or invalid input becomes gRPC `INVALID_ARGUMENT`, which Gateway maps to HTTP `400`. A valid event is currently acknowledged without persistence or business processing.

The endpoint intentionally bypasses client-IP throttling because Stripe controls retries and multiple deliveries can share provider addresses. Signature verification is the authentication boundary. Once event handling has side effects, Payment Service must persist processed Stripe event IDs so redelivery is idempotent and must return success quickly before slow downstream work.

## Configuration

Create `apps/payment-service/.env`:

```dotenv
PAYMENT_GRPC_URL=0.0.0.0:5054
RABBITMQ_URL=amqp://micro_food:micro_food@localhost:5672
STRIPE_CURRENCY=usd
STRIPE_SECRET_KEY=<stripe-test-secret-key>
STRIPE_WEBHOOK_SECRET=<stripe-webhook-signing-secret>
```

Both Stripe secrets are required and must remain exclusive to Payment Service. Use test-mode values locally. Never commit them or log raw webhook payloads, signatures, or PaymentIntent client secrets.

## Run and verify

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

Payment Service currently has no local test command or test files. Repository policy does not permit creating `*.spec.ts` files by default; add them only when the user explicitly requests spec-based tests.

For manual local delivery with Stripe CLI, start Gateway and Payment Service, then use the CLI-provided signing secret in Payment Service and forward events:

```bash
stripe listen --forward-to localhost:8080/api/v1/payments/stripe/webhook
```

## RabbitMQ behavior

Payment consumes `order.created.v1` from `payment.order-created.v1`. Processing failures retry three times after five-second delays, then move to `payment.order-created.v1.dead`. Publishing payment results, payment persistence, webhook event processing, and order-status reconciliation remain deferred.

## Source map

```text
apps/payment-service/
├── src/
│   ├── app.factory.ts                 # Internal gRPC application factory
│   ├── app.module.ts                  # Root dependency composition
│   ├── main.ts                        # Process entry point
│   └── payment/
│       ├── payment.controller.ts      # Internal health and webhook RPCs
│       ├── payment.module.ts          # Payment composition boundary
│       ├── order-created.consumer.ts  # RabbitMQ order consumer
│       ├── stripe.provider.ts         # Stripe SDK configuration
│       ├── stripe-payment.service.ts  # PaymentIntent adapter
│       └── stripe-webhook.service.ts  # Signature verification
└── package.json
```
