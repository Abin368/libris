# Service-to-Service (S2S) Authentication

Auth Service issues short-lived **service JWTs** that are separate from end-user
access tokens. Notification Service uses them to call the internal administrator
directory. Cover-report notification delivery remains a separate integration step.

## User JWT versus service JWT

| | User access JWT | Service JWT |
|---|---|---|
| Signing key | `JWT_ACCESS_PRIVATE_KEY` | `JWT_SERVICE_PRIVATE_KEY` (distinct) |
| Algorithm | ES256 (P-256) | ES256 (P-256) |
| `sub` | User UUID | Service id (`notification-service`) |
| Audience | `libris-api` (`JWT_AUDIENCE`) | `libris-internal` (`JWT_SERVICE_AUDIENCE`) |
| Distinguisher | No `token_use` (legacy) | `token_use: "service"` |
| Authorization | `role` (`USER` / `ADMIN`) | `permissions` (e.g. `admins:read`) |
| Lifetime | ~15 minutes | ~300 seconds |

User verification **rejects** `token_use: "service"` but does **not** require
`token_use: "user"`, so existing issued user tokens keep working.

Service verification rejects user UUIDs as `sub`, missing/invalid claims, wrong
issuer/audience, expiry, and tokens that include a user `role`.

Auth Service **requires** the service private key to be cryptographically
distinct from the user access private key at startup. PEM whitespace differences
cannot bypass that check.

## Why separate signing keys

A compromised user access private key must not mint internal service tokens, and
a service key compromise must not mint end-user sessions. Auth Service never
falls back from the service key to the user key.

## Client-credentials flow

1. Notification Service `POST`s to Auth Service
   `/internal/oauth/token` with:
   ```json
   {
     "grant_type": "client_credentials",
     "client_id": "<S2S_CLIENT_ID>",
     "client_secret": "<S2S_CLIENT_SECRET>"
   }
   ```
2. Auth Service hashes the secret (SHA-256) and compares it with
   `S2S_NOTIFICATION_CLIENT_SECRET_HASH` using a constant-time compare.
3. On success, Auth Service issues a service JWT. Identity and permissions come
   **only** from trusted server configuration. Callers cannot request scopes or
   choose a service identity.
4. Notification Service caches the token in memory and refreshes ~45 seconds
   before expiry.
5. When Notification calls `GET /internal/admins`, **Auth Service verifies** the
   service JWT (signature, algorithm, issuer, audience, expiry, `token_use`,
   permissions). Notification does **not** verify the service JWT locally and
   does **not** need `JWT_SERVICE_PUBLIC_KEY`.

## Service-token claims

```json
{
  "sub": "notification-service",
  "client_id": "<configured client id>",
  "token_use": "service",
  "permissions": ["admins:read"],
  "jti": "<uuid>",
  "iss": "libris-auth",
  "aud": "libris-internal",
  "iat": 0,
  "exp": 0
}
```

## Internal endpoints

| Method | Path | Auth |
|---|---|---|
| `POST` | `/internal/oauth/token` | Client credentials (+ rate limit) |
| `GET` | `/internal/admins` | Service JWT with `admins:read` |

Handlers use `InternalClientCredentialsRoute` / `InternalServiceTokenRoute` so
internal routes cannot accidentally become publicly reachable via a bare
`@Public()` decorator. `InternalRouteGuard` rejects internal handlers that omit
an explicit auth mode.

`GET /internal/admins` returns `{ id, email }[]` for users with `role=ADMIN`,
with `Cache-Control: no-store`. It never returns passwords, hashes, OAuth rows,
or refresh sessions.

`GET /auth/admins` (ADMIN user JWT) is unchanged and remains the portal path via
the API Gateway (`/api/auth/admins`).

### Network requirement

`/internal/*` must be reachable **only** on the private service network in
production. Do **not** expose these routes through the API Gateway. The gateway
explicitly allow-lists `/api/auth/*` and does not proxy `/internal/*`.

### Token endpoint rate limiting

`POST /internal/oauth/token` is throttled per caller IP as defence in depth.

- The limiter uses the **framework request IP** (`request.ip` / socket address)
  via `readTrustedClientIp`. It does **not** parse raw `X-Forwarded-For`.
- Enable Fastify `trustProxy` only when Auth Service sits behind a **trusted**
  reverse proxy that overwrites/strips untrusted forwarded headers. Otherwise
  keep the default (no trust) so `request.ip` is the direct peer.
- Counters are **in-memory and single-process**. Introduce a distributed limiter
  when multiple Auth Service instances share a path to `/internal/oauth/token`,
  or when restarts must not reset budgets.

## Local credential provisioning (instructions only)

Do not commit real secrets. Generate locally and store in git-ignored `.env`
files:

```bash
# 1) Distinct service ES256 private key (Auth signs and verifies; keep private on Auth)
node -e "const { generateKeyPairSync } = require('crypto'); const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1', privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }); console.log('JWT_SERVICE_PRIVATE_KEY=' + JSON.stringify(privateKey.trim().replace(/\n/g, '\\\\n')));"

# 2) Client secret + Auth-side hash
node -e "const { createHash, randomBytes } = require('crypto'); const secret = randomBytes(32).toString('base64url'); console.log('S2S_CLIENT_SECRET=' + secret); console.log('S2S_NOTIFICATION_CLIENT_SECRET_HASH=' + createHash('sha256').update(secret).digest('hex'));"
```

Set matching `S2S_NOTIFICATION_CLIENT_ID` / `S2S_CLIENT_ID`, point
`AUTH_SERVICE_URL` at Auth Service directly (for example `http://127.0.0.1:3001`),
and never at `/api/...` on the gateway. Never reuse `JWT_ACCESS_PRIVATE_KEY` as
`JWT_SERVICE_PRIVATE_KEY`.

## Production secret storage (AWS Secrets Manager)

Store at least:

- Auth: `JWT_SERVICE_PRIVATE_KEY`, `S2S_NOTIFICATION_CLIENT_ID`,
  `S2S_NOTIFICATION_CLIENT_SECRET_HASH`
- Notification: `S2S_CLIENT_ID`, `S2S_CLIENT_SECRET`, `AUTH_SERVICE_URL`

Inject as environment variables at task/pod start. Prefer separate Secrets Manager
entries for Auth and Notification so notification tasks never receive the service
private key or the secret hash of another client.

## Credential rotation

1. Generate a new client secret; compute its SHA-256 hex digest.
2. Add the new hash to Auth (or dual-hash briefly if supporting overlap — v1 has a
   single hash, so schedule a short maintenance window).
3. Deploy Auth with the new hash.
4. Deploy Notification with the new plaintext secret.
5. Confirm `/internal/oauth/token` succeeds; revoke the old secret.
6. For signing-key rotation: generate a new distinct service private key, deploy
   Auth with the new key, then retire the old key. Notification needs no public
   key update because Auth verifies service JWTs.

## Adding another authorized service

1. Choose a stable service id (e.g. `recommendation-service`).
2. Add env vars for that client’s id + secret hash on Auth Service.
3. Register the client in `AuthSettings.s2sClients` with the least privilege
   permissions it needs.
4. Issue tokens only for those configured permissions.
5. Give the new service its own client secret (Auth keeps only the hash).
6. Keep internal endpoints off the public gateway.

## Related

- Notification prerequisite:
  `apps/notification-service/docs/COVER_ISSUE_REPORTED_S2S_PREREQUISITE.md`
