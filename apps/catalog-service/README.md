# Catalog Service

Initial NestJS scaffold for the Micro Food catalog domain.

The service currently contains its bootstrap endpoint and the initial Drizzle persistence infrastructure. It uses the shared PostgreSQL database while owning the separate `catalog` schema.

## Development

From the repository root:

```bash
pnpm dev:catalog
```

The service listens on `http://localhost:3000` by default. Set `CATALOG_PORT` to use another port and configure `DATABASE_URL` with the same database used by the auth service, for example `postgresql://localhost:5432/micro-food`.

Apply catalog migrations from the repository root:

```bash
pnpm --filter @food/catalog-service db:migrate
```

Seed the catalog with starter categories:

```bash
pnpm --filter @food/catalog-service db:seed
```

The seed uses fixed UUIDs and can be run repeatedly without creating duplicate rows.
