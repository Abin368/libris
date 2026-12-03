# Review Service

Owns ratings and written reviews for catalog books. Shared book metadata stays
in the Book Catalog Service; this service stores only rating/review fields and a
`bookId` reference (UUID, no cross-database foreign key). Author display names
are not resolved here — clients show a neutral label such as "Libris reader".

## Local setup

1. Ensure PostgreSQL is running (`infrastructure/docker`).
2. Create the logical database once:

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE review_db;"
```

3. Copy `.env.example` values into `apps/review-service/.env` and/or the root
   `.env`. Required keys: `REVIEW_DATABASE_URL`, `JWT_ACCESS_PUBLIC_KEY`,
   `BOOK_CATALOG_SERVICE_URL`.
4. Apply migrations and start:

```powershell
pnpm --filter review-service prisma:migrate:deploy
pnpm --filter review-service start:dev
```

Default port: `3006`. Health: `GET /health`.

## API (authenticated)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/reviews` | Create a rating/review for a catalog book |
| GET | `/reviews/me` | Current user's contribution (`bookId` optional) |
| GET | `/reviews/books/:bookId` | Average, counts, and paginated written reviews |
| GET | `/reviews/books/:bookId/summary` | Lightweight average and counts |
| PATCH | `/reviews/:id` | Update own rating and/or review text |
| DELETE | `/reviews/:id` | Delete own contribution |

Gateway exposes the same routes under `/api/reviews`.

## Semantics

- One contribution per user per book (`unique (user_id, book_id)`).
- Rating is required (1–5). Written `reviewText` is optional.
- Rating averages include rating-only contributions.
- Written review counts and list items include only non-empty review text.
