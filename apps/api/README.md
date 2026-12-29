<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

SprintBoard backend uses NestJS, TypeScript, ESM and the Express adapter. The current foundation includes environment validation, request validation, exception handling, structured logging and Swagger/OpenAPI. The approved product scope remains 22 modules and 170 planned features. Business feature implementation has not started.

R0-02 — Engineering Tooling is IN PROGRESS (7/10 DONE). ET-01 through ET-07 are DONE. ET-06 received final sign-off on 25/12/2026 and ET-07 on 28/12/2026. ET-08 — Testing Infrastructure is IN PROGRESS. ET-08.1 is ACCEPTED and ET-08.2 awaits review. ET-09 and ET-10 are pending. R0 remains open and R1 has not started.

## Project setup

Install dependencies from the repository root using `npm ci` and the single root lockfile. See the [root README](../../README.md) for environment variables and workspace commands. No database setup is needed for the current foundation.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run the compiled API with Docker

Use `npm run dev` at the repository root for native development. To check the production build with Linux containers, run these commands from the same root.

```bash
docker build -f apps/api/Dockerfile -t sprintboard-api:et-07.1 .
docker run -d --name sprintboard-api -p 127.0.0.1:3000:3000 sprintboard-api:et-07.1
curl http://127.0.0.1:3000/
```

The build uses the root lockfile and a separate production dependency install for the API workspace. Node.js 24 runs `node dist/main.js` as the unprivileged `node` user with `NODE_ENV=production` and `PORT=3000`. Use `GET /` for the HTTP health check. Expect `Hello World!` and no Swagger routes. No local environment file or database is needed.

After checking the response, remove only the container created above and retain the image.

```bash
docker stop sprintboard-api
docker rm sprintboard-api
```

## Run the API and Web with Docker Compose

For both local production-like builds, use Docker Desktop or Docker Engine with Linux containers and the Compose CLI. Stop your standalone containers first if they occupy the default ports, or set `API_HOST_PORT` and `WEB_HOST_PORT` in your shell. Run from the repository root.

```bash
docker compose config --quiet
docker compose up --build -d
docker compose ps
docker compose logs -f api
```

The API at http://127.0.0.1:3000/ keeps `NODE_ENV=production` and internal `PORT=3000` even when the host port changes. Swagger is disabled. Node.js fetch checks for HTTP 200 on `GET /`. Nginx serves http://127.0.0.1:5173/ from port 8080 and wget checks its root page. Local PostgreSQL requires separate approval.

Press `Ctrl+C` to leave the logs. Repeat `docker compose up --build -d` after source changes. Use `docker compose stop` to pause work or `docker compose down` to remove both containers and their network. See the [root Compose guide](../../README.md#run-both-applications-with-docker-compose) for port overrides, health timing and lifecycle commands.

## Run tests

The backend uses Vitest and Supertest. Tests cover the scaffold, environment validation, request validation, exception handling, request IDs, JSON logs and Swagger exposure/contracts. ET-05 evidence records 175 unit and 98 E2E tests; the 100% unit coverage applies to five measured files, not the entire backend. Run affected suites and avoid duplicating unit runs through both `test` and `test:cov`.

```bash
# unit tests from apps/api (use npm run test:api from the root)
$ npm run test

# e2e tests
$ npm run test:e2e

# unit coverage (use instead of npm run test)
$ npm run test:cov
```

- Place unit tests beside their implementation in `src/**/*.spec.ts`. Mock repositories and external services.
- Use `test/**/*.e2e-spec.ts` for Supertest suites. Keep fixtures under `test/`. Reserve `test/integration/**/*.integration-spec.ts` for future integration tests.
- Both Vitest configurations disable Vite environment files and set `NODE_ENV=test`, `PORT=3000` and the runner flag `SPRINTBOARD_AUTOMATED_TEST=true` before imports. The flag tells NestJS to ignore `.env` even when tests simulate development or production. Leave it unset during normal startup. Restore overrides after each test or suite.
- Test database isolation is DESIGN ONLY. Environment settings do not prevent database connections. Never use MiniJira for automated tests.

Only `test:cov` requests V8 coverage. It measures `src/**/*.ts`, including unimported files, except `src/main.ts` (verified separately at startup), unit specs and declarations. E2E tests run separately and do not contribute to unit metrics. Read the text summary in the terminal or open `coverage/index.html` and `coverage/lcov.info` under `apps/api`. Global minimums are 75% statements, 90% branches, 65% functions and 75% lines. At the repository root, `npm run test` also runs Web tests and `npm run test:all` adds API E2E tests.

## Quality checks

Run from `apps/api`, or use the corresponding root workspace aliases:

```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
```

Typecheck covers production source, unit tests, E2E tests and both Vitest configuration files without emitting JavaScript or declarations. Oxlint uses type information and rejects errors and warnings over the same source/test/configuration scope. Validation commands do not fix files automatically.

`npm run format` writes formatting changes; `npm run format:check` checks without writing. Both target `src/**/*.ts`, `test/**/*.ts` and `vitest.config*.ts`.

TypeScript retains NodeNext, ESM, decorator metadata, strict mode, `skipLibCheck` and the existing `strictPropertyInitialization: false` setting for DTOs. Keep runtime imports for injected classes and DTO decorator metadata. Do not use unsafe assertions or suppression comments to bypass checking. `@ts-ignore` and `@ts-nocheck` are prohibited. `@ts-expect-error` requires a description and a justified negative type test or an explicitly approved exception; the description alone is not authorization.

## API documentation

Development/test expose Swagger UI at `/api/docs` and OpenAPI JSON at `/api/docs-json`, using OpenAPI 3.0.x and document version `0.1.0`. Production does not mount documentation routes or assets; YAML is not exposed. The JWT bearer scheme is documentation only, with no global security requirement or implemented authentication.

The public `GET /` returns HTTP 200, `Hello World!`, `text/plain; charset=utf-8` and an `x-request-id` UUID v4. The error contract retains `statusCode`, `code`, `message`, `timestamp` and `requestId`; user-facing messages are Vietnamese and field names/error codes remain English.

## Deployment and observability

Deployment requires separate project-owner authorization. Mau tooling and its deployment script were removed during ET-05; do not reinstall them or run deployment commands as part of local quality checks. NestJS Observe is not approved for SprintBoard: do not install, link or configure it, or send external telemetry. Follow the project logging conventions and the [backend agent instructions](AGENTS.md).

Prisma remains DESIGN ONLY. MiniJira is protected and must not be accessed without separate authorization. R0 completion is subject to DEC-02A: validate the baseline on an isolated database and obtain separate approval before registering it on MiniJira. Engineering-tooling completion does not satisfy those database gates.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
