# Merchant Onboarding & Risk Review API

A NestJS backend for a merchant payments and operations platform. Sales staff submit merchant applications, each application goes through an automated background risk check, and an assigned reviewer makes the final decision.

## What the application does

- **Sign-in and access control.** Users log in and receive a JWT. Every route is protected, and what a user can do depends on their role:
  - `ADMIN` has full operational access.
  - `REVIEWER` reviews applications and records risk decisions.
  - `SALES` creates and updates merchant applications but cannot approve them.
- **Ownership rules.** A sales user can view and edit only the applications they created. Only the reviewer assigned to an application can record a risk decision on it.
- **Merchant application lifecycle.** Create an application, update it while it is still editable, fetch it, list applications with status filtering and pagination, and assign it to a reviewer. The reviewer can approve, reject or request more information. Invalid status changes are rejected.
- **Background risk review.** Submitting an application queues a job. A worker simulates a third-party risk/KYB check, saves the result and updates the application. Jobs retry with backoff and are safe to run more than once.
- **Audit trail.** Significant actions (creating an application, assigning a reviewer, recording a review decision) are recorded. Passwords, tokens and secrets are never logged, and sensitive fields are masked.
- **API documentation.** The API is described with OpenAPI/Swagger.

A merchant application holds the business name, legal business name, business type, owner/contact details, requested processing information, application status, risk status, assigned reviewer and timestamps.

## Tech stack

| Part | Technology |
|---|---|
| Runtime | Node.js 26, TypeScript |
| Framework | NestJS 12 |
| Database | PostgreSQL 18 |
| Queue / cache | Redis 8 |
| Redis UI | RedisInsight |
| Local mail | Mailpit |
| Tests | Vitest, Supertest |
| Local environment | Docker Compose |

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with the Compose plugin), running
- Bash, to run `start-docker.sh`

Node.js and Yarn are not needed on your machine; they run inside the container.

## Getting started

1. **Clone the repository**

   ```bash
   git clone https://github.com/Sanchayns6458/Merchant-Payment-Application.git
   cd Merchant-Payment-Application
   ```

2. **Create the env file**

   ```bash
   cp my-app/.env.example my-app/.env
   ```

   Open `my-app/.env` and set `DB_PASSWORD` (use the same value inside `DATABASE_URL`), `JWT_SECRET` (`openssl rand -base64 32`) and `SEED_USER_PASSWORD`. `my-app/.env` is git-ignored; never commit it.

3. **Start everything**

   ```bash
   bash start-docker.sh
   ```

   This builds the image, starts all containers and keeps the logs in your terminal. The first run takes a few minutes. The app is ready when you see `Nest application successfully started`.

4. **Create the tables and the demo users**

   From another terminal, once the app is up:

   ```bash
   bash app-cli.sh yarn migration:run
   bash app-cli.sh yarn seed
   ```

   The seeder adds the permissions, the grants for `ADMIN`, `REVIEWER` and `SALES`, and five fictional users who all sign in with `SEED_USER_PASSWORD`: `admin@merchant-demo.test`, `rita.reviewer@merchant-demo.test`, `ravi.reviewer@merchant-demo.test`, `sam.sales@merchant-demo.test` and `sita.sales@merchant-demo.test`. Running it again changes nothing. It never adds the demo users when `APP_ENV` is `production`.

5. **Open the app**

   | Service | Address |
   |---|---|
   | API | http://localhost:3000/api/v1 |
   | Swagger UI | http://localhost:3000/docs |
   | Worker | no address: it takes jobs from Redis (`docker compose logs -f worker`) |
   | Redis UI (RedisInsight) | http://localhost:5540 |
   | Mail inbox (Mailpit) | http://localhost:8025 |
   | PostgreSQL | `localhost:5432` |
   | Redis | `localhost:6379` |

   The API, PostgreSQL, Redis and Mailpit host ports follow `PORT`, `DB_PORT`, `REDIS_PORT`, `MAILPIT_SMTP_PORT` and `MAILPIT_UI_PORT` in `my-app/.env`.

   Emails (user invites, status and role changes) are queued by the API and sent by the worker container, so they land in the Mailpit inbox a moment after the request.

Source files in `my-app/` are mounted into the container, so the app reloads whenever you save a file. `bash app-cli.sh` opens a shell in the app container, and `bash app-cli.sh <command>` runs one command there.

## Daily commands

Run these from the repository root. They only affect this project's containers.

| Command | What it does |
|---|---|
| `bash start-docker.sh` | Build the image and start the containers (same as `start`) |
| `bash start-docker.sh start` | Build the image, refresh dependencies, then start |
| `bash start-docker.sh restart` | Restart if running, otherwise start, without rebuilding |
| `bash start-docker.sh stop` | Stop the containers (data is kept) |
| `bash start-docker.sh status` | Show the containers and their health |
| `bash start-docker.sh logs` | Follow the logs |
| `bash start-docker.sh help` | Show the usage |

`start` and `restart` stay attached to the terminal. Press `Ctrl+C` there to stop the containers, or run `stop` from another terminal.

Use `start` after changing `package.json`, the `Dockerfile` or `compose.yml`. Use `restart` for everything else.

## Running tests

Tests run on Vitest with Supertest rather than Jest. NestJS 12 and this project are ESM-only, and Vitest runs ESM and TypeScript natively, while Jest still needs experimental flags and a separate transform for both. The API is nearly identical (`describe`, `it`, `expect`, `vi.fn()` in place of `jest.fn()`), so the tests read the same as Jest tests would.

```bash
# unit tests
docker compose --env-file my-app/.env run --rm --no-deps app yarn test

# end-to-end tests (needs Postgres: they create and reset a separate <db>_test database)
docker compose --env-file my-app/.env run --rm app yarn test:e2e

# coverage
docker compose --env-file my-app/.env run --rm --no-deps app yarn test:cov
```

## Project structure

```
.
├── .docker/dev-server/Dockerfile   Development image (shared base stage + api and worker stages)
├── compose.yml                     app, worker, postgres, redis, redis-ui and mailpit services
├── start-docker.sh                 Start / stop / restart helper
└── my-app/                         NestJS application
    ├── src/                        API and everything shared (entities, repositories, config)
    ├── worker/                     Background job processors (BullMQ); runs in the worker container
    ├── test/                       End-to-end tests
    └── .env.example                Template for my-app/.env
```

## Troubleshooting

- **`Docker is not running`**: start Docker Desktop, then run the script again.
- **`Env file not found`**: create it with `cp my-app/.env.example my-app/.env`.
- **A port is already in use**: change `PORT`, `DB_PORT`, `REDIS_PORT`, `MAILPIT_SMTP_PORT` or `MAILPIT_UI_PORT` in `my-app/.env`. These change the port on your machine only; inside Docker the app still reaches PostgreSQL at `postgres:5432` and Redis at `redis:6379`.
- **Changed the database user or password**: PostgreSQL only applies them when its data volume is first created. Reset it with `docker compose --env-file my-app/.env down -v` (this deletes the local database), then start again.
