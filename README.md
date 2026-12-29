# SprintBoard

SprintBoard is a Jira-inspired project management platform built as a personal full-stack engineering and portfolio project. It is designed to support workspace-based collaboration, project planning, work item tracking, and sprint management through incremental feature delivery.

## Project status

**Current phase:** R0 — Engineering Bootstrap  
**Completed work package:** R0-01 — Repository Bootstrap (DONE)

**Current work package:** R0-02 — Engineering Tooling (IN PROGRESS, 7/10 DONE)

ET-01 through ET-07 are DONE. ET-06 — TypeScript & Code Quality received final sign-off on 25/12/2026 and ET-07 — Docker & Docker Compose on 28/12/2026. ET-08 — Testing Infrastructure is IN PROGRESS. ET-08.1 is ACCEPTED and ET-08.2 awaits review. ET-09 and ET-10 are pending. R0 remains open and R1 has not started.

The approved product scope covers 22 modules and 170 features (F001–F170). This is the planned scope, not a list of implemented features.

| Area | Current status |
| --- | --- |
| Frontend | React/Vite/Tailwind scaffold; development server, build and lint verified |
| Backend | NestJS/ESM foundation with environment validation, global request validation, exception handling, structured logging and Swagger/OpenAPI |
| Monorepo | npm Workspaces and root scripts configured; combined development startup verified during R0-01 |
| Database | Existing MiniJira physical schema deployed and structurally verified; Document 06 v1.0 approved |
| Prisma | Database First and migration baseline design approved; runtime integration and baseline execution not yet completed |
| Business features | Not implemented in this bootstrap |
| CI/CD | Planned; not yet verified or claimed as operational |

The current UI and API responses are bootstrap smoke checks, not production features.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS v4 |
| Backend | NestJS, TypeScript, ES Modules (ESM), Express, REST API |
| Database (approved design) | PostgreSQL, Prisma ORM (7.x stable target; exact version to be verified and pinned) |
| Architecture | Modular Monolith, npm Workspaces |
| Testing | Vitest (API and Web), Supertest (API E2E), React static rendering (Web) |
| Code quality | ESLint (frontend), Oxlint (backend), Prettier (backend) |
| Development tooling | Concurrently |
| API documentation / planned authentication | Swagger/OpenAPI foundation implemented; JWT authentication not implemented |
| Local build runtime | Docker, Docker Compose, Node.js 24 Debian slim (API), Nginx (Web) |
| Planned infrastructure | GitHub Actions |

Dependency versions are managed by the workspace `package.json` files and the root `package-lock.json`.

## Repository structure

```text
SprintBoard/
├── .agents/
│   └── skills/                 # Repository-level NestJS agent skills
├── apps/
│   ├── web/                    # React + Vite application
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   └── App.tsx
│   │   │   ├── index.css
│   │   │   └── main.tsx
│   │   └── package.json
│   └── api/                    # NestJS application
│       ├── src/
│       │   ├── app.controller.spec.ts
│       │   ├── app.controller.ts
│       │   ├── app.module.ts
│       │   ├── app.service.ts
│       │   └── main.ts
│       ├── test/
│       ├── AGENTS.md
│       └── package.json
├── .gitignore
├── AGENTS.md
├── package.json
├── package-lock.json
└── README.md
```

This is a simplified view of the current bootstrap. Configuration files and optional or empty directories are omitted.

### Architecture conventions

The frontend follows a feature-based structure. Add `src/features/`, `src/components/`, and `src/lib/` when they have a concrete purpose.

The backend follows a domain/module-based Modular Monolith. Add `src/config/`, `src/common/`, `src/infrastructure/`, and `src/modules/` incrementally. Prisma schema and migrations will reside in `apps/api/prisma/` when introduced.

The approved backend data access flow is:

```text
Controller -> Service -> Repository -> PrismaService -> PostgreSQL
```

Controllers handle HTTP boundaries, services enforce business rules and authorization, repositories encapsulate data access, and PrismaService provides shared database connectivity. Controllers and services must not query Prisma directly. Do not create empty domain modules or repositories solely to match the long-term architecture.

## Getting started

### Prerequisites

The following versions were used during the local Windows bootstrap:

- Node.js 24.22.3 (Node.js 24 LTS)
- npm 11.19.1
- Git

Docker, Docker Compose and PostgreSQL are part of the approved engineering stack, but are not required to run the current scaffold or its starter tests. No database credentials are needed for this bootstrap.

### Install dependencies

After obtaining a local copy of the repository, open a terminal at the repository root:

```bash
npm ci
```

Use the root lockfile for reproducible installations. Use `npm install` when intentionally adding or updating dependencies. Do not maintain independent lockfiles for the two applications.

To check that both workspaces are recognized:

```bash
npm ls --workspaces --depth=0
```

### Development

Start both applications from the root:

```bash
npm run dev
```

Or start them independently in separate terminals:

```bash
npm run dev:web
npm run dev:api
```

| Application | Default local URL | Expected bootstrap response |
| --- | --- | --- |
| Web | http://localhost:5173 | SprintBoard test UI |
| API | http://localhost:3000 | `Hello World!` |

Use the actual URL printed by each server if its port differs. Press `Ctrl+C` to stop a running development server.

### Build and run compiled backend

```bash
npm run build
npm run start
```

The build command compiles both workspaces. The start command runs the compiled NestJS backend only; it does not host the frontend or constitute a production deployment. The frontend build output is located at `apps/web/dist/`.

### Run both applications with Docker Compose

Use `npm run dev` for native development with live reload. For a production-like local run, use Docker Desktop in Linux container mode or Docker Engine on Linux with the Compose CLI. Run the following commands from the repository root. Compose builds both images and starts the API and Web independently on the project's default network. Local PostgreSQL requires separate approval.

```bash
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Use `docker compose up --build` to follow startup in the foreground. On Compose versions supporting `--wait`, use `docker compose up --build -d --wait` to wait for both services to become healthy.

| Service | Local URL | Container port | Host port override |
| --- | --- | --- | --- |
| API | http://127.0.0.1:3000/ | 3000 | `API_HOST_PORT` |
| Web | http://127.0.0.1:5173/ | 8080 | `WEB_HOST_PORT` |

Both ports bind to loopback. If native or standalone services occupy a port, set the corresponding variable in your shell before running Compose. For example, in PowerShell set `$env:API_HOST_PORT = "3001"` and `$env:WEB_HOST_PORT = "5174"`. Use the new host ports in your browser. Close that shell to discard the overrides.

The API runs with `NODE_ENV=production` and `PORT=3000`. Swagger stays disabled. Each container checks its own `GET /` using Node.js fetch (API, HTTP 200) or BusyBox wget (Web). Checks run every 15 seconds after startup with a 5-second timeout, a 10-second startup grace period and 3 retries. Expect periodic requests in the logs.

```bash
docker compose logs -f
docker compose logs -f api
docker compose logs -f web
```

Press `Ctrl+C` to leave a log stream. Run `docker compose up --build -d` again after source or build changes. A restart reuses the existing containers.

| Command | Effect on this Compose project |
| --- | --- |
| `docker compose restart` | Restart the services with their existing configuration |
| `docker compose stop` | Stop both containers and keep them for later |
| `docker compose start` | Start previously stopped containers |
| `docker compose down` | Remove the project containers and default network, keeping the images |

### Run the built applications with Docker

Keep using `npm run dev` for native development with live reload. For a local check of the compiled applications, use Docker Engine in Linux container mode. Run each pair of commands independently from the repository root. Both builds run `npm ci` against the root lockfile inside Docker. No host installation of dependencies or database is required.

```bash
docker build -f apps/api/Dockerfile -t sprintboard-api:et-07.1 .
docker run -d --name sprintboard-api -p 127.0.0.1:3000:3000 sprintboard-api:et-07.1

docker build -f apps/web/Dockerfile -t sprintboard-web:et-07.1 .
docker run -d --name sprintboard-web -p 127.0.0.1:5173:8080 sprintboard-web:et-07.1
```

- Open http://127.0.0.1:3000/ to check for `Hello World!`. The API defaults to `NODE_ENV=production` and `PORT=3000`. Swagger is disabled.
- Open http://127.0.0.1:5173/ to check the UI. Nginx serves the Vite build on container port 8080. Both runtimes use non-root users.
- If a host port is busy, change only the host port in `-p`, for example `127.0.0.1:5174:8080`. Rebuild and recreate the relevant container after source changes.

Stop and remove only the containers you created above. This keeps the images for reuse.

```bash
docker stop sprintboard-api
docker rm sprintboard-api
docker stop sprintboard-web
docker rm sprintboard-web
```

These standalone containers are managed separately from Compose. Use different host ports if running both workflows at once.

## Root scripts

Run these commands from the repository root.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the web and API development servers concurrently |
| `npm run dev:web` | Start the Vite development server |
| `npm run dev:api` | Start NestJS in watch mode |
| `npm run build` | Build both workspaces |
| `npm run build:web` | Build the frontend |
| `npm run build:api` | Build the backend |
| `npm run start` | Start the compiled backend after building it |
| `npm run lint` | Lint both workspaces |
| `npm run lint:web` | Run frontend ESLint |
| `npm run lint:api` | Run backend Oxlint |
| `npm run typecheck` | Typecheck both workspaces without emitting JavaScript or declarations |
| `npm run typecheck:web` | Typecheck React application and Vite configuration through the existing project references |
| `npm run typecheck:api` | Typecheck backend source, unit/E2E tests and both Vitest configuration files |
| `npm run test` | Run API unit tests, then Web tests |
| `npm run test:api` | Run API unit tests only |
| `npm run test:web` | Run Web tests only |
| `npm run test:e2e` | Run backend E2E tests |
| `npm run test:cov` | Run API unit tests with V8 coverage and global thresholds |
| `npm run test:cov:web` | Run Web tests with V8 coverage |
| `npm run test:all` | Run API unit tests, Web tests and API E2E tests in order |
| `npm run format` | Format backend source, tests and Vitest configuration files with Prettier (writes files) |
| `npm run format:check` | Check the same backend formatting scope without modifying files |

Combined commands stop on the first failure. PostgreSQL integration testing on an isolated database remains DESIGN ONLY.

## Testing and validation

Run the following quality checks from the root:

```bash
npm run typecheck
npm run build
npm run lint
npm run format:check
npm run test:all
```

Under `apps/api`, place unit tests beside their source (`src/**/*.spec.ts`) and E2E tests in `test/**/*.e2e-spec.ts`. Reserve `test/integration/**/*.integration-spec.ts` for future integration tests. Mock repositories and external services in unit tests.

Both suites start with `NODE_ENV=test` and `PORT=3000`. Vite and NestJS skip local environment files. Test database isolation is DESIGN ONLY. These settings do not guard database connections. Never use MiniJira for automated tests.

API unit coverage includes unimported TypeScript under `src/` except bootstrap, unit specs and declarations. E2E execution does not contribute. See the terminal summary and HTML/LCOV reports in `apps/api/coverage/`. Global minimums are 75% statements, 90% branches, 65% functions and 75% lines.

Under `apps/web`, Vitest runs `src/**/*.test.{ts,tsx}` in Node with local environment files disabled. The [static rendering smoke test](apps/web/src/app/App.test.tsx) checks the SprintBoard heading inside the main content. Browser mounting, styles, accessibility, interactions, routing and API integration remain outside its scope. React Testing Library and DOM testing are future work.

Web coverage includes TypeScript and TSX under `src/` except browser bootstrap, tests and declarations. It produces terminal, HTML and LCOV reports in the Web workspace (`apps/web/coverage/` for files) without a threshold. For full checks with coverage, replace `test:all` with `test:cov`, `test:cov:web` and `test:e2e` to run each suite once.

Backend tests cover the scaffold, environment validation, request validation, exception handling, request IDs, structured logging and Swagger exposure/contracts. ET-05 evidence records 175 unit and 98 E2E tests; coverage was 100% on the five files measured by the unit suite, not the entire backend. Run the suites affected by a change; avoid repeating the unit suite through both `test` and `test:cov` when one run is sufficient. Passing foundation checks does not establish that business features, database constraints, concurrency behavior, recovery, or deployment have been tested.

Both lint commands reject errors and warnings. Backend lint includes source, tests and both Vitest configurations. Frontend ESLint separates browser application globals from Node tooling globals. TypeScript suppression directives must follow AGENTS.md: `@ts-ignore` and `@ts-nocheck` are prohibited; `@ts-expect-error` requires a description and a justified negative type test or an explicitly approved exception. A description alone does not grant approval.

API TypeScript retains NodeNext, ESM, decorator metadata, strict mode and the existing `strictPropertyInitialization: false` setting for DTOs. Frontend App/Node projects explicitly enable strict mode. Advanced strictness flags and typed frontend ESLint have not been added in ET-06.

### API documentation

In development and test environments, Swagger UI is available at `/api/docs` and OpenAPI JSON at `/api/docs-json`. The document uses OpenAPI 3.0.x and version `0.1.0`. YAML is not exposed. Production does not mount Swagger UI, JSON or assets. The bearer JWT scheme documents future authenticated endpoints; it does not implement authentication or impose global security requirements.

When database-dependent tests are introduced, verify the target environment first and use an isolated test database. Never use the protected MiniJira database for automated tests.

## Database safety

The existing `MiniJira` PostgreSQL database is protected. Its physical schema was deployed using D06 Patch v0.7 and structurally verified (postflight 11/11 PASS). The approved baseline is documented in Document 06 v1.0: seven business schemas, 95 tables, 252 foreign keys, 11 user triggers, and 173 SQL-only rules. These are baseline inventory figures, not permanent limits on approved future evolution.

The approved strategy is Database First. Prisma and DBML must reflect the approved physical schema, including SQL-specific constraints and behavior.

- Do not connect to MiniJira or execute database operations without the required explicit authorization.
- Never run `prisma migrate reset`, `prisma migrate dev`, or `prisma db push` against MiniJira.
- Never recreate MiniJira or rerun historical D06 deployment SQL.
- Validate the migration baseline on an isolated database before any registration on MiniJira.
- Obtain separate approval before writing baseline metadata to `_prisma_migrations` or applying an approved schema migration to MiniJira.
- Do not commit real environment files, credentials, or database backups.

See the root `AGENTS.md`, Document 06 and Document 06D for the full safety and approval rules. No database setup or migration command is required to run the current application scaffold.

Prisma remains DESIGN ONLY. R0 completion is subject to DEC-02A, including isolated baseline validation and separately authorized registration on MiniJira; completing engineering tooling alone does not close R0.

## Project documentation

The approved project documents are the source of truth for product scope, roadmap, architecture, domain rules, database design, and migration policy. The [root AGENTS.md](AGENTS.md) contains the document index and access links. Access to private Google Docs may require permission from the project owner.

`Approved` means a design or decision has been accepted. `Implemented` and `Tested` require separate evidence. Do not interpret the approved product scope or database deployment as proof that application features are complete.

## AI-assisted development

Codex is used as a development aid. Repository instructions and official NestJS skills are maintained at:

- [Root AGENTS.md](AGENTS.md) — project-wide rules.
- [Backend AGENTS.md](apps/api/AGENTS.md) — backend-specific rules.
- `.agents/skills/` — official NestJS agent skills.

Framework documentation and skills are technical references. They must not override approved project decisions or database safety rules.

## Development workflow

1. Review the relevant approved documents and feature scope.
2. Make small, focused changes following the approved architecture.
3. Add or update relevant tests and run validation in the affected workspace.
4. Review the diff, report results and obtain any required approvals.
5. Commit and push only authorized changes.

Keep `package-lock.json` under version control. Do not commit dependencies, build outputs, coverage reports, secrets, or local database backups.

## Environment Configuration

Environment variables are managed separately for each workspace.

### Backend — `apps/api/.env`

| Variable | Default value | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | Application environment: development, test, or production. |
| `PORT` | `3000` | Backend HTTP port. |

### Frontend — `apps/web/.env`

| Variable | Local value | Description |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:3000` | Backend API base URL. |

Create local `.env` files manually when needed. This project documents its environment variables in README.md instead of maintaining `.env.example` files.

Never commit actual environment files or credentials. Variables prefixed with `VITE_` must not contain secrets.

Docker builds exclude local environment files. The current UI does not consume `VITE_API_BASE_URL`. Vite embeds public settings at build time, so use a browser-accessible URL when integrating the API. Runtime variables passed to Nginx cannot change the compiled bundle.
