---
title: Documentation Index
last_updated: 2026-09-21
doc_sync:
  triggers:
    - docs/**/*.md
    - README.md
    - apps/*/README.md
    - scripts/docs-check.mjs
    - package.json
  instructions:
    - Keep navigation synchronized with the canonical documentation set.
    - Update last_updated when this index changes materially.
---

# Micro Food documentation

This directory is the canonical source of project documentation. The root README is intentionally limited to orientation and quick start instructions.

Repository-wide instructions for coding agents are defined in [AGENTS.md](../AGENTS.md).

## Start here

- [Getting started](getting-started.md) — prerequisites, Compose and host setup, migrations, seed, and startup.
- [Host application startup](getting-started.md#start-applications) — required workspace build and development commands.
- [Stripe webhook forwarding for Compose](getting-started.md#forward-stripe-webhooks-to-compose) — listener setup, signing secret, and Payment container recreation.
- [Architecture](architecture.md) — service boundaries and request flows.
- [Configuration](configuration.md) — application environment variables and JWT keys.

## Operations and development

- [Infrastructure](infrastructure.md) — PostgreSQL, Redis, RabbitMQ, and Docker Compose.
- [Database and migrations](database-and-migrations.md) — schema ownership and Drizzle workflows.
- [Testing](testing.md) — current test structure, clean-job dependency builds, E2E isolation, and known gaps.
- [gRPC contracts](contracts.md) — protobuf ownership, generation, exports, and compatibility.
- [Logging, metrics, and request correlation](observability.md) — structured logs, container/host monitoring modes, Gateway/Auth metrics, Grafana dashboards, request IDs, errors, and redaction.

## Services

- [API Gateway](services/api-gateway.md)
- [Auth Service](services/auth-service.md)
- [Catalog Service](services/catalog-service.md)
- [Order Service](services/order-service.md)
- [Payment Service](services/payment-service.md)
- [Kitchen Service](services/kitchen-service.md)

## Documentation convention

Every canonical document contains YAML front matter with:

- `last_updated`: the date its content was last materially reconciled.
- `doc_sync.triggers`: implementation paths that can make it stale.
- `doc_sync.instructions`: the minimum review required after a trigger changes.

The trigger metadata is a maintenance contract for contributors and future automation. It does not rewrite documentation by itself.

Validate metadata, dates, trigger paths, relative links, and the current Git change-to-document mapping with:

```bash
pnpm docs:check
```

The command always validates documentation structure and links. Locally it compares uncommitted Git paths and requires uncommitted Markdown changes to use today's repository-local `last_updated` date. In CI it additionally compares the event's base and head commits, so trigger enforcement still works after changes have been committed. Pull requests use the complete base-to-head diff, pushes use the pre-push-to-new-head range, and manual CI runs fall back to the latest commit. For each unchanged triggered document, it reports the matching paths, trigger patterns, and review instructions. It does not rewrite documentation or decide whether prose remains accurate.
