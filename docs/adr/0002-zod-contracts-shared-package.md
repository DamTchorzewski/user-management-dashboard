# One Zod schema per contract, shared by the API, OpenAPI and the web app

Status: accepted
Date: 2026-12-14

## Context

The old API validated with Joi and express-validator at the same time, and the page had no types at all. A request
shape was written in three places (validator, docs, client) and they drifted.

## Decision

- Every request and response body, query string and enum is a Zod 4 schema in `packages/schemas`.
- The API wraps them with `nestjs-zod` (`createZodDto`): the global `ZodValidationPipe` validates input, the
  `ZodSerializerInterceptor` strips responses to the schema, and `@nestjs/swagger` with the `nestjs-zod` patch
  produces the OpenAPI document at `/api/docs` (JSON at `/api/docs-json`).
- The web app imports the same schemas for form validation and `z.infer` types; no generated client is committed.
- A test in the API compares the generated OpenAPI document with a committed snapshot, so a contract change is
  visible in the diff.

## Consequences

- One edit changes validation, documentation and types together.
- The schemas package must stay free of server-only code (no Node imports), so the browser bundle can use it.

## Alternatives considered

- **class-validator DTOs**: the Nest default, but classes cannot be shared with the browser without decorators and
  reflect-metadata, and the types are declared twice.
- **OpenAPI first with a generated client**: strong for public APIs, but two sources (YAML and code) for a project
  where one team owns both sides.
- **tRPC / ts-rest**: typed end to end, but the REST API and its OpenAPI document are part of the product.
