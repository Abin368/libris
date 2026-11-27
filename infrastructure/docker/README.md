# Local PostgreSQL (Docker)

Runs PostgreSQL 17 for local development with the initial database `auth_db`.

## Setup

Copy the variables from the root `.env.example` into the root `.env` and set a real
`POSTGRES_PASSWORD`. The `.env` file is git-ignored; never commit it.

| Variable            | Purpose                                      |
| ------------------- | -------------------------------------------- |
| `POSTGRES_USER`     | Database superuser name                      |
| `POSTGRES_PASSWORD` | Database superuser password (required)       |
| `POSTGRES_DB`       | Initial database (default `auth_db`)         |
| `POSTGRES_PORT`     | Host port on `127.0.0.1` (`5435` in `.env.example`; compose falls back to `5432`) |

The port is bound to `127.0.0.1` only, so the database is not reachable from the network.

## Commands

Run from the repository root. `--env-file` is needed so Compose reads the root `.env`.

```powershell
# Start (detached)
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml up -d

# Status / health
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml ps

# Logs
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml logs -f postgres

# Open psql inside the container
docker exec -it libris-postgres psql -U libris -d auth_db

# List databases
docker exec libris-postgres psql -U libris -d auth_db -c "\l"

# Stop (keeps data)
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml stop

# Stop and remove the container (keeps data)
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml down
```

## Persistence

Data lives in the named volume `libris_postgres_data`, so it survives `stop`, `down`
and container re-creation.

```powershell
docker volume inspect libris_postgres_data
```

**Do not** run `docker compose down -v` or `docker volume rm libris_postgres_data` unless
you intend to permanently delete all local database data.

`POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` are only applied when the volume is
first initialised. Changing them later in `.env` does not alter an existing database.
