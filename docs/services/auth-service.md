---
title: Auth Service
service: '@food/auth-service'
status: implemented
last_updated: 2026-08-25
doc_sync:
  triggers:
    - apps/auth-service/src/**
    - apps/auth-service/drizzle/**
    - apps/auth-service/drizzle.config.ts
    - apps/auth-service/package.json
    - packages/contracts/proto/auth.proto
    - packages/contracts/src/access-token.ts
    - packages/contracts/src/roles.ts
  instructions:
    - Recheck RPCs, token claims, session rotation, validation, authorization, schema, migrations, and configuration.
    - Update last_updated when this document changes materially.
---

# Auth Service

Auth Service owns identities, credentials, JWT issuance, and refresh sessions. It is a NestJS gRPC service that owns the PostgreSQL `auth` schema and listens on `0.0.0.0:5051` by default.

## Responsibilities

- Register customer accounts and hash passwords with Argon2.
- Authenticate credentials without revealing whether an email exists.
- Sign ES256 access and refresh tokens.
- Create independent refresh sessions for separate logins or devices.
- Rotate refresh tokens atomically and detect reuse.
- Revoke the current session on logout.
- Update the authenticated user's email, name, and password.
- Revoke all refresh sessions after a password change.
- Verify access tokens again for protected gRPC methods.

The service does not manage HTTP cookies. API Gateway extracts and sets the refresh cookie while Auth Service handles the token and session semantics.

## gRPC API

The source contract is `packages/contracts/proto/auth.proto` in package `auth.v1`.

| RPC              | Authentication           | Purpose                                                     |
| ---------------- | ------------------------ | ----------------------------------------------------------- |
| `Check`          | None                     | Returns service health information                          |
| `Register`       | None                     | Creates a customer account                                  |
| `Login`          | None                     | Authenticates credentials and creates a session             |
| `Refresh`        | Refresh token in request | Rotates a session token pair                                |
| `Logout`         | Refresh token in request | Revokes the matching session when valid                     |
| `UpdateUser`     | Bearer metadata          | Updates email and/or name                                   |
| `UpdatePassword` | Bearer metadata          | Verifies the old password, changes it, and revokes sessions |

Protected methods expect `authorization: Bearer <token>` in gRPC metadata. The guard validates the token and places the authenticated user ID in internal metadata for the controller.

## Token model

Both token types are ES256 JWTs signed with the Auth Service private P-256 key.

Access-token claims include:

- `sub`: user UUID
- `sid`: refresh-session UUID
- `email`: current email when the token was issued
- `role`: `customer`, `admin`, or `kitchen`
- `type`: `access`
- `jti`, `iat`, and `exp`

Refresh-token claims include `sub`, `sid`, `type: refresh`, `jti`, `iat`, and `exp`. Refresh tokens are verified using the same configured issuer, audience, algorithm, and key pair.

Access tokens remain valid until expiration. Session revocation and password changes do not currently revoke already-issued access tokens.

## Refresh sessions and rotation

Each successful login creates a new row in `auth.sessions`. Only a SHA-256 hash of the refresh token is stored; the raw token remains with the client. The optional user agent is retained for session context.

During refresh, the service:

1. Verifies the refresh JWT and its payload type.
2. Loads the referenced session.
3. Rejects missing, revoked, mismatched, or expired sessions.
4. Compares the token hash using a timing-safe comparison.
5. Loads the user and issues a replacement token pair.
6. Atomically replaces the stored hash only if the previous hash still matches.

The session keeps its original absolute expiration. Rotation never extends it. A valid old token presented after rotation is treated as reuse and revokes that session. Concurrent refresh requests should therefore be serialized by clients.

Logout intentionally returns success for malformed, expired, or already-revoked refresh tokens.

## Users and roles

Registration always creates the `customer` role. The supported role enum is shared through `@food/contracts/roles`:

- `customer`
- `admin`
- `kitchen`

No public role-assignment RPC currently exists. Administrative role changes require a future controlled workflow or deliberate database operation.

Emails are normalized to lowercase before persistence. Password hashes and raw tokens never appear in public response objects.

## Database ownership

Auth Service owns the `auth` schema.

| Table           | Important fields                                                                      | Notes                                             |
| --------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `auth.users`    | `id`, `email`, `name`, `password_hash`, `role`, timestamps                            | Unique normalized email; customer role by default |
| `auth.sessions` | `id`, `user_id`, `refresh_token_hash`, `user_agent`, expiration/revocation timestamps | Cascades when a user is deleted                   |

Database constraints validate normalized emails, names, password hashes, refresh hashes, and session dates. Triggers maintain `updated_at`. Session lookup indexes exist for `user_id` and `expires_at`.

Apply migrations from the repository root:

```bash
pnpm --filter @food/auth-service db:migrate
```

Auth migration generation is custom and requires manually supplied SQL:

```bash
pnpm --filter @food/auth-service db:generate <migration-name>
```

## Error behavior

| Condition                    | gRPC status        |
| ---------------------------- | ------------------ |
| Invalid or empty update      | `INVALID_ARGUMENT` |
| Duplicate email              | `ALREADY_EXISTS`   |
| Invalid credentials or token | `UNAUTHENTICATED`  |
| Missing user                 | `NOT_FOUND`        |

Login deliberately returns the same authentication failure for an unknown email and an incorrect password.

## Configuration

Create `apps/auth-service/.env` locally.

| Variable                    | Required | Default           | Description                        |
| --------------------------- | -------- | ----------------- | ---------------------------------- |
| `AUTH_GRPC_URL`             | No       | `0.0.0.0:5051`    | gRPC listen address                |
| `METRICS_ENABLED`           | No       | `true`            | Enable the internal metrics server |
| `METRICS_PORT`              | No       | `9092`            | Prometheus listener port           |
| `DATABASE_URL`              | Yes      | —                 | PostgreSQL connection URL          |
| `JWT_ACCESS_PRIVATE`        | Yes      | —                 | Base64-encoded P-256 private key   |
| `JWT_ACCESS_PUBLIC`         | Yes      | —                 | Matching base64-encoded public key |
| `ACCESS_TOKEN_TTL_SECONDS`  | Yes      | —                 | Positive access-token lifetime     |
| `REFRESH_TOKEN_TTL_SECONDS` | Yes      | —                 | Positive absolute session lifetime |
| `JWT_ISSUER`                | No       | `micro-food-auth` | Token issuer                       |
| `JWT_AUDIENCE`              | No       | `micro-food-api`  | Token audience                     |

The service connects to PostgreSQL during startup and fails fast if the connection or required configuration is unavailable. Invalid metrics settings also fail startup. Shutdown hooks close the pool.

## Metrics

Auth exposes default Node.js/process metrics plus gRPC handler counts, duration, and in-flight requests. It also records bounded outcomes for access-token checks, registration, login, refresh, logout, profile updates, password changes, and session-revocation operations. Metric labels contain only normalized method names, gRPC status names, operation names, outcomes, and revocation reasons; identity, session, request, email, and token values are excluded.

For host development, Auth uses `localhost:9092/metrics` so it does not conflict with Gateway on `9091`; `pnpm monitoring:dev:up` configures Prometheus for those host ports. In Compose, Auth is overridden to container-local port `9091`, and Prometheus reaches `auth-service:9091/metrics`. Open the provisioned **Auth Service** dashboard in Grafana and use the shared **Node.js Runtime** dashboard with the `auth-service` job selected for process metrics.

## Development and testing

Auth uses the shared service logger and restores `x-request-id` from incoming gRPC metadata. Its logs never include credentials, bearer metadata, refresh tokens, or signing keys; see [Logging and request correlation](../observability.md).

```bash
pnpm dev:auth
pnpm --filter @food/auth-service build
pnpm --filter @food/auth-service db:studio
```

The package declares Jest unit and E2E commands, but no unit test matches the configured `src/**/*.spec.ts` pattern. The active repository E2E suite mocks the Auth gRPC boundary.

## Source map

```text
apps/auth-service/
├── src/auth/             # RPC controller, token logic, guards, and DTOs
├── src/db/               # Drizzle connection and auth schema definitions
├── src/repositories/     # User and session persistence
├── drizzle/              # SQL migrations and metadata
└── test/                 # Legacy Nest E2E scaffold
```

## Documentation maintenance

When a trigger path changes, verify RPC inputs and outputs, claims, rotation and revocation behavior, password rules, database constraints, error statuses, configuration, and current test coverage.
