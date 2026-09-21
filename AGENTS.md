---
title: Micro Food Agent Instructions
last_updated: 2026-09-21
doc_sync:
  triggers:
    - AGENTS.md
    - docs/**/*.md
    - package.json
    - scripts/docs-check.mjs
    - pnpm-workspace.yaml
    - apps/*/package.json
    - packages/*/package.json
    - compose.yaml
    - infrastructure/**
    - .github/workflows/**
  instructions:
    - Recheck repository workflow, documentation synchronization, architecture boundaries, commands, and safety rules.
    - Update last_updated when this document changes materially.
---

# Micro Food agent instructions

These instructions apply to the entire repository. Read them before inspecting, planning, or changing the application.

## Start every task with context

1. Read the root `README.md` for the project entry point.
2. Read `docs/README.md` and the documents relevant to the requested area.
3. Read the affected source, configuration, contracts, migrations, and tests before making assumptions.
4. Check `git status --short` before editing. Existing changes belong to the user unless the task explicitly says otherwise.
5. Keep changes within the user's requested scope and preserve unrelated work.

The files under `docs/` are the canonical project documentation. Application-level READMEs are pointers and must not duplicate canonical service documentation.

## Documentation synchronization is part of implementation

Every Markdown document contains YAML front matter with `last_updated` and `doc_sync`. Treat this metadata as a maintenance contract, not decorative metadata.

Example:

```yaml
---
title: Example
last_updated: 2026-08-18
doc_sync:
  triggers:
    - apps/example/src/**
    - packages/contracts/proto/example.proto
  instructions:
    - Recheck routes, contracts, configuration, and tests.
    - Update last_updated when this document changes materially.
---
```

### Trigger workflow

For every task that changes repository files:

1. Build an exact list of files added, modified, deleted, or renamed by the task. Include untracked files; do not rely only on `git diff --name-only`.
2. Inspect the `doc_sync.triggers` patterns in every Markdown document.
3. Match changed paths from the repository root against those patterns. `**` matches recursively, `*` matches one path segment, and literal paths match exactly.
4. Review every matched document using its `doc_sync.instructions` checklist.
5. Update descriptions, commands, tables, examples, limitations, and links when behavior or structure changed.
6. Set `last_updated` to the current repository-local date whenever a document changes materially.
7. `pnpm docs:check` fails while a triggered document is unchanged. Locally it checks uncommitted paths; CI also checks the complete event commit range supplied through `DOCS_CHECK_BASE_SHA` and `DOCS_CHECK_HEAD_SHA`. Review the reported changed paths and instructions, then update affected documentation and its `last_updated` date.
8. If a document is changed directly, review its incoming and outgoing links and update its date.
9. Before finishing, repeat trigger matching against the final changed-file list because documentation edits can trigger the index or pointer documents.

Documentation updates are required in the same task as the implementation change. Do not defer a known documentation mismatch to later work.

### Trigger maintenance

When adding or reorganizing code:

- Add new implementation paths to the relevant document's triggers.
- Replace stale trigger paths after files or directories are renamed.
- Add a service document under `docs/services/` for every new runnable service.
- Add shared-topic documentation when a concern spans multiple services.
- Add new canonical documents to `docs/README.md` and the root README when appropriate.
- Keep app-level READMEs as short pointers to canonical service documents.
- Give every new Markdown file `title`, `last_updated`, `doc_sync.triggers`, and `doc_sync.instructions` front matter.
- Avoid overly broad triggers when a smaller set accurately captures the dependency.
- Do not add CI or automatic rewriting solely because trigger metadata exists unless the user explicitly requests automation.

### Documentation quality rules

- Describe implemented behavior as current fact and future behavior as planned or absent.
- Verify documentation against source code, protobuf files, migrations, package scripts, and tests.
- Keep shared setup information in topic documents rather than repeating it in every service guide.
- Keep service-specific ownership, APIs, validation, errors, and operational notes in the relevant service guide.
- Use repository-relative Markdown links and verify that they resolve.
- Never include real secrets, private keys, access tokens, refresh tokens, or user data.
- Keep examples runnable from the repository root unless explicitly labeled otherwise.
- After documentation changes, run Prettier on the touched Markdown files and check for broken relative links.
- Run `pnpm docs:check` after every file-changing task. Resolve every triggered review it reports before finishing.

### Documentation editor agent

- Use the `docs_editor` agent for documentation audits, requested documentation edits, and documentation synchronization after implementation changes. Its personal configuration lives at `~/.codex/agents/docs_editor.toml`; it is not bundled with this repository. If the agent is unavailable, the primary agent must perform the same workflow directly.
- Give the agent the task scope, the exact changed-file list or comparison range, relevant implementation context, and explicit ownership of the documents it may edit. State whether the task is review-only or authorizes edits.
- The agent must read this file and the documentation index, verify claims against source code, contracts, configuration, migrations, and tests, and follow the trigger workflow and quality rules above.
- For review-only requests, return findings with document and supporting source references without editing files. For authorized updates, edit the canonical documentation, synchronize metadata and links, and run the required documentation and formatting checks.
- Keep runtime code, contracts, migrations, dependencies, and CI outside the documentation agent's edit scope. Report implementation defects to the primary agent.
- The agent is not alone in the workspace: preserve user and other-agent changes, avoid concurrent edits to the same documents, and synchronize against the final implementation before completing the task.
- Return affected files, findings or corrections, checks actually run, and unresolved gaps. The primary agent must review the result and confirm the final changed-file list satisfies the completion checklist.

## Architecture boundaries

Micro Food is a pnpm monorepo using NestJS applications and shared packages.

- `apps/api-gateway` is the only public HTTP entry point for clients and provider callbacks.
- `apps/auth-service` owns users, credentials, JWT issuance, refresh sessions, and the PostgreSQL `auth` schema.
- `apps/catalog-service` owns categories, menu items, availability, and the PostgreSQL `catalog` schema.
- `apps/order-service` owns checkout calculations, order persistence, and the PostgreSQL `orders` schema.
- `apps/payment-service` owns Stripe integration, durable payment lifecycle state, and the PostgreSQL `payment` schema; it must not expose provider secrets or accept client-supplied authoritative totals.
- `apps/kitchen-service` owns kitchen tickets, preparation state, and the PostgreSQL `kitchen` schema.
- `packages/contracts` owns protobuf contracts, generated gRPC types, access-token validation, and shared roles.
- `packages/messaging` owns generic RabbitMQ connection, publishing, consumption/retry infrastructure, and shared event shapes.
- `packages/observability` owns generic logging, redaction, synchronous request-correlation, and Prometheus registry/listener infrastructure.
- `packages/redis` owns generic NestJS Redis connection infrastructure, not feature behavior.

Services may share one PostgreSQL database, but they must not query or import another service's schema. Cross-service data must travel through an explicit contract. Do not introduce cross-schema foreign keys.

Add runnable services under `apps/` and shared runtime libraries or contracts under `packages/`.

## Authentication and security invariants

- Auth Service is the only application that receives `JWT_ACCESS_PRIVATE`.
- Gateway, Auth, Catalog, Order, and Kitchen use the matching public key to verify access tokens.
- Protected service methods independently validate bearer metadata even when Gateway already validated the HTTP request.
- Preserve ES256, issuer, audience, expiration, and shared payload-shape validation unless the task explicitly changes the authentication design.
- Never return refresh tokens in public JSON or store raw refresh tokens in PostgreSQL.
- Preserve timing-safe refresh-token hash comparison, atomic rotation, reuse detection, and absolute session expiration.
- Password changes revoke refresh sessions; already-issued access tokens currently remain valid until expiration.
- Registration creates the `customer` role. Do not expose role assignment through public input without an explicit authorization design.
- Preserve generic invalid-credential responses so login does not disclose whether an email exists.
- Keep refresh cookies `HttpOnly`, `SameSite=Strict`, scoped to `/api/v1/auth`, and `Secure` in production.
- Do not log credentials, JWTs, cookies, authorization metadata, private keys, or database passwords.
- Preserve Gateway `x-request-id` generation and synchronous gRPC propagation; use durable domain identifiers for asynchronous correlation.
- Stripe secret keys and PaymentIntent client secrets must not be logged or shared outside the flows that require them.
- Gateway must preserve Stripe webhook bytes and forward them with the signature header; Payment Service alone owns `STRIPE_WEBHOOK_SECRET` and verifies the signature before acknowledgement.
- Do not log raw Stripe webhook payloads or signature headers. Webhook routes must not trust parsed JSON or client JWTs as provider authentication.

## gRPC contract rules

Source contracts live in `packages/contracts/proto`. Generated files in `packages/contracts/src/generated` must never be edited manually.

After changing any `.proto` file, run:

```bash
pnpm contracts:generate
pnpm contracts:build
```

Maintain protobuf compatibility:

- Never reuse or renumber an existing field number.
- Add fields with new numbers and use optional fields when absence matters.
- Coordinate RPC and message changes across every producer and consumer in the same task.
- Import only from declared `@food/contracts` exports, never from internal `src` paths.
- Preserve decimal strings for monetary values at service boundaries.

## Database and migration rules

- Use the owning service's Drizzle schema and repository layer.
- Do not edit a previously applied migration to represent a new schema change; create a new migration.
- Inspect generated SQL and Drizzle metadata before committing it.
- Auth migration generation uses `--custom`, so its generated SQL must be written manually.
- Preserve database constraints and transaction boundaries that enforce domain invariants.
- Keep order and order-item insertion in one transaction.
- Keep catalog seed operations idempotent and transactional.
- Do not erase local volumes or reset databases unless the user explicitly requests it and the exact target is verified.
- Never run `docker compose down --volumes` as a routine cleanup step.

Migration commands:

```bash
pnpm --filter @food/auth-service db:migrate
pnpm --filter @food/catalog-service db:migrate
pnpm --filter @food/order-service db:migrate
pnpm --filter @food/payment-service db:migrate
pnpm --filter @food/kitchen-service db:migrate
```

## Money and ordering invariants

- Clients cannot submit customer IDs, prices, totals, statuses, or snapshot values during order creation.
- Order Service derives the customer ID from the verified access token.
- Catalog Service is authoritative for current names, prices, and availability.
- Calculate money using integer cents, not JavaScript floating-point arithmetic.
- Persist checkout-time name and price snapshots on order items.
- Reject duplicate menu-item entries, missing items, unavailable items, invalid prices, and unsafe totals.
- Treat the Catalog lookup and Orders database transaction as separate consistency boundaries unless an explicit distributed workflow is introduced.

## Redis and messaging rules

- API Gateway currently uses Redis for shared throttling state.
- Keep feature-specific Redis algorithms outside the generic `@food/redis` connection package.
- Redis is required for Gateway startup; there is no in-memory throttling fallback.
- Order requests PaymentIntent creation synchronously over gRPC using the authoritative stored order total.
- Payment publishes verified `payment.succeeded.v1` events; Order consumes them idempotently and changes matching pending orders to paid.
- After accepting payment, Order publishes `order.paid.v1`; Kitchen consumes it idempotently and creates one queued ticket per order.
- Kitchen uses BullMQ delayed jobs to simulate `queued` to `preparing` to `ready` transitions. PostgreSQL remains authoritative for ticket state.
- Producers own event publication; consumers own their queue names, bindings, retry policy, and domain handling.
- Preserve the stable Stripe idempotency key, RabbitMQ publisher confirms, bounded consumer retries, and the order payment dead-letter queue.

## Logging rules

- Preserve readable lifecycle `message` text while exposing important Order, Payment, RabbitMQ-delivery, and Kitchen transitions as structured fields.
- Use stable namespaced `event` values and consistent domain identifiers or statuses; keep high-cardinality IDs as fields rather than Loki labels.
- Keep metric labels bounded. Never use request, user, session, token, email, or other unbounded identifiers as Prometheus labels.
- Keep bootstrap and connection messages simple unless they need fields for a concrete operational query.
- Never weaken the shared logger's redaction boundary or log secrets, authorization data, raw webhook data, or PaymentIntent client secrets.

## Testing and verification

Choose verification proportional to the change and report exactly what ran.

Common checks:

```bash
pnpm build
pnpm test
pnpm test:component
pnpm docs:check
pnpm format:check
```

Current caveats may change and must be rechecked rather than assumed:

- `pnpm test` currently fails where packages declare Jest commands but have no matching unit tests.
- Order Service currently has no package-level test command.
- `pnpm lint` is read-only and CI-safe; use `pnpm lint:fix` only when automatic source edits are intended.
- The repository-wide formatting check may expose pre-existing Drizzle metadata formatting issues. Format only task-related files unless broader formatting was requested.

Do not create new `*.spec.ts` files by default. Only create spec-based tests when the user explicitly requests them. When verification coverage is requested, prefer updating an existing appropriate test file before introducing a new test file.

`pnpm test:component` runs the API Gateway through its real HTTP pipeline with in-memory Redis and downstream gRPC boundaries. It must remain runnable without external services.

No real-infrastructure integration or system E2E command currently exists. Any future runner that writes to PostgreSQL or Redis or connects to RabbitMQ must preserve these safety checks:

- The PostgreSQL database name must contain `test` or `e2e`.
- Redis must use a dedicated non-zero database.
- RabbitMQ must use a dedicated vhost whose name contains `test` or `e2e`.
- Do not point E2E variables at development, staging, or production data.

CI jobs use separate clean checkouts. A test job must build every workspace package whose generated `dist` exports it imports; the Gateway component test job currently builds Contracts, Observability, and Redis before Jest.

When behavior changes, add or update tests at the lowest useful level. A successful build alone is not evidence that runtime behavior is correct.

## Configuration and secrets

- Application `.env` files are ignored and service-specific.
- The root `.env.example` configures Compose images, published ports, infrastructure credentials, and network naming. Application JWT and Stripe secrets remain service-specific.
- Do not commit application secrets or generated local credentials.
- Keep environment variable documentation synchronized with required values, defaults, consumers, and validation.
- Use `localhost` for host-run applications and Compose service names for container-to-container connections.
- Host-run Gateway and Auth metrics use ports `9091` and `9092`; containerized Auth is explicitly overridden back to internal port `9091`.
- `COOKIE_DOMAIN` must remain a hostname without protocol, port, or path.
- `pnpm dev` runs all applications plus Stripe CLI; `pnpm dev:payments` is the focused Gateway and Payment workflow. Both require running Redis, an authenticated Stripe CLI, and a matching local webhook signing secret. Use `pnpm dev:apps` when Stripe forwarding is intentionally not needed.

## Interaction and change discipline

- Lead task handoff with the outcome, affected files, and verification results.
- State assumptions when the repository cannot answer an important question.
- Do not silently expand a requested change into deployment, CI, destructive data operations, or external integrations.
- Preserve user changes and do not revert unrelated files.
- Prefer targeted edits over repository-wide rewrites.
- Use `rg` or `rg --files` for discovery.
- Use `apply_patch` for manual file edits; formatting tools may perform mechanical formatting.
- Avoid destructive Git and filesystem commands.
- If a check fails because of a pre-existing issue, distinguish it clearly from failures introduced by the task.

## Completion checklist

Before declaring a task complete:

1. Confirm the requested behavior or documentation is actually complete.
2. Review the final changed-file list and preserve unrelated changes.
3. Re-run `doc_sync` trigger matching and update every materially affected document.
4. Confirm all changed Markdown files have current `last_updated` dates and valid trigger paths.
5. Regenerate contracts or migrations when required by the change.
6. Run `pnpm docs:check`, plus relevant build, tests, and formatting checks.
7. Inspect `git diff --check` and the final diff for accidental changes or secrets.
8. Report changes, validation, known gaps, and any checks that were not run.
