---
title: Logging, Metrics, and Request Correlation
last_updated: 2026-08-25
doc_sync:
  triggers:
    - packages/observability/src/**
    - packages/observability/package.json
    - apps/*/src/app.factory.ts
    - apps/*/src/main.ts
    - apps/api-gateway/src/**
    - apps/order-service/src/order/*client.service.ts
    - packages/messaging/src/**
    - packages/redis/src/**
    - compose.yaml
    - infrastructure/monitoring/**
  instructions:
    - Recheck formats, levels, request-ID generation and propagation, error handling, and redaction rules.
    - Update last_updated when this document changes materially.
---

# Logging, metrics, and request correlation

`@food/observability` provides the shared application logger, synchronous request context, and Prometheus registry/server infrastructure. Domain lifecycle logs retain their readable `message` and also expose stable event names and safe fields. Host development uses readable NestJS output by default; production emits one JSON object per log entry to stdout or stderr.

## Metrics

API Gateway and Auth Service expose Prometheus metrics through dedicated HTTP listeners. For host development, Gateway defaults to `9091` and Auth defaults to `9092`, avoiding a port conflict when `pnpm dev` runs both. Compose explicitly uses container-local port `9091` for each application; those ports are not published, and Prometheus reaches `api-gateway:9091/metrics` and `auth-service:9091/metrics` through the internal network. In both applications, `METRICS_ENABLED` accepts `true` or `false`; `METRICS_PORT` accepts an integer from 1 through 65535. Invalid values fail startup.

The registry includes the standard `prom-client` Node.js and process metrics plus:

| Metric                                          | Type      | Labels                                 |
| ----------------------------------------------- | --------- | -------------------------------------- |
| `food_http_requests_total`                      | Counter   | `method`, `route`, `status_code`       |
| `food_http_request_duration_seconds`            | Histogram | `method`, `route`, `status_code`, `le` |
| `food_http_requests_in_flight`                  | Gauge     | None                                   |
| `food_http_requests_aborted_total`              | Counter   | `method`, `route`                      |
| `food_grpc_requests_total`                      | Counter   | `grpc_method`, `grpc_code`             |
| `food_grpc_request_duration_seconds`            | Histogram | `grpc_method`, `grpc_code`, `le`       |
| `food_grpc_requests_in_flight`                  | Gauge     | `grpc_method`                          |
| `food_auth_operations_total`                    | Counter   | `operation`, `outcome`                 |
| `food_auth_session_revocation_operations_total` | Counter   | `reason`                               |

Gateway routes are recorded as Nest/Express templates such as `/api/v1/orders/:id`; unmatched paths use the fixed `unmatched` value. Auth gRPC method/status, operation/outcome, and revocation-reason labels are fixed bounded values. Request IDs, raw paths, IP addresses, customer or user IDs, session IDs, emails, tokens, and PaymentIntent IDs are never metric labels.

Run `pnpm monitoring:up` to start the profiled Prometheus and Grafana services. Prometheus scrapes itself, Gateway, and Auth every five seconds and keeps seven days of local data. Grafana provisions the Prometheus data source and three dashboards in the **Micro Food** folder: **API Gateway HTTP**, **Auth Service**, and **Node.js Runtime**. The runtime dashboard covers both instrumented jobs and is a repository-pinned adaptation of Grafana Labs dashboard 14058 revision 1; it does not download mutable dashboard content during startup.

For applications running through `pnpm dev` or `pnpm dev:apps`, use `pnpm monitoring:dev:up`. This starts only Prometheus and Grafana in Docker and scrapes `host.docker.internal:9091` for Gateway and `host.docker.internal:9092` for Auth. The development Compose file adds the Linux `host-gateway` mapping; Docker Desktop supplies the same hostname on macOS and Windows. The full-container and host-development modes provision the same dashboards but use separate Compose projects and named volumes. They cannot run simultaneously because both publish the same Prometheus and Grafana host ports. `pnpm monitoring:dev:down` stops and removes only the development Prometheus/Grafana containers, preserving their volumes and all application/infrastructure containers.

## Configuration

| Variable     | Values                                                      | Default                                  |
| ------------ | ----------------------------------------------------------- | ---------------------------------------- |
| `LOG_FORMAT` | `pretty`, `json`                                            | `json` in production, otherwise `pretty` |
| `LOG_LEVEL`  | `verbose`, `debug`, `info`, `log`, `warn`, `error`, `fatal` | `log` in production, otherwise `debug`   |

Invalid values fail application startup. JSON entries include `service`, `environment`, `level`, `timestamp`, process ID, component context, and the active `requestId` when one exists. Structured messages, such as HTTP completion and service-start events, also expose their event fields at the top level.

## Domain lifecycle events

Important Order, Payment, RabbitMQ-delivery, and Kitchen transitions use namespaced `event` values. The main families are `order.*`, `payment.*`, `messaging.*`, and `kitchen.*`; examples include `order.created`, `payment.webhook.stored`, `messaging.delivery.retry_scheduled`, and `kitchen.ticket.ready`.

Fields use consistent names such as `orderId`, `eventId`, `eventType`, `paymentIntentId`, `ticketId`, `jobId`, `orderStatus`, `paymentStatus`, `ticketStatus`, `attempt`, `maxAttempts`, `delayMs`, and `errorMessage`. Not every event has every field. Search or filter on these parsed fields in Loki; keep high-cardinality identifiers as fields rather than stream labels. Bootstrap and connection messages remain simple strings because they do not need a domain-event schema.

## Request IDs

API Gateway accepts a valid UUID from `x-request-id` or generates a new UUID. It returns the normalized value in the response, includes it in request logs, and forwards it in gRPC metadata. Auth, Catalog, Order, Payment, and Kitchen restore that context for request-scoped logs; Order forwards it again during synchronous Catalog and Payment calls.

Request IDs cover synchronous work only. Asynchronous payment, RabbitMQ, outbox, and BullMQ logs continue to correlate work through their durable `orderId`, `eventId`, `paymentIntentId`, `ticketId`, and `jobId` values.

## Errors and sensitive data

Unexpected errors retain sanitized stack traces when they reach Nest or an explicit infrastructure error log. The shared logger redacts sensitive object fields, bearer values, refresh cookies, Stripe key patterns, credentials embedded in URLs, and configured database, Redis, RabbitMQ, JWT-private-key, and Stripe secrets.

Code must still avoid logging request bodies, response bodies, authorization metadata, cookies, credentials, Stripe webhook payloads or signature headers, and PaymentIntent client secrets. Redaction is a final safety boundary, not permission to log sensitive objects.
