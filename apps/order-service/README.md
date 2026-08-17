# Order Service

NestJS service for the Micro Food ordering domain. It uses the shared PostgreSQL database while owning the separate `orders` schema.

## Development

From the repository root:

```bash
pnpm dev:order
```

The service listens on port `3001` by default. Override it with `ORDER_PORT` in `apps/order-service/.env`, and configure `DATABASE_URL` with the same PostgreSQL database used by the other services.

The current scaffold exposes `GET /` as a readiness endpoint and owns the `orders.orders` and `orders.order_items` tables. Order items retain menu-item names and prices as checkout-time snapshots. gRPC contracts, authentication, and API Gateway routes will be introduced with the order workflow implementation.

Generate an Orders migration:

```bash
pnpm --filter @food/order-service db:generate <migration-name>
```

Apply Orders migrations:

```bash
pnpm --filter @food/order-service db:migrate
```
