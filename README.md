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

**Current state.** The Docker setup, env validation, health checks, Swagger, the error format, the worker container and the `roles`, `permissions`, `role_permissions` and `users` tables with their seeders are in place. Sign-in, the role and user routes, merchant applications, the risk worker and the audit trail are being built on top of them.

## Tech stack

| Part | Technology |
|---|---|
| Runtime | Node.js 26, TypeScript |
| Framework | NestJS 12 |
| Database | PostgreSQL 18 with TypeORM |
| Queue / cache | Redis 8 with BullMQ |
| Validation | Zod |
| Redis UI | RedisInsight |
| Local mail | Mailpit |
| Tests | Vitest, Supertest |
| Local environment | Docker Compose |

## Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with the Compose plugin), running
- Bash, to run `start-docker.sh` and `app-cli.sh`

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

4. **Create the tables and seed the data**

   From another terminal, once the app is up:

   ```bash
   bash app-cli.sh yarn migration:run
   bash app-cli.sh yarn seed
   ```

   See [Database migrations](#database-migrations) and [Seeding the database](#seeding-the-database) for what each one does.

5. **Check that it works**

   Open http://localhost:3000/healthchecks (should return `{"status":true,"message":"success"}`) and http://localhost:3000/docs for the API.

Source files in `my-app/` are mounted into the container, so the app and the worker reload whenever you save a file.

## Environment variables

All of them live in `my-app/.env`. The app validates them at boot and refuses to start if one is missing or malformed.

| Variable | Purpose |
|---|---|
| `APP_ENV` | `development`, `test` or `production`. In `production` the seeder skips the demo users. |
| `PORT` | API port, inside the container and on your machine (default `3000`) |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL settings. Compose uses them to create the database; `DB_PORT` is also the host port. |
| `DATABASE_URL` | Connection string the app, migrations and seeder use |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` | Redis settings; `REDIS_PORT` is also the host port |
| `SMTP_URL`, `SMTP_STARTTLS` | Outgoing mail. Locally `smtp://mailpit:1025` with `never`; use `required` against a real server. |
| `MAIL_FROM` | Sender of every email |
| `APP_URL` | Sign-in address used in invite emails |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Token signing key (at least 32 bytes) and lifetime |
| `SEED_USER_PASSWORD` | Password given to every seeded demo user |
| `MAILPIT_SMTP_PORT`, `MAILPIT_UI_PORT`, `REDIS_UI_PORT` | Optional host ports for Mailpit and RedisInsight |

## Services and links

| Service | Address | What it is for |
|---|---|---|
| API | http://localhost:3000/api/v1 | Every API route is under `/api/v1` |
| Swagger UI | http://localhost:3000/docs | Interactive API docs |
| OpenAPI JSON | http://localhost:3000/docs-json | The same document as JSON, for Postman or client generators |
| Health checks | http://localhost:3000/healthchecks | Liveness and dependency checks |
| Redis UI (RedisInsight) | http://localhost:5540 | Browse Redis keys and queued jobs |
| Mail inbox (Mailpit) | http://localhost:8025 | Every email the app sends |
| PostgreSQL | `localhost:5432` | For a DB client such as DBeaver, TablePlus or pgAdmin |
| Redis | `localhost:6379` | For `redis-cli` on your machine |
| Worker | no address | Takes jobs from Redis (`docker compose logs -f worker`) |

The host ports follow `PORT`, `DB_PORT`, `REDIS_PORT`, `REDIS_UI_PORT`, `MAILPIT_SMTP_PORT` and `MAILPIT_UI_PORT` in `my-app/.env`. Inside Docker the containers reach each other by service name: `postgres:5432`, `redis:6379`, `mailpit:1025`.

### Swagger docs

http://localhost:3000/docs lists every route with its request body, query parameters, responses and examples, and lets you send requests from the browser. Routes that need a token show a lock: sign in, copy the token, click **Authorize** and paste it; Swagger then sends it as `Authorization: Bearer <token>` on every request. The raw OpenAPI document is at http://localhost:3000/docs-json.

### Health checks

These routes are public and sit outside `/api/v1`, because the Docker health check calls them directly.

| Route | What it checks | Responses |
|---|---|---|
| [`GET /healthchecks`](http://localhost:3000/healthchecks) | The API process is up and answering. It touches no dependency, so a slow database never marks the app as dead. Docker uses this one for the `app` container. | `200` |
| [`GET /healthchecks/database`](http://localhost:3000/healthchecks/database) | PostgreSQL answers `SELECT 1` within 3 seconds | `200`, or `503` with `Database connection failed` |
| [`GET /healthchecks/redis`](http://localhost:3000/healthchecks/redis) | Redis answers `PING` within 3 seconds | `200`, or `503` with `Redis connection failed` |

A healthy response is `{"status":true,"message":"success"}`. The worker has no HTTP server; its container is healthy while it keeps writing a heartbeat file every 10 seconds.

### Redis UI (RedisInsight)

http://localhost:5540 opens RedisInsight with the compose Redis already added as the `role-management` database. Use it to see the BullMQ queues: keys start with `bull:<queue>:` (for example `bull:mail:wait`, `bull:mail:failed`), so you can check which jobs are waiting, which failed and why, without touching the code. Accept the terms on first open.

### Mailpit

Mailpit catches every email the app sends, so nothing reaches a real inbox during development. Open http://localhost:8025 to read invites and status or role change emails, including their HTML and headers. The API only queues emails; the worker sends them, so they show up a moment after the request. If an email does not arrive, check the worker logs and the `bull:mail:failed` key in RedisInsight.

## Working inside the containers

`app-cli.sh` runs commands in the running `app` container, so you use the container's Node and Yarn.

```bash
bash app-cli.sh                  # open a bash shell in the app container
bash app-cli.sh yarn lint        # run one command there
```

For the other containers:

```bash
# shell in the worker container
docker compose --env-file my-app/.env exec worker bash

# psql against the dev database
docker compose --env-file my-app/.env exec postgres psql -U postgres -d role_management

# redis-cli
docker compose --env-file my-app/.env exec redis redis-cli

# logs of one service
docker compose --env-file my-app/.env logs -f app
```

Use the `DB_USER` and `DB_NAME` from your `.env` if you changed them. After changing `package.json`, install from inside the container (`bash app-cli.sh yarn install`) so native modules are built for Linux.

## Database migrations

The schema is managed only by TypeORM migrations in `my-app/src/migrations/`; `synchronize` is off. Every command builds the project first, then runs against `DATABASE_URL`.

| Command | What it does |
|---|---|
| `bash app-cli.sh yarn migration:run` | Apply every migration that has not run yet |
| `bash app-cli.sh yarn migration:show` | List migrations and mark the ones already applied |
| `bash app-cli.sh yarn migration:revert` | Undo the last applied migration (run it again to go further back) |
| `bash app-cli.sh yarn migration:generate src/migrations/AddMerchantApplications` | Compare the entities with the database and write a migration for the difference |
| `bash app-cli.sh yarn migration:create src/migrations/AddMerchantApplications` | Write an empty migration to fill in by hand |

The current migrations:

| Migration | What it does |
|---|---|
| `CreateRoles` | Creates `roles` and inserts `ADMIN`, `REVIEWER` and `SALES`, since the code depends on them |
| `CreatePermissions` | Creates `permissions` and `role_permissions`, inserts the merchant application permissions and grants them to the three roles |
| `CreateUsers` | Creates `users` with a case-insensitive unique email |
| `AddRoleStatus` | Adds `status` to `roles`; existing roles become `ACTIVE` |

Never edit a migration that has already run somewhere; add a new one.

## Seeding the database

```bash
bash app-cli.sh yarn seed
```

The seeder runs in one transaction and prints how many rows it created, updated or left unchanged. Running it again changes nothing apart from refreshing the demo users. It:

1. Adds every role, permission and user permission (see [Permissions](#permissions)) and updates a permission's name if it changed. Existing permissions keep their id and grants.
2. Grants `roles.manage`, `permissions.manage` and `users.manage` to `ADMIN`. It only adds grants, never removes them.
3. Adds five fictional demo users, all signing in with `SEED_USER_PASSWORD`. Re-running resets their name, role, password and status. It skips this step when `APP_ENV` is `production`.

| Email | Role |
|---|---|
| `admin@merchant-demo.test` | ADMIN |
| `rita.reviewer@merchant-demo.test` | REVIEWER |
| `ravi.reviewer@merchant-demo.test` | REVIEWER |
| `sam.sales@merchant-demo.test` | SALES |
| `sita.sales@merchant-demo.test` | SALES |

## Diagrams

The diagrams are written in Mermaid. GitHub renders them on the repository page; in VS Code install a Mermaid preview extension to see them locally.

### System diagram

How the containers talk to each other. The API answers HTTP requests and queues background jobs in Redis; the worker takes those jobs, reads and writes PostgreSQL and sends mail through Mailpit. Nothing calls the worker directly, so the API stays fast even when a job is slow or retrying.

```mermaid
flowchart LR
    client[Client / Swagger UI] -->|HTTP :3000| app[app<br/>NestJS API]
    dev[Developer browser] -->|:5540| redisui[redis-ui<br/>RedisInsight]
    dev -->|:8025| mailpit[mailpit<br/>SMTP + inbox]

    app -->|TypeORM| postgres[(postgres<br/>PostgreSQL 18)]
    app -->|queue jobs| redis[(redis<br/>Redis 8)]

    worker[worker<br/>BullMQ processors] -->|take jobs| redis
    worker -->|TypeORM| postgres
    worker -->|SMTP :1025| mailpit

    redisui --> redis
```

### Database diagram

The physical tables with their columns, types and keys. Every id is a UUID generated by PostgreSQL, timestamps are stored with time zone, and the password column holds a scrypt hash that is never selected unless the code asks for it.

```mermaid
erDiagram
    roles {
        uuid id PK
        varchar name UK "max 32: ADMIN, REVIEWER, SALES, ..."
        role_status status "ACTIVE or INACTIVE"
        timestamptz created_at
        timestamptz updated_at
    }
    permissions {
        uuid id PK
        varchar name "max 100, display name, can be renamed"
        varchar handle UK "max 100, area.action, never changes"
        timestamptz created_at
        timestamptz updated_at
    }
    role_permissions {
        uuid id PK
        uuid role_id FK
        uuid permission_id FK
    }
    users {
        uuid id PK
        varchar first_name "max 100"
        varchar last_name "max 100"
        varchar email UK "unique on lower(email)"
        varchar contact_number "max 32, nullable"
        varchar password "scrypt hash"
        uuid role_id FK
        user_status status "ACTIVE or INACTIVE"
        timestamptz created_at
        timestamptz updated_at
    }
    roles ||--o{ role_permissions : "role_id"
    permissions ||--o{ role_permissions : "permission_id"
    roles ||--o{ users : "role_id"
```

Constraints and indexes worth knowing:

| Table | Constraint | Effect |
|---|---|---|
| `role_permissions` | unique `(role_id, permission_id)` | A role holds a permission at most once |
| `role_permissions` | FKs with `ON DELETE CASCADE` | Deleting a role or a permission removes its grants |
| `users` | FK to `roles` with `ON DELETE RESTRICT` | A role that still has users cannot be deleted |
| `users` | unique index on `lower(email)` | `Sam@x.test` and `sam@x.test` are the same account |
| `users`, `role_permissions` | indexes on `role_id`, `permission_id` | Fast lookups of a role's users and a permission's roles |

### Merchant application tables (planned)

These tables do not exist yet; they are the design the merchant application, risk review and audit modules will be built to. An application belongs to the sales user who created it and, once assigned, to one reviewer. Each submission gets a number, and the risk result is unique per application and submission number, so a retried or duplicated job can never store two results for the same submission. Decisions and audit entries are only ever inserted, never updated, so the history stays complete.

```mermaid
erDiagram
    users {
        uuid id PK
    }
    merchant_applications {
        uuid id PK
        varchar business_name "max 200"
        varchar legal_business_name "max 200"
        business_type business_type "SOLE_PROPRIETOR, PARTNERSHIP, LLC, CORPORATION, NON_PROFIT"
        varchar owner_first_name "max 100"
        varchar owner_last_name "max 100"
        varchar owner_email "max 100, sensitive"
        varchar owner_phone "max 32, sensitive"
        numeric expected_monthly_volume "requested processing"
        numeric average_ticket_size "requested processing"
        char currency "ISO 4217, 3 letters"
        application_status status "DRAFT by default"
        risk_status risk_status "NOT_STARTED by default"
        int submission_number "0 until first submit"
        uuid created_by_id FK "the SALES owner"
        uuid assigned_reviewer_id FK "nullable"
        int version "optimistic lock"
        timestamptz submitted_at "nullable"
        timestamptz decided_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    risk_reviews {
        uuid id PK
        uuid application_id FK
        int submission_number "unique with application_id"
        risk_status outcome "CLEAR, REVIEW_REQUIRED, HIGH_RISK"
        int score "0 to 100"
        varchar provider_reference "simulated KYB id"
        jsonb response "masked provider payload"
        timestamptz created_at
    }
    review_decisions {
        uuid id PK
        uuid application_id FK
        uuid reviewer_id FK
        review_decision decision "APPROVE, REJECT, REQUEST_INFO"
        text note "nullable"
        timestamptz created_at
    }
    audit_logs {
        uuid id PK
        uuid actor_id FK "nullable for the worker"
        varchar action "application.created, application.assigned, ..."
        varchar entity_type "merchant_application"
        uuid entity_id
        jsonb metadata "sensitive fields masked"
        timestamptz created_at
    }
    users ||--o{ merchant_applications : "created_by_id"
    users |o--o{ merchant_applications : "assigned_reviewer_id"
    merchant_applications ||--o{ risk_reviews : "application_id"
    merchant_applications ||--o{ review_decisions : "application_id"
    users ||--o{ review_decisions : "reviewer_id"
    users |o--o{ audit_logs : "actor_id"
```

| Table | Constraint | Effect |
|---|---|---|
| `merchant_applications` | index on `(created_by_id, status)` | A sales user's list filtered by status stays fast |
| `merchant_applications` | index on `(assigned_reviewer_id, status)` | A reviewer's queue stays fast |
| `merchant_applications` | `version` column | Two people editing or deciding at once cannot overwrite each other; the second gets `409 Conflict` |
| `merchant_applications` | FKs to `users` with `ON DELETE RESTRICT` | A user who owns or reviews applications cannot be deleted, only deactivated |
| `risk_reviews` | unique `(application_id, submission_number)` | The idempotency guard: one risk result per submission |
| `audit_logs` | index on `(entity_type, entity_id, created_at)` | The history of one application in order |

Fields that need field-level encryption in production: `owner_email` and `owner_phone`, and any bank account or tax number added later. They are masked (`s***@example.test`, `***0114`) in audit metadata, logs and the stored provider response.

### ER diagram

The whole model as entities and relationships, including the planned application side. A user has exactly one role. A role has many users and many permissions, and a permission belongs to many roles, joined through `role_permissions`, so a user's permissions are whatever their role holds. A sales user creates many applications and a reviewer is assigned many; each application collects one risk review per submission, the reviewer's decisions, and audit entries that point at it.

```mermaid
erDiagram
    USER }o--|| ROLE : "has one"
    ROLE ||--o{ ROLE_PERMISSION : "grants"
    PERMISSION ||--o{ ROLE_PERMISSION : "is granted by"
    USER ||--o{ MERCHANT_APPLICATION : "creates (SALES)"
    USER |o--o{ MERCHANT_APPLICATION : "reviews (REVIEWER)"
    MERCHANT_APPLICATION ||--o{ RISK_REVIEW : "one per submission"
    MERCHANT_APPLICATION ||--o{ REVIEW_DECISION : "receives"
    USER ||--o{ REVIEW_DECISION : "records"
    USER |o--o{ AUDIT_LOG : "acts in"
    MERCHANT_APPLICATION ||--o{ AUDIT_LOG : "is the subject of"
```

### Request workflow

What happens to every API request. Validation, error handling and the URL prefix are global, so each controller only declares its permission and its schema. Row-level rules (a sales user's own applications, the assigned reviewer) are checked in the service after the permission check, whichever permission let the request in.

```mermaid
flowchart TD
    req[HTTP request] --> prefix{Under /api/v1?}
    prefix -->|no: /healthchecks, /docs| public[Public route]
    prefix -->|yes| auth{Valid JWT?}
    auth -->|no| e401[401 Unauthorized]
    auth -->|yes| active{User and role ACTIVE?}
    active -->|no| e403[403 Forbidden]
    active -->|yes| manage{Role holds a matching<br/>prefix.manage?}
    manage -->|yes| validate
    manage -->|no| handle{Role holds the route's<br/>own handle?}
    handle -->|no| e403
    handle -->|yes| validate{Body and query<br/>pass the Zod schema?}
    validate -->|no| e400[400 Bad Request]
    validate -->|yes| service[Service: row-level rules,<br/>business logic]
    service --> db[(PostgreSQL)]
    service -->|background work| queue[(Redis queue)]
    service --> ok[2xx response]
```

Every error, whatever its cause, is returned as `{ "status": false, "message": "..." }` with the matching HTTP status. Unexpected errors are logged with their stack but reach the client only as `Internal server error`.

### Background job workflow

How work leaves the request. The API saves what it needs, puts a job carrying only ids on a queue and answers straight away. The worker loads the data itself, so no email address or other personal data sits in Redis. A failed job is retried up to 5 times with exponential backoff starting at 1 second, so processors must be safe to run more than once.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant P as PostgreSQL
    participant R as Redis (BullMQ)
    participant W as Worker
    participant M as Mailpit / SMTP

    C->>A: POST /api/v1/users (invite)
    A->>P: insert user
    A->>R: add job { userId } to "mail" queue
    A-->>C: 201 Created
    R->>W: job { userId }
    W->>P: load user
    W->>M: send invite email
    alt send fails
        W-->>R: job failed, retry with backoff (up to 5 attempts)
    end
```

### Merchant application lifecycle (planned)

The states an application moves through and who moves it. The service checks every change against this diagram and rejects anything else with `409 Conflict`, for example approving a draft or editing an approved application. An application can be edited only in `DRAFT` and `INFO_REQUESTED`, and only by its creator (or an admin). `APPROVED` and `REJECTED` are final.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: SALES creates
    DRAFT --> DRAFT: SALES edits
    DRAFT --> SUBMITTED: SALES submits, risk check queued
    SUBMITTED --> UNDER_REVIEW: ADMIN assigns a reviewer
    UNDER_REVIEW --> UNDER_REVIEW: ADMIN reassigns
    UNDER_REVIEW --> APPROVED: assigned REVIEWER approves
    UNDER_REVIEW --> REJECTED: assigned REVIEWER rejects
    UNDER_REVIEW --> INFO_REQUESTED: assigned REVIEWER requests info
    INFO_REQUESTED --> INFO_REQUESTED: SALES edits
    INFO_REQUESTED --> SUBMITTED: SALES resubmits, new risk check queued
    APPROVED --> [*]
    REJECTED --> [*]
```

The risk status runs alongside it. It is `NOT_STARTED` on a draft and `PENDING` from submission until the worker stores a result: `CLEAR`, `REVIEW_REQUIRED` or `HIGH_RISK`, or `FAILED` if every retry failed. The reviewer cannot decide while it is `PENDING`; on `FAILED` an admin can queue the check again.

### Risk review workflow (planned)

What happens when a sales user submits. The API updates the application, writes the audit entry and queues the job in one go, then answers at once; the risk check runs in the worker. The job carries only the application id and submission number. Its BullMQ job id is built from both, so submitting twice cannot queue two checks, and the worker skips a job whose result is already stored, so a retry after a crash cannot store a second result.

```mermaid
sequenceDiagram
    participant S as SALES user
    participant A as API
    participant P as PostgreSQL
    participant R as Redis (BullMQ)
    participant W as Worker
    participant K as Risk/KYB provider (simulated)

    S->>A: POST /api/v1/applications/:id/submit
    A->>A: check owner, status is DRAFT or INFO_REQUESTED
    A->>P: status SUBMITTED, risk PENDING, submission_number + 1, audit entry
    A->>R: add job { applicationId, submissionNumber }, jobId risk-{id}-{n}
    A-->>S: 200 OK, status SUBMITTED
    R->>W: job
    W->>P: risk_review for this submission already stored?
    alt already stored
        W-->>R: done, nothing to do
    else not stored
        W->>K: run the check
        alt provider error or timeout
            W-->>R: fail, retry with exponential backoff (up to 5 attempts)
        else result
            W->>P: insert risk_review, set risk status, audit entry (one transaction)
            W-->>R: done
        end
    end
    Note over W,P: after the last failed attempt the worker sets risk status FAILED
```

## Permissions

A permission answers "may this role do this kind of action". Roles hold permissions; users get the permissions of their role. An `INACTIVE` role grants its users nothing.

### How a request is allowed

- Every handle is `<area>.<action>`, for example `roles.view` or `users.status.manage`. Each route declares exactly one.
- Any `<prefix>.manage` covers every handle under that prefix. The policy checks those first: `roles.manage` covers `roles.view`, `roles.create` and the rest, and `users.status.manage` is covered by `users.manage` and by itself. Only if none matches does it check the route's own handle.
- A nested `<area>.<sub>.manage` is a narrower grant: `users.status.manage` lets a role activate or deactivate users without the rest of user management.
- `.view` reads one record, `.view_all` lists them.
- Permissions are created only by migrations or the seeder. The API can rename a permission but never change its handle, since the code refers to handles.
- Some routes are shared by several permissions (for example user `PATCH`, where editing details, changing status and changing role need different permissions). Those decide in the service which permission each change needs, and `.manage` still covers each of them.

### Permission table

| Handle | Name | Allows | Granted to |
|---|---|---|---|
| `roles.manage` | Manage roles | Everything under `roles.*` | ADMIN |
| `roles.view` | View role | Read one role with its permissions | via `roles.manage` |
| `roles.view_all` | List roles | List roles | via `roles.manage` |
| `roles.create` | Create role | Create a role | via `roles.manage` |
| `roles.update` | Edit role | Rename a role, change its status or its permissions | via `roles.manage` |
| `roles.delete` | Delete role | Delete a role that has no users. The built-in `ADMIN`, `REVIEWER` and `SALES` cannot be renamed or deleted. | via `roles.manage` |
| `permissions.manage` | Manage permissions | Everything under `permissions.*` | ADMIN |
| `permissions.view` | View permission | Read one permission | via `permissions.manage` |
| `permissions.view_all` | List permissions | List permissions | via `permissions.manage` |
| `permissions.create` | Create permission | Reserved; there is no create route, permissions come from migrations and the seeder | via `permissions.manage` |
| `permissions.update` | Edit permission | Rename a permission (the handle stays) | via `permissions.manage` |
| `users.manage` | Manage users | Everything under `users.*`, including the nested `.manage` grants | ADMIN |
| `users.view` | View user | Read one user | via `users.manage` |
| `users.view_all` | List users | List users | via `users.manage` |
| `users.create` | Create user | Create (invite) a user | via `users.manage` |
| `users.update` | Edit user | Change a user's name and contact details | via `users.manage` |
| `users.status.manage` | Activate or deactivate users | Set a user `ACTIVE` or `INACTIVE` | via `users.manage` |
| `users.role.manage` | Assign roles to users | Change a user's role | via `users.manage` |
| `applications.create` | Create application | Create a merchant application | ADMIN, SALES |
| `applications.read` | View applications | Read and list applications; SALES sees only their own | ADMIN, REVIEWER, SALES |
| `applications.update` | Edit application | Edit an application while it is still editable; SALES only their own | ADMIN, SALES |
| `applications.submit` | Submit for review | Submit an application, which queues the risk check | ADMIN, SALES |
| `applications.assign` | Assign reviewer | Assign an application to a reviewer | ADMIN |
| `applications.decide` | Record risk decision | Approve, reject or request more information; only the assigned reviewer | REVIEWER |
| `audit_logs.read` | View audit trail | Read the audit log | ADMIN |

`ADMIN` deliberately does not hold `applications.decide`: only the reviewer assigned to an application may decide on it.

### What each role can do

| Role | Summary |
|---|---|
| `ADMIN` | Manages roles, permissions and users, works on every merchant application, assigns reviewers and reads the audit trail. Cannot record risk decisions. |
| `REVIEWER` | Reads applications and records the risk decision on the ones assigned to them. |
| `SALES` | Creates, edits and submits their own merchant applications. Cannot assign or decide. |

### Adding a permission

1. Add the handle to `PERMISSION_HANDLES` in `my-app/src/permissions/permissionHandles.ts` and protect the route with `@RequirePermission('<area>.<action>')`.
2. Add it with a display name to `PERMISSIONS` in `my-app/src/seeds/permissions.seed.ts`, and to `ROLE_GRANTS` if a built-in role should hold it directly. For data that must exist everywhere, add a migration instead.
3. Run `bash app-cli.sh yarn seed`.

Do not add bundles, grouping columns or special cases anywhere else; `.manage` already covers each area.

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
| `bash app-cli.sh` | Open a shell in the app container |
| `bash app-cli.sh <command>` | Run one command in the app container |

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

# lint
bash app-cli.sh yarn lint
```

The e2e tests run the migrations and the permission seeder against `<DB_NAME>_test` (or `TEST_DATABASE_URL` if set), so they never touch your local data.

## Project structure

```
.
├── .docker/dev-server/Dockerfile   Development image (shared base stage + api and worker stages)
├── compose.yml                     app, worker, postgres, redis, redis-ui and mailpit services
├── start-docker.sh                 Start / stop / restart helper
├── app-cli.sh                      Shell or one command in the app container
└── my-app/                         NestJS application
    ├── src/
    │   ├── config/                 Env validation, database, Redis, queue, mail, Swagger setup
    │   ├── health-check/           /healthchecks routes
    │   ├── roles/                  Role and RolePermission entities, built-in role names
    │   ├── permissions/            Permission entity and the list of handles
    │   ├── users/                  User entity
    │   ├── migrations/             TypeORM migrations
    │   ├── seeds/                  Permission, grant and demo user seeders
    │   └── utils/                  Error filter, request logging, shared DTOs and messages
    ├── worker/                     Background job processors (BullMQ); runs in the worker container
    ├── test/                       End-to-end tests and the test database helper
    └── .env.example                Template for my-app/.env
```

Each feature module keeps its entities in `entities/` and its DTOs and Zod schemas in `dto/`. The API only queues jobs; processors live in `worker/`, and `src/` never imports from `worker/`.

## Troubleshooting

- **`Docker is not running`**: start Docker Desktop, then run the script again.
- **`Env file not found`**: create it with `cp my-app/.env.example my-app/.env`.
- **The app exits at boot with a validation error**: a variable in `my-app/.env` is missing or malformed, usually `JWT_SECRET` shorter than 32 characters. The error names the variable.
- **`The app container is not running`** from `app-cli.sh`: start the containers first with `bash start-docker.sh`.
- **`relation "users" does not exist`**: the migrations have not run; run `bash app-cli.sh yarn migration:run`.
- **`Set SEED_USER_PASSWORD in .env before seeding`**: set it in `my-app/.env`, then restart so the container picks it up.
- **A port is already in use**: change `PORT`, `DB_PORT`, `REDIS_PORT`, `REDIS_UI_PORT`, `MAILPIT_SMTP_PORT` or `MAILPIT_UI_PORT` in `my-app/.env`. These change the port on your machine only; inside Docker the app still reaches PostgreSQL at `postgres:5432` and Redis at `redis:6379`.
- **Emails do not show up in Mailpit**: check `docker compose --env-file my-app/.env logs -f worker` and the failed jobs in RedisInsight.
- **Changed the database user or password**: PostgreSQL only applies them when its data volume is first created. Reset it with `docker compose --env-file my-app/.env down -v` (this deletes the local database), then start again.
