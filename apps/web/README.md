# Libris Web (`apps/web`)

Next.js App Router frontend for Libris discovery, search, auth and book import.

## Stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS
- TanStack Query for server state
- Zustand for auth token + provisional genre preferences
- Same-origin `/api/*` rewrites to the API Gateway (`NEXT_PUBLIC_GATEWAY_ORIGIN`)

## Run

```powershell
# from repo root, with Gateway on :3000
pnpm --filter web dev
```

Open http://localhost:3000 for the Gateway; the web app defaults to http://localhost:3000 only if you point it there — by default Next uses **3000** too, so run web on another port:

```powershell
pnpm --filter web exec next dev --turbopack -p 3004
```

Or set `PORT=3004`.

## Genre preferences (provisional)

User Service profiles do **not** store reading interests yet. Selected genres are kept in `localStorage` under `libris.genrePreferences.v1` (genre IDs only; no secrets).

Discovery calls:

`GET /api/books/discovery?genres=fantasy,romance,...`

When no genres are selected, the default discovery sections are requested.

**Needed later for server-side persistence:** a User Service preferences field/API (schema change) or Recommendation Service ownership of interests.
