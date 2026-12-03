# Local infrastructure (Docker)

Runs the backing services for local development:

| Service    | Container         | Image                          | Purpose                                   |
| ---------- | ----------------- | ------------------------------ | ----------------------------------------- |
| `postgres` | `libris-postgres` | `postgres:17.6-alpine`         | Databases (`auth_db`, `user_db`, `book_db`, `reading_db`, `review_db`, `social_db`, `recommendation_db`, `notification_db`) |
| `rabbitmq` | `libris-rabbitmq` | `rabbitmq:4-management-alpine` | Message broker for service-to-service events |

All published ports are bound to `127.0.0.1` only, so nothing here is reachable from the network.

## Setup

Copy the variables from the root `.env.example` into the root `.env` and set real
passwords. The `.env` file is git-ignored; never commit it.

### PostgreSQL

| Variable            | Purpose                                      |
| ------------------- | -------------------------------------------- |
| `POSTGRES_USER`     | Database superuser name                      |
| `POSTGRES_PASSWORD` | Database superuser password (required)       |
| `POSTGRES_DB`       | Initial database (default `auth_db`)         |
| `POSTGRES_PORT`     | Host port on `127.0.0.1` (`5435` in `.env.example`; compose falls back to `5432`) |

#### Book Catalog database (`book_db`)

The Book Catalog Service uses its own logical PostgreSQL database named `book_db`.
It shares the existing local PostgreSQL container (`libris-postgres`) with the
other services; do **not** change `POSTGRES_DB` in Docker Compose (that remains
`auth_db` for the container's initial database).

Create `book_db` once before applying migrations:

```sql
CREATE DATABASE book_db;
```

For example, from a host with the container running:

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE book_db;"
```

Use the same `POSTGRES_USER` / `POSTGRES_PASSWORD` in `BOOK_DATABASE_URL` as the
other service database URLs (see the root `.env.example`).

#### Reading database (`reading_db`)

The Reading Service uses its own logical PostgreSQL database named `reading_db`
on the same `libris-postgres` container. Do **not** change `POSTGRES_DB` in
Docker Compose.

Create `reading_db` once before applying migrations:

```sql
CREATE DATABASE reading_db;
```

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE reading_db;"
```

Use the same `POSTGRES_USER` / `POSTGRES_PASSWORD` in `READING_DATABASE_URL` as
the other service database URLs (see the root `.env.example`).

#### Review database (`review_db`)

The Review Service uses its own logical PostgreSQL database named `review_db`
on the same `libris-postgres` container. Do **not** change `POSTGRES_DB` in
Docker Compose.

Create `review_db` once before applying migrations:

```sql
CREATE DATABASE review_db;
```

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE review_db;"
```

Use the same `POSTGRES_USER` / `POSTGRES_PASSWORD` in `REVIEW_DATABASE_URL` as
the other service database URLs (see the root `.env.example`).

#### Social database (`social_db`)

The Social Service uses its own logical PostgreSQL database named `social_db`
on the same `libris-postgres` container. Do **not** change `POSTGRES_DB` in
Docker Compose.

Create `social_db` once before applying migrations:

```sql
CREATE DATABASE social_db;
```

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE social_db;"
```

Use the same `POSTGRES_USER` / `POSTGRES_PASSWORD` in `SOCIAL_DATABASE_URL` as
the other service database URLs (see the root `.env.example`).

#### Recommendation database (`recommendation_db`)

The Recommendation Service uses its own logical PostgreSQL database named
`recommendation_db` on the same `libris-postgres` container. Do **not** change
`POSTGRES_DB` in Docker Compose.

Create `recommendation_db` once before applying migrations (awaiting approval):

```sql
CREATE DATABASE recommendation_db;
```

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE recommendation_db;"
```

Use the same `POSTGRES_USER` / `POSTGRES_PASSWORD` in `RECOMMENDATION_DATABASE_URL`
as the other service database URLs (see the root `.env.example`).

#### Notification database (`notification_db`)

The Notification Service uses its own logical PostgreSQL database named
`notification_db` on the same `libris-postgres` container. Do **not** change
`POSTGRES_DB` in Docker Compose.

Create `notification_db` once before applying migrations (awaiting approval):

```sql
CREATE DATABASE notification_db;
```

```powershell
docker exec libris-postgres psql -U libris -d postgres -c "CREATE DATABASE notification_db;"
```

Use the same `POSTGRES_USER` / `POSTGRES_PASSWORD` in `NOTIFICATION_DATABASE_URL`
as the other service database URLs (see the root `.env.example`).

### RabbitMQ

| Variable                   | Default (`.env.example`) | Purpose                                                      |
| -------------------------- | ------------------------ | ------------------------------------------------------------ |
| `RABBITMQ_DEFAULT_USER`    | `libris`                 | Initial broker user (required)                               |
| `RABBITMQ_DEFAULT_PASS`    | `change-me`              | Initial broker password (required, replace it in `.env`)     |
| `RABBITMQ_PORT`            | `5672`                   | AMQP host port on `127.0.0.1` (compose falls back to `5672`) |
| `RABBITMQ_MANAGEMENT_PORT` | `15672`                  | Management UI host port on `127.0.0.1` (compose falls back to `15672`) |
| `RABBITMQ_URL`             | `amqp://libris:change-me@localhost:5672` | Connection URL the services use (not read by Compose) |

`RABBITMQ_URL` must use the same user, password and port as the variables above. URL-encode special
characters in the password (for example `@` becomes `%40`). If you change `RABBITMQ_PORT`, change it in
`RABBITMQ_URL` too.

`RABBITMQ_DEFAULT_USER` and `RABBITMQ_DEFAULT_PASS` are only applied when the RabbitMQ volume is first
initialised. Changing them later in `.env` does not change the existing broker user; change the password
in the management UI (or with `rabbitmqctl change_password`) and then update `RABBITMQ_URL`.

## Commands

Run from the repository root. `--env-file` is needed so Compose reads the root `.env`.

```powershell
# Start PostgreSQL and RabbitMQ (detached)
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml up -d

# Start only one of them
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml up -d postgres
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml up -d rabbitmq

# Status / health
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml ps

# Logs
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml logs -f postgres
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml logs -f rabbitmq

# Open psql inside the container
docker exec -it libris-postgres psql -U libris -d auth_db

# List databases
docker exec libris-postgres psql -U libris -d auth_db -c "\l"

# Stop (keeps data)
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml stop

# Stop and remove the containers (keeps data)
docker compose --env-file .env -f infrastructure/docker/docker-compose.yml down
```

Both containers restart automatically (`restart: unless-stopped`) unless you stopped them yourself.

## RabbitMQ

### Management UI

Open <http://localhost:15672> (or your `RABBITMQ_MANAGEMENT_PORT`) and sign in with
`RABBITMQ_DEFAULT_USER` / `RABBITMQ_DEFAULT_PASS`. The UI is only reachable from this machine.

### Health

The container has a health check that passes when the broker application is running and has no
memory or disk alarm (an alarm makes RabbitMQ block publishers). `ps` shows `healthy` once it passes;
the first check runs after a 30 second start period.

```powershell
# Health status as Docker sees it
docker inspect --format "{{.State.Health.Status}}" libris-rabbitmq

# The same checks, run by hand
docker exec libris-rabbitmq rabbitmq-diagnostics -q check_running
docker exec libris-rabbitmq rabbitmq-diagnostics -q check_local_alarms

# Broker overview (versions, listeners, alarms)
docker exec libris-rabbitmq rabbitmq-diagnostics status
```

The AMQP listener is on `127.0.0.1:5672` (`RABBITMQ_PORT`); the management UI answers on
`http://localhost:15672`.

## Persistence

Data lives in two separate named volumes, so it survives `stop`, `down` and container re-creation:

| Volume                 | Holds                         | Mounted at                |
| ---------------------- | ----------------------------- | ------------------------- |
| `libris_postgres_data` | All PostgreSQL databases      | `/var/lib/postgresql/data` |
| `libris_rabbitmq_data` | RabbitMQ definitions and queued messages | `/var/lib/rabbitmq` |

```powershell
docker volume inspect libris_postgres_data
docker volume inspect libris_rabbitmq_data
```

RabbitMQ stores its data under a directory named after the node, which comes from the container's
hostname. The Compose file therefore pins `hostname: libris-rabbitmq`; do not remove it, or a re-created
container would start with an empty broker and ignore the data in the volume.

> **Warning: never run `docker compose down -v`.**
> The `-v` flag deletes the named volumes, which permanently destroys **all PostgreSQL data
> (`auth_db`, `user_db`, `book_db`, `reading_db`) and all RabbitMQ data**. Likewise do not run
> `docker volume rm libris_postgres_data` or `docker volume rm libris_rabbitmq_data` unless you
> intend to permanently delete that data. Use `stop` or plain `down` instead.

`POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB` are only applied when the PostgreSQL volume is
first initialised. Changing them later in `.env` does not alter an existing database. The same is true
of the `RABBITMQ_DEFAULT_*` variables for RabbitMQ (see above).
