# Recommendation Service

NestJS + Fastify service (port **3008**) that produces **rule-based** book
recommendations for Libris. It aggregates signals from User, Reading, Review,
and Book Catalog services, scores discovery candidates with a transparent
weighting model, and caches results in `recommendation_db`.

This is **not** machine learning: scores and explanations are grounded in
explicit signals (genres, authors, ratings, library status, popularity).

## Environment handoff

Copy `apps/recommendation-service/.env.example` to
`apps/recommendation-service/.env` (or set values in the repository root
`.env`). Never commit real secrets.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (default `3008`) |
| `RECOMMENDATION_DATABASE_URL` | PostgreSQL URL for `recommendation_db` |
| `JWT_ACCESS_PUBLIC_KEY` | ES256 public key (PEM) shared with Auth |
| `JWT_ISSUER` / `JWT_AUDIENCE` | Token validation (defaults `libris-auth` / `libris-api`) |
| `USER_SERVICE_URL` | Profile + `preferredGenres` via `GET /profiles/me` |
| `READING_SERVICE_URL` | Library entries via `GET /library` |
| `REVIEW_SERVICE_URL` | Ratings via `GET /reviews/me/ratings` and summaries |
| `BOOK_CATALOG_SERVICE_URL` | Stored books + `GET /books/discovery` |
| `*_TIMEOUT_MS` | Upstream HTTP timeouts (graceful degradation on failure) |
| `RECOMMENDATION_CACHE_TTL_MS` | Cache TTL (default 5 minutes) |
| `RECOMMENDATION_DEFAULT_LIMIT` / `RECOMMENDATION_MAX_LIMIT` | Pagination defaults |
| `RECOMMENDATION_CONSUMER_ENABLED` | Consume `BookCoverUpdated.v1` from RabbitMQ (default `false`) |
| `RABBITMQ_*` / `RECOMMENDATION_CONSUMER_*` | Broker URL, exchange, queue, DLQ, prefetch, retries (see `.env.example`) |

### Database creation (awaiting approval)

Do **not** run these until approved. Create the database once on the shared
Postgres container (adjust user/password/port to match your root `.env`):

```powershell
docker exec -it <postgres-container> psql -U libris -d postgres -c "CREATE DATABASE recommendation_db;"
```

Or from a host `psql` session:

```sql
CREATE DATABASE recommendation_db;
```

Then set (do not overwrite unrelated existing values):

```
RECOMMENDATION_DATABASE_URL=postgresql://libris:<password>@localhost:5435/recommendation_db?schema=public
```

Apply migrations only after approval:

```powershell
pnpm --filter recommendation-service prisma:migrate:deploy
```

Startup:

```powershell
pnpm --filter recommendation-service dev
```

### Data freshness

Recommendations are generated on request from upstream HTTP APIs and cached
for `RECOMMENDATION_CACHE_TTL_MS` (default 5 minutes). Cached list payloads
include `coverImageUrl` per item. `POST /recommendations/refresh` clears the
caller's cache only.

When `RECOMMENDATION_CONSUMER_ENABLED=true`, the service binds
`BookCoverUpdated.v1` from the shared `libris.events` topic exchange (emitted
by book-catalog-service after admin cover overrides) and clears **all**
recommendation cache rows so no client keeps a stale cover URL. Other domain
events are still not consumed; upstream pull APIs remain authoritative for
library and rating signals.

## Scoring model

Weights (positive components are summed, divided by the max achievable sum for
signals present on the user, then clamped to `[0, 1]`):

| Signal | Weight | Notes |
| --- | ---: | --- |
| Preferred genre match | `0.28` | Overlap with `preferredGenres` |
| Genre affinity | `0.22` | From highly rated / completed books |
| Author match | `0.18` | Authors from positive library associations |
| Language match | `0.05` | Majority language in library |
| Rating affinity | `0.12` | Categories shared with books rated ≥ 4 |
| Negative rating penalty | `-0.08` | Categories shared with books rated ≤ 2 |
| Reading list similarity | `0.10` | Want-to-read / currently reading overlap |
| Popularity | `0.15` | Snapshot score when `ratingCount ≥ 3`, else synthetic discovery order |

Missing metadata **skips** a component (never penalises). Tie-break: higher
score first, then ascending `bookId` / volume id.

### Exclusions

- **Personalized / discover / popular**: exclude books already in the user's library (by stored id, Google volume id, or exact title+author).
- **Similar**: exclude the seed book; library exclusion is optional via query.

### API

All routes require a bearer access token except `GET /health`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/recommendations/for-me` | Personalized list |
| `GET` | `/recommendations/discover` | Exploration / cold-start |
| `GET` | `/recommendations/popular` | Popularity-weighted discovery |
| `GET` | `/recommendations/similar/:bookId` | “You might also like” for a stored book |
| `POST` | `/recommendations/refresh` | Invalidate cache and rebuild personalized |
| `GET` | `/health` | Liveness (`recommendation-service`) |

Responses return **Google Books provider candidates** (`provider: google-books`,
`providerVolumeId`, `bookId: null`) suitable for import via Book Catalog, plus
explanations and machine `reasons` codes (no per-weight breakdown).

## Development

```bash
pnpm install
pnpm --filter recommendation-service dev
pnpm --filter recommendation-service test
pnpm --filter recommendation-service test:e2e
```