---
title: Catalog Service
service: '@food/catalog-service'
status: implemented
last_updated: 2026-08-25
doc_sync:
  triggers:
    - apps/catalog-service/src/**
    - apps/catalog-service/drizzle/**
    - apps/catalog-service/drizzle.config.ts
    - apps/catalog-service/package.json
    - packages/contracts/proto/catalog.proto
    - packages/contracts/src/access-token.ts
    - packages/contracts/src/roles.ts
  instructions:
    - Recheck RPCs, authorization, menu visibility, validation, seed data, schema, migrations, and configuration.
    - Update last_updated when this document changes materially.
---

# Catalog Service

Catalog Service owns categories and menu items. It is a NestJS gRPC service that owns the PostgreSQL `catalog` schema and listens on `0.0.0.0:5052` by default.

## Responsibilities

- Create categories and menu items for authorized staff.
- Return the available menu grouped by category.
- Return individual or batched menu items for authenticated consumers.
- Preserve monetary values as decimal strings at service boundaries.
- Verify access tokens and roles independently of API Gateway.

## gRPC API

The source contract is `packages/contracts/proto/catalog.proto` in package `catalog.v1`. Every RPC requires bearer metadata.

| RPC                 | Required role          | Purpose                                       |
| ------------------- | ---------------------- | --------------------------------------------- |
| `CreateCategory`    | `admin` or `kitchen`   | Creates a category                            |
| `CreateMenuItem`    | `admin` or `kitchen`   | Creates an item under an existing category    |
| `GetMenu`           | Any authenticated role | Returns categories with available menu items  |
| `GetMenuItemById`   | Any authenticated role | Returns one item, including unavailable items |
| `GetMenuItemsByIds` | Any authenticated role | Returns found items for the requested IDs     |

The batched lookup removes duplicate IDs while preserving first-request order. Unknown IDs are omitted rather than causing the RPC to fail. Order Service relies on this behavior and checks for missing results itself.

## Authentication and roles

The JWT guard requires `authorization: Bearer <token>` metadata and verifies ES256 signature, expiration, issuer, audience, and the shared access-token shape. It records the authenticated role in internal metadata.

The roles guard then enforces `admin` or `kitchen` for write methods. Read methods accept all defined roles. These checks duplicate the Gateway boundary deliberately so direct gRPC access cannot bypass authorization.

## Catalog behavior

`GetMenu` loads categories and available items, groups items by category, and includes categories even when they contain no available items. Unavailable items are hidden only from this assembled menu; direct and batched item lookups can still return them.

Creating a menu item first verifies that its category exists. A missing category returns `NOT_FOUND`.

Prices are represented as strings such as `12.50`, backed by PostgreSQL `numeric(10,2)`. Floating-point numbers should not be introduced into contract or calculation code.

## Database ownership

Catalog Service owns the `catalog` schema.

| Table                | Important fields                                                                | Notes                                |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------------ |
| `catalog.categories` | `id`, `name`, `description`, timestamps                                         | Name is trimmed and 2–100 characters |
| `catalog.menu_items` | `id`, `category_id`, `name`, `description`, `price`, `is_available`, timestamps | Category deletion is restricted      |

Menu-item price must be non-negative. Category lookup is indexed, and database triggers maintain `updated_at`.

```bash
pnpm --filter @food/catalog-service db:generate <migration-name>
pnpm --filter @food/catalog-service db:migrate
pnpm --filter @food/catalog-service db:studio
```

Catalog migration history is recorded in `catalog.__drizzle_migrations`.

## Seed data

The catalog seed inserts four fixed categories and six starter menu items. Fixed UUIDs and `ON CONFLICT DO NOTHING` make it repeatable without duplicates.

```bash
pnpm --filter @food/catalog-service db:seed
```

Seed execution requires `DATABASE_URL` and runs both category and item inserts in one transaction.

## Validation and errors

- Names contain 2–100 trimmed characters.
- Descriptions are optional and limited to 500 characters.
- Category and menu-item identifiers must be UUIDs.
- Prices must match the supported decimal format.
- Batched lookup accepts 1–100 UUIDs.

| Condition                          | gRPC status         |
| ---------------------------------- | ------------------- |
| Invalid request                    | `INVALID_ARGUMENT`  |
| Missing or invalid token           | `UNAUTHENTICATED`   |
| Insufficient role                  | `PERMISSION_DENIED` |
| Missing category or requested item | `NOT_FOUND`         |

## Configuration

| Variable            | Required | Default           | Description                     |
| ------------------- | -------- | ----------------- | ------------------------------- |
| `CATALOG_GRPC_URL`  | No       | `0.0.0.0:5052`    | gRPC listen address             |
| `DATABASE_URL`      | Yes      | —                 | PostgreSQL connection URL       |
| `JWT_ACCESS_PUBLIC` | Yes      | —                 | Base64-encoded P-256 public key |
| `JWT_ISSUER`        | No       | `micro-food-auth` | Expected token issuer           |
| `JWT_AUDIENCE`      | No       | `micro-food-api`  | Expected token audience         |

The service connects to PostgreSQL during startup and closes the pool through shutdown hooks.

## Development and testing

Catalog uses the shared service logger and restores `x-request-id` from incoming gRPC metadata. Database failures retain sanitized stacks without exposing connection credentials; see [Logging and request correlation](../observability.md).

```bash
pnpm dev:catalog
pnpm --filter @food/catalog-service build
```

The package declares Jest commands but currently has no matching unit tests. Catalog HTTP-to-gRPC behavior, authorization, validation, metadata forwarding, and Gateway error mapping are covered by the Gateway component test suite; Catalog Service itself is replaced by an in-memory boundary double.

## Source map

```text
apps/catalog-service/
├── src/catalog/          # RPCs, business behavior, guards, roles, and DTOs
├── src/db/               # Drizzle connection, schema, and seed
├── src/repositories/     # Category and menu-item persistence
└── drizzle/              # SQL migrations and metadata
```

## Documentation maintenance

When a trigger path changes, verify RPC behavior, availability filtering, authorization, validation, price representation, database constraints, seed contents, configuration, and test coverage.
