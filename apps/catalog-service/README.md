# Catalog Service

NestJS gRPC microservice for the Micro Food catalog domain.

The service owns categories and menu items. It uses the shared PostgreSQL database while owning the separate `catalog` schema.

## Development

From the repository root:

```bash
pnpm dev:catalog
```

The service listens for gRPC requests on `0.0.0.0:5052` by default. Configure `DATABASE_URL` with the same database used by the auth service and provide the matching JWT public key so the service can independently authorize requests.

The API Gateway exposes the service through authenticated HTTP routes:

```text
POST /api/v1/catalog/categories
POST /api/v1/catalog/menu-items
GET  /api/v1/catalog/menu
GET  /api/v1/catalog/menu-items/:id
GET  /api/v1/catalog/menu-items?ids=<uuid>&ids=<uuid>
```

Category and menu-item creation requires the `admin` or `kitchen` role. Read routes accept any authenticated user. The gateway forwards the bearer token as gRPC metadata, and the catalog service verifies it again.

Apply catalog migrations from the repository root:

```bash
pnpm --filter @food/catalog-service db:migrate
```

Seed the catalog with starter categories:

```bash
pnpm --filter @food/catalog-service db:seed
```

The seed uses fixed UUIDs and can be run repeatedly without creating duplicate rows.
