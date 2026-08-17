# Orders Service

NestJS service scaffold for the Micro Food ordering domain.

## Development

From the repository root:

```bash
pnpm dev:orders
```

The service listens on port `3001` by default. Override it with `ORDERS_PORT` in `apps/orders-service/.env`.

The current scaffold exposes `GET /` as a readiness endpoint. Order persistence, gRPC contracts, authentication, and API Gateway routes will be introduced with the order domain implementation.
