# Reading Service

Owns each user's personal library and reading activity. Shared book metadata
stays in the Book Catalog Service; this service stores only reading-specific
fields and a `bookId` reference (UUID, no cross-database foreign key).

## Local setup

1. Ensure PostgreSQL is running (`infrastructure/docker`).
2. Create the logical database once:

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE reading_db;"
```

3. Copy `.env.example` values into `apps/reading-service/.env` and/or the root
   `.env`. Required keys: `READING_DATABASE_URL`, `JWT_ACCESS_PUBLIC_KEY`,
   `BOOK_CATALOG_SERVICE_URL`.
4. Apply migrations and start:

```powershell
pnpm --filter reading-service prisma:migrate:deploy
pnpm --filter reading-service start:dev
```

Default port: `3005`. Health: `GET /health`.

## API (authenticated)

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/library` | Add a catalog book to the personal library |
| GET | `/library` | List entries (`status`, `limit`, `offset`) |
| GET | `/library/counts` | Dashboard counts |
| GET | `/library/:id` | Get one owned entry |
| PATCH | `/library/:id/status` | Update reading status |
| PATCH | `/library/:id/progress` | Update current page |
| DELETE | `/library/:id` | Remove an entry |

Gateway exposes the same routes under `/api/library`.
