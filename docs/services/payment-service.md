---
title: Payment Service
service: '@food/payment-service'
status: foundation implemented
last_updated: 2026-08-18
doc_sync:
  triggers:
    - apps/payment-service/src/**
    - apps/payment-service/package.json
    - apps/payment-service/.env.example
    - packages/contracts/proto/payment.proto
    - packages/contracts/src/payment.ts
    - package.json
    - compose.yaml
  instructions:
    - Recheck Stripe operations, transport exposure, configuration, secrets, idempotency, tests, and deferred integrations.
    - Update last_updated when this document changes materially.
---

# Payment Service

Payment Service is the exclusive owner of the server-side Stripe integration. It is currently a foundation service: it can create Stripe PaymentIntents through an internal domain method and exposes an internal gRPC health check, but it is not connected to Order Service, API Gateway, RabbitMQ, or Stripe webhooks yet.

## Current responsibilities

- Initialize the official Stripe Node SDK from a service-local secret key.
- Create PaymentIntents using integer minor units, a lowercase currency, automatic payment methods, order metadata, and a caller-supplied idempotency key.
- Return the provider ID, amount, currency, status, and client secret to a future trusted application layer.
- Expose `payment.v1.PaymentService.Check` over internal gRPC.

Payment Service currently owns no database schema. It does not accept public HTTP traffic, update orders, publish or consume RabbitMQ messages, receive Stripe webhooks, confirm payments, issue refunds, or store payment state.

## Stripe boundary

`StripePaymentService.createPaymentIntent` requires:

| Field            | Requirement                                                |
| ---------------- | ---------------------------------------------------------- |
| `amountCents`    | Positive safe integer, at most `99,999,999` minor units    |
| `currency`       | Lowercase three-letter ISO currency code                   |
| `orderId`        | Non-empty internal order reference stored as metadata      |
| `idempotencyKey` | Non-empty key of at most 255 characters supplied to Stripe |

The future RabbitMQ consumer must derive amount and currency from trusted order data. It must not forward client-submitted totals. One stable idempotency key should represent one order payment attempt so message redelivery cannot create duplicate PaymentIntents.

Stripe calls use automatic payment methods, two SDK-level network retries, and a ten-second request timeout. SDK initialization does not make a network request, so the gRPC check confirms process configuration rather than live Stripe reachability.

## Configuration

Create `apps/payment-service/.env`:

```dotenv
PAYMENT_GRPC_URL=0.0.0.0:5054
STRIPE_SECRET_KEY=<stripe-test-secret-key>
```

`STRIPE_SECRET_KEY` is required and must remain exclusive to Payment Service. Use a test-mode key locally. Never commit the key or log it. PaymentIntent client secrets must also be handled as sensitive values.

## Run and verify

From the repository root:

```bash
pnpm dev:payment
pnpm --filter @food/payment-service build
```

The service listens on `0.0.0.0:5054` by default. Its current gRPC `Check` response is:

```json
{
  "service": "payment-service",
  "status": "ok"
}
```

Payment Service currently has no local test command or test files. Repository policy does not permit creating `*.spec.ts` files by default; add them only when the user explicitly requests spec-based tests.

## Deferred RabbitMQ workflow

The intended next phase is an explicit asynchronous workflow from Order Service to Payment Service. That phase must define message contracts, publisher confirmation, idempotent consumption, retry and dead-letter behavior, payment persistence, order status reconciliation, and verified Stripe webhook handling before messaging is documented as implemented.

## Source map

```text
apps/payment-service/
├── src/
│   ├── app.factory.ts                 # Internal gRPC application factory
│   ├── app.module.ts                  # Root dependency composition
│   ├── main.ts                        # Process entry point
│   └── payment/
│       ├── payment.controller.ts      # Internal health RPC
│       ├── payment.module.ts          # Payment composition boundary
│       ├── stripe.provider.ts         # Stripe SDK configuration
│       └── stripe-payment.service.ts  # PaymentIntent adapter
└── package.json
```
