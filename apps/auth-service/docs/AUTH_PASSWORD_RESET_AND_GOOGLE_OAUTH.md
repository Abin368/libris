# Password reset (email OTP) and Google OAuth

This document covers environment setup for the auth milestone that adds
forgot-password OTP delivery and Google Sign-In. Secrets belong in local
`.env` files or a secret manager — never commit real values.

## Database migration (approval required)

Additive migration prepared at:

`prisma/migrations/20261205120000_password_reset_and_oauth/`

Changes:

- `users.password_hash` becomes nullable (OAuth-only accounts)
- `users.email_verified_at` added
- `password_reset_challenges`, `oauth_accounts`, `oauth_states`, `oauth_link_challenges`

**Do not run** `prisma migrate deploy` / `migrate dev` against a shared or
production database until the project owner explicitly approves.

Local generate only (no apply):

```bash
pnpm --filter auth-service prisma:generate
pnpm --filter auth-service prisma:validate
```

## Password-reset OTP

### Endpoints (via API Gateway)

| Method | Gateway path | Auth-service path |
|--------|--------------|-------------------|
| POST | `/api/auth/password-reset/request` | `/auth/password-reset/request` |
| POST | `/api/auth/password-reset/resend` | `/auth/password-reset/resend` |
| POST | `/api/auth/password-reset/verify` | `/auth/password-reset/verify` |
| POST | `/api/auth/password-reset/complete` | `/auth/password-reset/complete` |

### Security behaviour

- Cryptographically secure six-digit OTP (`crypto.randomInt`)
- Only HMAC-SHA256(OTP, `OTP_HASH_PEPPER`) is stored
- 5-minute expiry, 60-second resend cooldown, 5 verify attempts
- Per-email and per-IP request caps in a sliding window
- Generic responses (no email enumeration)
- Successful reset revokes all refresh sessions; user must sign in again
- OTPs are never logged

### Email provider

| Variable | Purpose |
|----------|---------|
| `EMAIL_PROVIDER` | `console` (default) or `resend` |
| `EMAIL_FROM` | Sender, e.g. `Libris <noreply@your-domain.com>` |
| `RESEND_API_KEY` | Required when `EMAIL_PROVIDER=resend` |

Resend setup:

1. Create an account at [resend.com](https://resend.com).
2. Verify your sending domain (or use `onboarding@resend.dev` for sandbox).
3. Create an API key and set `RESEND_API_KEY`.
4. Set `EMAIL_PROVIDER=resend` and a verified `EMAIL_FROM`.

`console` logs only `to` + `subject` metadata — never the OTP body.

## Google OAuth 2.0

### Flow

1. Browser calls `GET /api/auth/oauth/google/start?returnTo=...` (same origin).
2. Auth-service stores CSRF `state` + PKCE verifier and returns `authorizationUrl`.
3. Browser navigates to Google; Google redirects to the configured callback.
4. Auth-service validates state/PKCE, exchanges the code, verifies the ID token
   (issuer, audience, expiry, verified email).
5. Issues the normal Libris ES256 access JWT + HttpOnly refresh cookie.
6. Redirects to the frontend `/oauth/callback`.

### Account linking policy

| Scenario | Behaviour |
|----------|-----------|
| New Google user | Create Libris user (`password_hash` null), link `oauth_accounts`, mark email verified |
| Existing Google-linked user | Sign in |
| Existing password user, same verified email | **No auto-link** — create `oauth_link_challenges`; user must prove password via `POST /api/auth/oauth/google/link` |
| Unverified Google email | Reject (`unverified_email`) |
| Provider subject already linked elsewhere | Conflict / no merge |

Identity key is `(provider, provider_subject)`, never email alone.

### Google Cloud Console

1. Create (or select) a Google Cloud project.
2. Configure the **OAuth consent screen** (External or Internal).
3. Create credentials → **OAuth client ID** → Application type **Web application**.
4. Authorized JavaScript origins (local):
   - `http://localhost:3004`
5. Authorized redirect URIs (local, browser-facing Next origin):
   - `http://localhost:3004/api/auth/oauth/google/callback`
6. For production, use your public HTTPS web origin for both origin and redirect.
7. While the app is in Testing, add test users on the consent screen.
8. Copy Client ID and Client Secret into auth-service env (never into the web app).

### Required auth-service variables

| Variable | Example |
|----------|---------|
| `GOOGLE_OAUTH_CLIENT_ID` | from Google Cloud |
| `GOOGLE_OAUTH_CLIENT_SECRET` | from Google Cloud |
| `GOOGLE_OAUTH_CALLBACK_URL` | `http://localhost:3004/api/auth/oauth/google/callback` |
| `OAUTH_FRONTEND_BASE_URL` | `http://localhost:3004` |
| `OAUTH_ALLOWED_RETURN_ORIGINS` | `http://localhost:3004` |
| `OTP_HASH_PEPPER` | 32+ random chars |
| `REFRESH_COOKIE_PATH` | `/api/auth` when browsers hit the gateway via Next |

Leaving Google client fields empty disables Google endpoints (503).

### OAuth start rate limiting

- API Gateway: `AUTH_RATE_LIMIT_OAUTH_START_LIMIT` / `_WINDOW_MS` (default 10 / 15 min).
- Auth Service (defence-in-depth): `OAUTH_START_MAX_REQUESTS_PER_IP` /
  `OAUTH_START_REQUEST_WINDOW_SECONDS` (default 10 / 900s).
- OAuth **callback** remains unlimited so Google redirects are not blocked.

### Error redirects

Early failures (`cancelled`, `invalid_state`, `invalid_callback`, provider errors
without a stored `returnTo`) redirect to `{OAUTH_FRONTEND_BASE_URL}/oauth/callback`
with only safe query flags (`oauth=error&error=...`). No secrets or codes.
