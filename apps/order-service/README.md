# Order Service

NestJS gRPC service for the Micro Food ordering domain. It uses the shared PostgreSQL database while owning the separate `orders` schema.

## Development

From the repository root:

```bash
pnpm dev:order
```

The service listens for gRPC requests on `0.0.0.0:5053` by default. Configure `DATABASE_URL` with the same PostgreSQL database used by the other services, provide the JWT public key, and set `CATALOG_GRPC_URL` to a reachable Catalog Service address.

The API Gateway exposes `POST /api/v1/orders` to authenticated users. Order Service verifies the bearer token, obtains current menu-item data from Catalog Service through authenticated gRPC, calculates totals, and creates the order and its items in one database transaction. Order items retain menu-item names and prices as checkout-time snapshots.

Generate an Orders migration:

```bash
pnpm --filter @food/order-service db:generate <migration-name>
```

Apply Orders migrations:

```bash
pnpm --filter @food/order-service db:migrate
```
