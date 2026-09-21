---
title: Getting Started
last_updated: 2026-09-21
doc_sync:
  triggers:
    - package.json
    - pnpm-lock.yaml
    - pnpm-workspace.yaml
    - compose.yaml
    - .env.example
    - apps/*/package.json
    - apps/*/drizzle/**
  instructions:
    - Recheck prerequisites, installation, environment setup, migrations, seed, startup, and verification commands.
    - Update last_updated when this document changes materially.
---

# Getting started

## Prerequisites

- Node.js 24 or newer
- pnpm 11.20.0 through Corepack
- Docker with Docker Compose
- Stripe CLI, authenticated with `stripe login`, for local webhook forwarding

## Install dependencies

```bash
corepack enable
pnpm install
```

Host dependencies are required for the pnpm wrappers and host-based development. Running `docker compose` directly does not require a host install.

## Run the complete stack in Compose

Create the ignored root Compose environment file:

```bash
cp .env.example .env
```

Create the six service-local `.env` files listed under [Configure applications](#configure-applications). Compose loads JWT and Stripe credentials from those files, then overrides host-oriented database, Redis, RabbitMQ, and gRPC addresses with service names on the Compose network.

Build the application images, apply all five database migration sets, and start the entire system:

```bash
pnpm compose:up
```

The command limits build parallelism to avoid excessive Docker Desktop memory use and waits for the Gateway health check. On the first run, seed the conflict-safe starter catalog:

```bash
pnpm compose:seed
```

Use `pnpm compose:logs` to follow logs and `pnpm compose:down` to stop and remove the project's containers without deleting named volumes. `pnpm infra:down` runs the same full-project command, including application containers when present. For payment testing, also configure [Stripe webhook forwarding](#forward-stripe-webhooks-to-compose).

Compose applications emit structured JSON logs. Host-run applications use readable logs by default. Set `LOG_FORMAT` or `LOG_LEVEL` in a service-local `.env` to override those defaults; see [Logging and request correlation](observability.md).

Start the optional Prometheus and Grafana profile after the application configuration is ready:

```bash
pnpm monitoring:up
```

This command starts the complete dependency path required by the Gateway, exposes Prometheus at [http://localhost:9090](http://localhost:9090), and exposes Grafana at [http://localhost:3000](http://localhost:3000). Sign in with the root `.env` Grafana credentials; the Prometheus data source plus Gateway, Auth, and shared Node.js runtime dashboards are provisioned automatically. Run `pnpm monitoring:down` to stop and remove only the Prometheus and Grafana containers while retaining their named-volume data and the application containers.

When applications run on the host, complete [host setup](#run-applications-on-the-host), including configuration and migrations, and use the development monitoring mode instead. Build host workspaces before their first start; Docker image builds do not supply host build output:

```bash
pnpm infra:up
pnpm build
pnpm monitoring:dev:up
pnpm dev:apps
```

Prometheus and Grafana remain containerized, but Prometheus scrapes the host-run Gateway on `9091` and Auth on `9092`. Use `pnpm dev` instead of `pnpm dev:apps` when Stripe forwarding is also required. Stop and remove only the development monitoring containers with `pnpm monitoring:dev:down`; named-volume data and infrastructure containers remain.

Start Drizzle Studio for every database-owning service:

```bash
pnpm compose:studio
```

The command starts PostgreSQL, applies migrations, and exposes five local Studio backends on ports `4983` through `4987`. Open them through the owner-specific links in [Database and migrations](database-and-migrations.md#drizzle-studio). Run `pnpm compose:studio:stop` to stop only these five Studio containers while retaining PostgreSQL and its data.

If a default published port is already occupied, change its root `.env` value. Internal container ports and application addresses do not change.

### Forward Stripe webhooks to Compose

With Stripe CLI installed and authenticated through `stripe login`, start a listener on the host and leave it running:

```bash
pnpm dev:stripe
```

Copy the listener's `whsec_...` signing secret into `apps/payment-service/.env` as `STRIPE_WEBHOOK_SECRET`. After changing this file, recreate Payment Service in another terminal so Compose reloads its environment:

```bash
docker compose up -d --no-deps --force-recreate payment-service
```

A container restart alone does not reload an updated environment file. Repeat the update and recreation if the listener's signing secret changes. The default forwarding target uses Gateway port `8080`; if you changed `GATEWAY_PORT`, run `stripe listen --forward-to localhost:<gateway-port>/api/v1/payments/stripe/webhook` instead. Keep the listener running while confirming payments so verified events reach the local application.

## Run applications on the host

### Start local infrastructure

```bash
pnpm infra:up
```

This starts PostgreSQL, Redis, and RabbitMQ and waits for their health checks. See [Infrastructure](infrastructure.md) for addresses and overrides.

### Configure applications

Create an ignored `.env` file in each application directory:

- `apps/api-gateway/.env`
- `apps/auth-service/.env`
- `apps/catalog-service/.env`
- `apps/order-service/.env`
- `apps/payment-service/.env`
- `apps/kitchen-service/.env`

Use the tables and examples in [Configuration](configuration.md). Gateway, Auth, Catalog, Order, and Kitchen must share matching JWT issuer, audience, and public key settings. Only Auth Service receives the private key; Payment receives no JWT keys.

### Apply migrations

```bash
pnpm --filter @food/auth-service db:migrate
pnpm --filter @food/catalog-service db:migrate
pnpm --filter @food/order-service db:migrate
pnpm --filter @food/payment-service db:migrate
pnpm --filter @food/kitchen-service db:migrate
```

Optionally seed starter catalog data:

```bash
pnpm --filter @food/catalog-service db:seed
```

### Start applications

Before the first host start, build the workspaces. The shared Contracts, Messaging, Observability, and Redis packages export compiled `dist` files; installing dependencies or building Docker images does not create that output on the host:

```bash
pnpm build
```

Rebuild the affected shared packages after changing them. Then start all runnable workspaces and local Stripe webhook forwarding in one terminal:

```bash
pnpm dev
```

This command requires Stripe CLI to be installed and authenticated. Before its first use, run `pnpm dev:stripe`, copy the printed `whsec_...` value into `apps/payment-service/.env` as `STRIPE_WEBHOOK_SECRET`, and stop that listener. Subsequent full-stack starts need only `pnpm dev`. Use `pnpm dev:apps` when Stripe forwarding is intentionally not needed.

Or start them separately:

```bash
pnpm dev:gateway
pnpm dev:auth
pnpm dev:catalog
pnpm dev:order
pnpm dev:payment
pnpm dev:kitchen
```

For focused payment webhook development, start Gateway, Payment Service, and the Stripe listener together:

```bash
pnpm dev:payments
```

Both combined commands require local infrastructure plus Stripe CLI installed and authenticated. If the displayed secret changes later, update the environment file and restart the command.

## Verify the stack

```bash
curl http://localhost:8080/api/v1/auth/check
```

Expected response:

```json
{
  "service": "auth-service",
  "status": "ok"
}
```

Swagger UI is available at [http://localhost:8080/docs](http://localhost:8080/docs).

## Common commands

| Command                    | Purpose                                                                     |
| -------------------------- | --------------------------------------------------------------------------- |
| `pnpm compose:up`          | Build, migrate, and start the complete Compose stack                        |
| `pnpm compose:build`       | Build all application and migration images                                  |
| `pnpm compose:seed`        | Seed the containerized catalog idempotently                                 |
| `pnpm compose:logs`        | Follow logs for the complete stack                                          |
| `pnpm compose:down`        | Stop the complete stack without deleting volumes                            |
| `pnpm compose:studio`      | Start and wait for all five containerized Drizzle Studio instances          |
| `pnpm compose:studio:stop` | Stop the five Drizzle Studio containers                                     |
| `pnpm monitoring:up`       | Start the Gateway dependency path, Prometheus, and Grafana                  |
| `pnpm monitoring:logs`     | Follow Prometheus, Grafana, and Gateway logs                                |
| `pnpm monitoring:down`     | Remove Prometheus and Grafana containers while retaining their volumes      |
| `pnpm monitoring:dev:up`   | Monitor host-run Gateway and Auth from containerized monitoring             |
| `pnpm monitoring:dev:down` | Remove development monitoring containers while retaining their volumes      |
| `pnpm dev`                 | Run all applications and local Stripe webhook forwarding                    |
| `pnpm dev:apps`            | Run all applications without Stripe webhook forwarding                      |
| `pnpm dev:payments`        | Run Gateway, Payment Service, and local Stripe webhook forwarding           |
| `pnpm dev:kitchen`         | Run Kitchen Service                                                         |
| `pnpm build`               | Build every workspace                                                       |
| `pnpm test`                | Run declared workspace unit tests; currently fails where no tests exist     |
| `pnpm test:component`      | Run Gateway component tests with in-memory external boundaries              |
| `pnpm docs:check`          | Validate documentation and enforce triggered reviews                        |
| `pnpm lint`                | Run workspace linters without changing files                                |
| `pnpm lint:fix`            | Apply automatic workspace lint fixes                                        |
| `pnpm format`              | Format the repository                                                       |
| `pnpm format:check`        | Check formatting without edits                                              |
| `pnpm contracts:generate`  | Regenerate protobuf TypeScript output                                       |
| `pnpm infra:down`          | Stop and remove the full Compose project's containers; retain named volumes |

For a production-style local process start:

```bash
pnpm build
pnpm start:prod
```
