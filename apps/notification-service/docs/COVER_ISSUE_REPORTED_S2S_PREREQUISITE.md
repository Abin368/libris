# CoverIssueReported admin fan-out — S2S prerequisite

## Status

Book Catalog publishes `CoverIssueReported.v1` via its transactional outbox.
Notification Service binds that routing key and fans out in-app notifications to
every administrator returned by `AdminDirectoryClient.listAdmins()`.

S2S authentication (`ServiceAuthClient` + Auth `/internal/oauth/token` and
`/internal/admins`) is required at runtime. Keep messaging feature flags disabled
in local/dev until intentionally enabled.

## Event contract (`CoverIssueReported.v1`)

- Routing key / `eventType`: `CoverIssueReported.v1`
- `eventVersion`: `1`
- `issueType` (aligned with Book Catalog `CoverIssueType`): `MISSING`,
  `INCORRECT`, `WRONG_EDITION`, `OTHER`
- Unknown or malformed `issueType` values are permanent failures (DLQ)

## What exists now

- Auth Service issues short-lived **service JWTs** (separate ES256 key from user
  access tokens) via `POST /internal/oauth/token` (client credentials).
- Auth Service exposes `GET /internal/admins` behind `ServiceTokenGuard`,
  requiring `token_use=service`, `aud=libris-internal`, and `admins:read`.
- Notification Service obtains tokens via `ServiceAuthClient`, lists admins via
  `AdminDirectoryClient`, and creates `COVER_ISSUE_REPORTED` rows with
  `resourceType=COVER_REPORT`, `resourceId=reportId`, and idempotent
  `deliveryKey={eventId}:{adminId}`.
- Admin Portal deep-links cover notifications to
  `/admin/catalog/covers?reportId=…`.
- Documentation: `apps/auth-service/docs/S2S_AUTHENTICATION.md`.

`GET /auth/admins` (ADMIN user JWT) remains unchanged for the Admin Portal via
the API Gateway. Internal routes are **not** exposed through the gateway.

## Runtime requirements

1. Provision Auth: `JWT_SERVICE_PRIVATE_KEY`, `S2S_NOTIFICATION_CLIENT_ID`,
   `S2S_NOTIFICATION_CLIENT_SECRET_HASH`.
2. Provision Notification: `AUTH_SERVICE_URL` (direct Auth URL, not gateway),
   `S2S_CLIENT_ID`, `S2S_CLIENT_SECRET`.
3. Confirm Notification can reach Auth on the private network.
4. Enable the notification consumer / catalog outbox publisher only when ready
   for live delivery.

## What remains forbidden

- Unauthenticated admin-list endpoints
- Trusting administrator IDs or roles from event payloads or client headers
- Reading `auth_db` directly from notification-service
- Sending S2S credentials or service tokens through the public API Gateway
