# Spec: Movie API (Aetna take-home)

Status: draft for review · Author: Davin Harding · 2026-12-10

## 1. What we are building

A read-only REST API in **TypeScript on Express**, sitting over two SQLite databases that ship with the repo (`db/movies.db`, `db/ratings.db`). It covers all four README stories: list all movies, movie details, movies by year, and movies by genre.

The reviewers said they care about **quality over quantity, clear architecture and design decisions, and comments that explain the code**. They will also ask about the choices made and how the design holds up when constraints change. Two things follow from that and drive most decisions here:

1. **Every layer has one job and is swappable.** Routes, controllers, services and repositories are separate, wired together in one composition root with constructor injection. Ratings live behind an interface owned by their own domain module, so moving ratings to a separate microservice later changes one file.
2. **The code explains itself to a reader.** Every file opens with a short header comment saying what it is responsible for and why it exists. Comments explain decisions and data quirks ("why"), not syntax ("what"). The README reads like a PR description.

What the hiring manager said about the team's stack: Node + TypeScript, Express (not Nest), microservices organized by domain, AWS, CloudWatch and New Relic. Zod, pino and Supertest are our own choices, not things the team named.

## 2. Decisions already made

Locked. The builder does not reopen these; the reviewer (Davin) can overturn any of them.

| #   | Decision                                                                                                                                                                                               | Reason                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | TypeScript (strict), Node 24 LTS, Express 5                                                                                                                                                            | Team's stack. Express 5 forwards rejected promises from async handlers to the error middleware, so no `asyncHandler` wrapper is needed.                                                                                                                            |
| D2  | Layered and domain-organized: `routes → controller → service → repository`, under `src/modules/<domain>/`                                                                                              | Each layer is testable alone; new endpoints are a route + controller method + service method. Mirrors the team's domain-driven microservices.                                                                                                                      |
| D3  | Manual constructor injection, wired in one composition root (`src/container.ts`). No DI framework.                                                                                                     | Shows the pattern without magic. Tests swap in fakes by passing different objects.                                                                                                                                                                                 |
| D4  | Repository interfaces return `Promise`s even though `better-sqlite3` is synchronous                                                                                                                    | The service layer does not change if a repository moves to Postgres or an HTTP client. Costs nothing measurable.                                                                                                                                                   |
| D5  | `better-sqlite3`, both DBs opened **read-only** (`readonly: true, fileMustExist: true`)                                                                                                                | Mature and fast. Read-only enforces at the driver level that the API cannot write. `fileMustExist` makes a bad path fail at startup, not on the first request.                                                                                                     |
| D6  | Two DB connections, two repositories. Ratings are fetched by the service, **not** via SQL `ATTACH` + `JOIN`                                                                                            | The two DBs are separate domains. Composing them in the service keeps the boundary that a real ratings microservice would have. Only the details endpoint needs ratings, and that is one extra query, a full scan of 100k rows with no index (<5 ms measured).     |
| D7  | URL design: versioned prefix `/api/v1`, collection plus sub-collections: `/movies`, `/movies/year/:year`, `/movies/genre/:genre`, `/movies/:imdbId`                                                    | Each story maps to one obvious route, so reviewers can find it. `/api/v1` leaves room for breaking changes later.                                                                                                                                                  |
| D8  | Movies are addressed by **IMDb id** (`tt0113101`), not the internal `movieId`                                                                                                                          | IMDb id is the public, stable identifier and is in every story's column list. It is unique in the data apart from 17 rows with an empty IMDb id (see Data notes).                                                                                                  |
| D9  | Zod validates `req.params` / `req.query` and the environment config                                                                                                                                    | One schema per input, with typed output. Invalid input becomes a consistent 400.                                                                                                                                                                                   |
| D10 | Pagination: 1-based `page` query param, fixed page size **50**, envelope `{ data, pagination: { page, pageSize, totalItems, totalPages } }`                                                            | The stories fix the page size at 50. Totals let a client build pagers. A page past the end returns `200` with an empty `data` array.                                                                                                                               |
| D11 | Budget is returned as a formatted US-dollar string with no cents: `"$4,000,000"`. The source value is kept, so `0` becomes `"$0"`.                                                                     | Meets "budget is displayed in dollars". TMDB uses `0` for "unknown" (80% of rows); we do not reinterpret source data silently. The README documents this, and the alternative (return `null`) is noted.                                                            |
| D12 | Empty strings in source columns (`releaseDate`, `overview`, `runtime`, `language`) are returned as `null`                                                                                              | `""` and "missing" mean the same thing here. `null` is honest and easy for clients to check.                                                                                                                                                                       |
| D13 | `genres` and `productionCompanies` are returned as `string[]` of names                                                                                                                                 | Clients want names, not TMDB's `{id, name}` objects.                                                                                                                                                                                                               |
| D14 | Year filter uses a range (`releaseDate >= 'YYYY-01-01' AND < 'YYYY+1-01-01'`), not `substr()`                                                                                                          | Same result, and it can use an index if one is ever added. ISO dates sort as strings.                                                                                                                                                                              |
| D15 | Genre match is exact on the genre name, case-insensitive, via SQLite `json_each`                                                                                                                       | `drama`, `Drama` and `DRAMA` all work. Matching on parsed JSON avoids false hits that `LIKE '%Drama%'` would give.                                                                                                                                                 |
| D16 | Sort orders: list-all and genre by `movieId ASC`; year by `releaseDate` then `movieId`, `ASC` by default, `?order=desc` reverses both                                                                  | The stories only specify the year sort. A unique tie-breaker keeps pagination stable (no row shows up on two pages).                                                                                                                                               |
| D17 | Ratings join on `movieId`, the only key the two DBs share, with `averageRating` rounded to 2 decimals, `null` when there are no ratings                                                                | The README says ratings come from the ratings DB. The ID mismatch this reveals is documented, not hidden (see Data notes).                                                                                                                                         |
| D18 | Logging: `pino` + `pino-http`, JSON to stdout, request id from `X-Request-Id` or a generated UUID, echoed back on the response                                                                         | 12-factor logs; correlates with CloudWatch-style aggregation.                                                                                                                                                                                                      |
| D19 | Tests: **Vitest** as the runner, and Supertest inside Vitest for route tests. Unit tests for pure functions and the service (with fakes); integration tests against the real DBs through `createApp()` | Vitest runs TypeScript and ES modules with no extra setup and uses the same `describe`/`it`/`expect` API as Jest. Supertest is not a separate framework: it sends HTTP requests to the Express app in-process, so route tests need no running server or open port. |
| D20 | The DB files are committed to the repo                                                                                                                                                                 | 31 MB total, under GitHub's limits. `git clone && npm i && npm start` works with no setup.                                                                                                                                                                         |

## 3. Non-goals

- Authentication, authorization and rate limiting. In their environment these belong to the API gateway; noted in the README as next steps.
- Writing data (POST/PUT/DELETE). The DBs are opened read-only.
- Fixing the source data (no new indexes or tables in the provided files).
- Client-chosen page size, free-text search, multi-genre filters, sorting by other columns.
- An OpenAPI spec and Swagger UI. A Postman collection and the README endpoint table cover discovery for this exercise; OpenAPI is listed as a next step.
- Caching layers (Redis, HTTP `Cache-Control`). Measured queries are already <40 ms.

## 4. Ground rules for the implementer

- **Stack:** Node 24 (installed 24.14.1), TypeScript ~5.x with `strict: true`, ES modules (`"type": "module"`, `module: NodeNext`). Express 5, better-sqlite3, zod, pino, pino-http, helmet. Dev: tsx, vitest, supertest, @types/supertest, eslint (typescript-eslint flat config), prettier, pino-pretty.
- **Scripts:** `dev` (tsx watch), `build` (tsc), `start` (node dist/server.js), `test`, `test:watch`, `lint`, `typecheck`, `format`.
- **Comments:** every source file starts with a 2–4 line header saying what it is responsible for. Public functions and classes get a JSDoc line. Data quirks and decisions are commented where they are handled, with the decision ID when helpful (e.g. `// D11: keep source value; 0 means "unknown" in TMDB`). No comments that restate the code.
- **SQL:** parameterized statements only (`?` placeholders), never string interpolation of input. Prepare statements once, in the repository constructor.
- **No `any`.** DB rows get explicit row types; mapping to API shapes happens in one mapper.
- **Commits:** small, one logical change each, conventional style (`feat(movies): …`). Order in §13. Do not push or create the GitHub repo without Davin's explicit go-ahead.
- **Gates that must pass before handoff:** `npm run lint`, `npm run typecheck`, `npm test` (all green), `npm run build` succeeds, and every route in §5 was hit against the running server.

## 5. Routes, files, interfaces

### 5.1 File layout

```
aetna-interview-movie-services/
├─ db/                          # provided SQLite files (committed, opened read-only)
├─ docs/
│  ├─ specs/movie-api.md        # this spec
│  ├─ verification.md           # results of walking every UP/FM row against the running build
│  └─ screenshots/              # Postman screenshots for the README
├─ postman/movie-api.postman_collection.json
├─ src/
│  ├─ server.ts                 # entrypoint: load config, build container + app, listen, graceful shutdown
│  ├─ app.ts                    # createApp(deps): middleware order, mounts routers, 404 + error handlers
│  ├─ container.ts              # composition root: open DBs, build repos → services → controllers
│  ├─ config/
│  │  └─ env.ts                 # zod-validated environment (12-factor), defaults for local dev
│  ├─ shared/
│  │  ├─ db/sqlite.ts           # openReadOnlyDatabase(path): one place for driver options
│  │  ├─ errors/app-error.ts    # AppError base + NotFoundError, ValidationError
│  │  ├─ http/error-handler.ts  # notFoundHandler + errorHandler → error envelope
│  │  ├─ http/validate.ts       # parseOrThrow(schema, input) → typed value or ValidationError
│  │  ├─ http/pagination.ts     # PAGE_SIZE, pageSchema, toPageRequest(), buildPage()
│  │  ├─ logging/logger.ts      # pino instance + pino-http middleware with request ids
│  │  └─ format/
│  │     ├─ currency.ts         # formatUsd(amount)
│  │     └─ named-list.ts       # parseNamedList(raw): TMDB JSON list → string[] (tolerant)
│  └─ modules/
│     ├─ movies/
│     │  ├─ movies.types.ts     # MovieSummaryRow + MovieDetailsRow (DB), MovieSummary + MovieDetails (API), SORT_ORDERS
│     │  ├─ movies.repository.ts# MoviesRepository interface + SqliteMoviesRepository
│     │  ├─ movies.mapper.ts    # toMovieSummary(row), toMovieDetails(row, rating)
│     │  ├─ movies.service.ts   # MoviesService: list, listByYear, listByGenre, getDetails
│     │  ├─ movies.schemas.ts   # zod: imdbId param, year param, genre param, order query
│     │  ├─ movies.controller.ts# HTTP ↔ service: validate, call, send JSON
│     │  └─ movies.routes.ts    # createMoviesRouter(controller): the URL table
│     ├─ ratings/
│     │  └─ ratings.repository.ts # RatingsRepository interface (all movies depends on) + SqliteRatingsRepository
│     └─ health/
│        └─ health.routes.ts    # GET /health: runs each repository's ping()
├─ tests/
│  ├─ unit/…                    # mirrors src/ for pure functions + service with fakes
│  ├─ integration/…             # Supertest against createApp() with the real DBs
│  └─ helpers/                  # fakes for repositories, test app builder
├─ .env.example  .gitignore  .editorconfig  .nvmrc
├─ .github/workflows/ci.yml     # lint, typecheck, test on push/PR
├─ eslint.config.js  .prettierrc  tsconfig.json  tsconfig.build.json  vitest.config.ts
└─ README.md                    # written like a PR description (see §14)
```

### 5.2 Key interfaces

```ts
// modules/movies/movies.types.ts (rows are exactly what SQLite returns)
export interface MovieSummaryRow {
  imdbId: string; // '' in 17 rows
  title: string;
  genres: string | null; // JSON text
  releaseDate: string | null;
  budget: number | null;
}
export interface MovieDetailsRow extends MovieSummaryRow {
  movieId: number;
  overview: string | null;
  productionCompanies: string | null; // JSON text, malformed in 483 rows
  runtime: number | string | null; // 257 rows store '' (text)
  language: string | null;
}
export const SORT_ORDERS = ['asc', 'desc'] as const; // also used by the zod schema
export type SortOrder = (typeof SORT_ORDERS)[number];

// shared/http/pagination.ts
export interface PageRequest {
  page: number; // 1-based
  limit: number;
  offset: number;
}
export interface PageResult<T> {
  items: T[];
  totalItems: number;
}

// modules/movies/movies.repository.ts
export interface MoviesRepository {
  findAll(p: PageRequest): Promise<PageResult<MovieSummaryRow>>;
  findByYear(year: number, order: SortOrder, p: PageRequest): Promise<PageResult<MovieSummaryRow>>;
  findByGenre(genre: string, p: PageRequest): Promise<PageResult<MovieSummaryRow>>;
  findByImdbId(imdbId: string): Promise<MovieDetailsRow | undefined>;
  ping(): Promise<void>; // reads the movies table; used by /health
}

// modules/ratings/ratings.repository.ts
export interface RatingsRepository {
  /** Mean rating for a movie, or null when it has no ratings. */
  getAverageRating(movieId: number): Promise<number | null>;
  ping(): Promise<void>; // reads the ratings table; used by /health
}

// modules/movies/movies.service.ts
export class MoviesService {
  constructor(
    private movies: MoviesRepository,
    private ratings: RatingsRepository,
  ) {}
  list(page: number): Promise<Paginated<MovieSummary>>;
  listByYear(year: number, order: SortOrder, page: number): Promise<Paginated<MovieSummary>>;
  listByGenre(genre: string, page: number): Promise<Paginated<MovieSummary>>;
  getDetails(imdbId: string): Promise<MovieDetails>; // throws NotFoundError
}
```

The list methods share one private helper, so pagination, mapping and envelope building live in one place, and a new filtered list (by language, by company) is one repository method plus one service line.

### 5.3 SQL (prepared once per repository)

```sql
-- list all (D16)
SELECT <cols> FROM movies ORDER BY movieId LIMIT ? OFFSET ?;
SELECT COUNT(*) AS total FROM movies;

-- by year (D14, D16): two statements, one per direction. ORDER BY direction cannot be a bound parameter,
-- so it is chosen from a closed whitelist ('asc' | 'desc'), never interpolated from input.
SELECT <cols> FROM movies WHERE releaseDate >= ? AND releaseDate < ?
  ORDER BY releaseDate ASC, movieId ASC LIMIT ? OFFSET ?;

-- by genre (D15). genres is always valid JSON in this data; the guard keeps json_each from throwing if not.
SELECT <cols> FROM movies m
 WHERE json_valid(m.genres)
   AND EXISTS (SELECT 1 FROM json_each(m.genres) g WHERE lower(g.value ->> 'name') = lower(?))
 ORDER BY m.movieId LIMIT ? OFFSET ?;

-- details
SELECT <cols> FROM movies WHERE imdbId = ? LIMIT 1;

-- ratings (separate DB, D6)
SELECT AVG(rating) AS average FROM ratings WHERE movieId = ?;
```

### 5.4 API contract

Base path `/api/v1`. Every response carries `X-Request-Id`, and every response with a body is `application/json; charset=utf-8`. The one exception is `OPTIONS`, which Express answers itself with an `Allow` header (for example `GET, HEAD`) and a short text body; nothing calls it today, and CORS would replace it if a browser client on another origin is added.

**MovieSummary** (all list endpoints)

```json
{
  "imdbId": "tt0113101",
  "title": "Four Rooms",
  "genres": ["Crime", "Comedy"],
  "releaseDate": "1995-12-09",
  "budget": "$4,000,000"
}
```

**MovieDetails**

```json
{
  "imdbId": "tt0113101",
  "title": "Four Rooms",
  "description": "It's Ted the Bellhop's first night on the job...",
  "releaseDate": "1995-12-09",
  "budget": "$4,000,000",
  "runtime": 98,
  "averageRating": 3.27,
  "genres": ["Crime", "Comedy"],
  "originalLanguage": null,
  "productionCompanies": ["Miramax Films", "A Band Apart"]
}
```

`runtime` is minutes (number or `null`). `averageRating` is `null` for a movie with no ratings, e.g. `tt0105695` (Unforgiven). `averageRating` is a number rounded to 2 decimals, or `null`. `originalLanguage` is `null` for every row in this dataset (the column is empty), and is kept in the contract because the story requires it.

**Paginated envelope**

```json
{
  "data": [/* MovieSummary */],
  "pagination": { "page": 1, "pageSize": 50, "totalItems": 45430, "totalPages": 909 }
}
```

**Error envelope**

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request parameters.",
    "details": [{ "path": "page", "message": "page must be a whole number of 1 or more" }],
    "requestId": "8f1c…"
  }
}
```

| Method + path                     | Query                                            | 200 body                              | Other statuses                    |
| --------------------------------- | ------------------------------------------------ | ------------------------------------- | --------------------------------- |
| `GET /api/v1/movies`              | `page` (int ≥ 1, default 1)                      | Paginated MovieSummary                | 400                               |
| `GET /api/v1/movies/year/:year`   | `page`, `order` (`asc` \| `desc`, default `asc`) | Paginated MovieSummary, chronological | 400                               |
| `GET /api/v1/movies/genre/:genre` | `page`                                           | Paginated MovieSummary                | 400                               |
| `GET /api/v1/movies/:imdbId`      | none                                             | MovieDetails                          | 400, 404                          |
| `GET /health`                     | none                                             | `{ "status": "ok" }`                  | 503 `{ "status": "unavailable" }` |

Router registration order matters: `year/:year` and `genre/:genre` are registered **before** `/:imdbId`.

Input rules (zod, in `movies.schemas.ts` and `pagination.ts`):

| Input                | Rule                                             | Notes                                                                                    |
| -------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `page`               | integer, 1 … 1,000,000, default 1                | Upper bound keeps `OFFSET` a safe integer. Repeated `?page=1&page=2` (array) → 400.      |
| `order`              | `asc` or `desc`, case-insensitive, default `asc` |                                                                                          |
| `:year`              | exactly 4 digits, 1800 … 2100                    | Earliest year in data is 1874. A valid year with no movies → 200, empty data.            |
| `:genre`             | trimmed, 1 … 50 chars                            | Unknown genre → 200, empty data (a filter that matched nothing, not a missing resource). |
| `:imdbId`            | `^tt\d{7,8}$`                                    | All IMDb ids in the data are `tt` + 7 digits; 8 allows newer ids.                        |
| unknown query params | ignored                                          | Zod strips them; being lenient here avoids breaking clients that add tracking params.    |

### 5.5 Configuration (12-factor)

| Env var           | Default                      | Rule                                                    |
| ----------------- | ---------------------------- | ------------------------------------------------------- |
| `PORT`            | `3000`                       | int 1–65535                                             |
| `NODE_ENV`        | `development`                | `development` \| `test` \| `production`                 |
| `LOG_LEVEL`       | `info` (`silent` under test) | pino levels                                             |
| `MOVIES_DB_PATH`  | `./db/movies.db`             | non-empty string; the file must exist (checked on open) |
| `RATINGS_DB_PATH` | `./db/ratings.db`            | same                                                    |

Config is parsed once in `config/env.ts`. Invalid config prints every problem and exits with code 1 before the server listens.

## 6. Behavior

### Request pipeline (order in `app.ts`)

1. `app.disable('x-powered-by')`, `helmet()` (security headers).
2. `pino-http` request logger: assigns the request id, logs one line per response with method, url, status, duration.
3. `GET /health`.
4. `/api/v1/movies` router.
5. `notFoundHandler` → 404 `ROUTE_NOT_FOUND`.
6. `errorHandler`: `AppError` → its status and code; anything else → 500 `INTERNAL_ERROR`, full error logged with the request id, generic message to the client (no stack, no SQL).

No body parser is mounted: every route is `GET`.

### Per endpoint states

| Surface  | States                                                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| List all | page within range → 50 items (last page 30); page past end → `data: []` with true totals; invalid page → 400                                                                         |
| By year  | year with movies → sorted items; year without movies → `data: []`, `totalItems: 0`, `totalPages: 0`; invalid year/order/page → 400                                                   |
| By genre | known genre (any case) → items; unknown genre → empty page; URL-encoded multi-word genres (`Science%20Fiction`) work; invalid → 400                                                  |
| Details  | found with ratings → numeric `averageRating`; found without ratings → `null`; not found → 404; malformed id → 400                                                                    |
| Health   | both DBs answer `SELECT 1` → 200; either throws → 503 and an error log                                                                                                               |
| Process  | bad config or missing DB file → exit 1 with a clear log line; SIGTERM/SIGINT → stop accepting connections, finish in-flight requests, close both DBs, exit 0 (force exit after 10 s) |

## 7. Usage paths

| ID    | Who                      | Entry point                                                                                      | Steps                                                             | Expected outcome                                                                                           |
| ----- | ------------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| UP-01 | API client               | `GET /api/v1/movies`                                                                             | no query                                                          | 200, 50 items, `page: 1`, `totalItems: 45430`, `totalPages: 909`, each item has exactly the 5 summary keys |
| UP-02 | API client               | `GET /api/v1/movies?page=2`                                                                      |                                                                   | 200, the next 50 by `movieId`, no overlap with page 1                                                      |
| UP-03 | API client               | `GET /api/v1/movies?page=909`                                                                    | last page                                                         | 200, 30 items                                                                                              |
| UP-04 | API client               | `GET /api/v1/movies?page=910`                                                                    | past the end                                                      | 200, `data: []`, totals unchanged                                                                          |
| UP-05 | API client               | `GET /api/v1/movies/tt0113101`                                                                   |                                                                   | 200, Four Rooms, `budget: "$4,000,000"`, `runtime: 98`, companies include "Miramax Films"                  |
| UP-06 | API client               | `GET /api/v1/movies/tt0120753`                                                                   | movie with ratings                                                | 200, `averageRating` is a number (4.49 with this data)                                                     |
| UP-07 | API client               | `GET /api/v1/movies/tt0105695`                                                                   | movie with no ratings (confirmed: movieId 33 has no ratings rows) | 200, `averageRating: null`                                                                                 |
| UP-08 | API client               | `GET /api/v1/movies/year/1995`                                                                   | default order                                                     | 200, `totalItems: 598`, every `releaseDate` starts `1995-`, dates non-decreasing                           |
| UP-09 | API client               | `GET /api/v1/movies/year/1995?order=desc`                                                        |                                                                   | 200, same total, dates non-increasing, first item is `tt0114272` "Restoration" (1995-12-29)                |
| UP-10 | API client               | `GET /api/v1/movies/year/1995?order=desc&page=12`                                                | last page of desc                                                 | 200, 48 items (598 − 11×50)                                                                                |
| UP-11 | API client               | `GET /api/v1/movies/genre/Drama`                                                                 |                                                                   | 200, `totalItems: 20243`, every item's `genres` contains "Drama"                                           |
| UP-12 | API client               | `GET /api/v1/movies/genre/science%20fiction`                                                     | lower case, encoded space                                         | 200, `totalItems: 3042`                                                                                    |
| UP-13 | Ops / load balancer      | `GET /health`                                                                                    |                                                                   | 200 `{ "status": "ok" }`                                                                                   |
| UP-14 | Client tracing a request | any route with header `X-Request-Id: abc-123`                                                    |                                                                   | response has `X-Request-Id: abc-123`; the log line carries `req.id: "abc-123"`                             |
| UP-15 | Developer                | `npm ci && npm run dev` on a fresh clone                                                         | no `.env`                                                         | server listens on 3000 with defaults; README examples work                                                 |
| UP-16 | Ops                      | (removed: no Docker image is shipped; `npm ci && npm run build && npm start` is the deploy path) |                                                                   | —                                                                                                          |
| UP-17 | Reviewer                 | import `postman/movie-api.postman_collection.json`                                               | run the collection                                                | every request returns the documented status                                                                |
| UP-18 | Ops                      | send SIGTERM to the running server                                                               |                                                                   | log "shutting down", in-flight request completes, exit code 0                                              |

## 8. Failure modes and seams

| ID    | Seam                      | Trigger                                                                         | Impact if unhandled                                  | Handling                                                                                                                                  | What the client sees                                                                    | How to verify                                         |
| ----- | ------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| FM-01 | Input: page               | `page=0`, `-1`, `1.5`, `abc`, `""`                                              | NaN/negative OFFSET, SQLite error or wrong page      | prevent (zod)                                                                                                                             | 400 `VALIDATION_ERROR`, details name `page`                                             | integration test, each value                          |
| FM-02 | Input: page               | `?page=1&page=2` (Express parses an array)                                      | coercion surprises                                   | prevent                                                                                                                                   | 400                                                                                     | integration test                                      |
| FM-03 | Input: page               | `page=99999999999`                                                              | OFFSET overflows or slow scan                        | prevent (max 1,000,000)                                                                                                                   | 400                                                                                     | unit test on schema                                   |
| FM-04 | Input: page               | page beyond last                                                                | confusing 404 or error                               | degrade gracefully                                                                                                                        | 200, `data: []`, real totals                                                            | UP-04 test                                            |
| FM-05 | Input: year               | `abc`, `95`, `19955`, `1700`, `3000`                                            | invalid date range, empty or wrong results           | prevent                                                                                                                                   | 400 naming `year`                                                                       | integration test                                      |
| FM-06 | Input: order              | `order=sideways`                                                                | SQL error or silent asc                              | prevent (enum)                                                                                                                            | 400 naming `order`                                                                      | integration test                                      |
| FM-07 | Input: order              | `order=DESC`                                                                    | rejected as invalid                                  | prevent (case-insensitive enum)                                                                                                           | 200, descending                                                                         | integration test                                      |
| FM-08 | Input: genre              | unknown genre `Nope`                                                            | 404 would wrongly suggest a missing resource         | degrade gracefully                                                                                                                        | 200, empty page                                                                         | integration test                                      |
| FM-09 | Input: genre              | `%20Drama%20` (spaces), mixed case                                              | no match                                             | prevent (trim + `lower()` both sides)                                                                                                     | 200, Drama results                                                                      | integration test                                      |
| FM-10 | Input: genre              | 51+ chars, or whitespace only                                                   | wasted query                                         | prevent                                                                                                                                   | 400 naming `genre`                                                                      | integration test                                      |
| FM-11 | Input: imdbId             | `abc`, `tt12`, `1234567`                                                        | pointless DB hit                                     | prevent (regex)                                                                                                                           | 400 naming `imdbId`                                                                     | integration test                                      |
| FM-12 | Input: imdbId             | well formed, not in DB (`tt9999999`)                                            | 500 or empty 200                                     | degrade gracefully                                                                                                                        | 404 `MOVIE_NOT_FOUND` naming the id                                                     | integration test                                      |
| FM-13 | Input: injection          | `genre=' OR 1=1 --`, `imdbId=tt0000001;DROP`                                    | SQL injection                                        | prevent (bound params only; order direction from a whitelist; read-only connection)                                                       | 200 empty page / 400                                                                    | integration test                                      |
| FM-14 | Routing                   | `/api/v1/movies/year` (no year)                                                 | falls through to `/:imdbId` with "year"              | prevent (imdbId regex)                                                                                                                    | 400 naming `imdbId`                                                                     | integration test                                      |
| FM-15 | Routing                   | unknown path or method (`POST /api/v1/movies`)                                  | Express default HTML 404                             | degrade gracefully                                                                                                                        | 404 JSON `ROUTE_NOT_FOUND`                                                              | integration test                                      |
| FM-16 | Data: budget              | `budget = 0` (80% of rows)                                                      | reads as "free movie"                                | degrade gracefully (D11: show `$0`, documented)                                                                                           | `"$0"`                                                                                  | unit test `formatUsd(0)`                              |
| FM-17 | Data: empty strings       | `releaseDate`, `overview`, `runtime` = `''`                                     | `""` leaks or `Number('') = 0` gives runtime 0       | prevent (mapper normalizes to `null`)                                                                                                     | `null`                                                                                  | unit test on mapper                                   |
| FM-18 | Data: malformed JSON      | 483 `productionCompanies` values with unescaped quotes (`"Zespól Filmowy "X""`) | `JSON.parse` throws → 500 on details                 | self-heal (fallback extractor pulls each `"name": "…", "id"` pair)                                                                        | correct company names                                                                   | unit test with the real broken string                 |
| FM-19 | Data: JSON                | `genres` null, `''`, `'[]'`, or garbage                                         | throw or `[null]`                                    | prevent (`parseNamedList` returns `[]`)                                                                                                   | `"genres": []`                                                                          | unit test                                             |
| FM-20 | Data: language            | `language` is NULL in all 45,430 rows                                           | contract field missing                               | degrade gracefully (keep field, `null`, documented)                                                                                       | `"originalLanguage": null`                                                              | integration test + README                             |
| FM-21 | Data: ratings join        | ratings `movieId` are MovieLens ids; movies `movieId` are TMDB ids              | averages attached to the wrong film, silently        | degrade gracefully (join on the only shared key, as the story asks; document the mismatch and the fix)                                    | averages as computed; README explains                                                   | README "Data notes"; prep doc                         |
| FM-22 | Data: empty imdbId        | 17 rows with `imdbId = ''`                                                      | duplicates or an unreachable detail URL              | prevent: `''` fails the imdbId regex, so it is never looked up; these rows still appear in lists, where the mapper returns `null` per D12 | list item shows `"imdbId": null`                                                        | unit test                                             |
| FM-23 | Data: no ratings          | movie has zero rows in ratings                                                  | `AVG` returns NULL, `Math.round(null)` → 0           | prevent (null check before rounding)                                                                                                      | `averageRating: null`                                                                   | unit test on service with fake                        |
| FM-24 | Dependency: DB file       | `MOVIES_DB_PATH` wrong or file missing                                          | crash on first request, or a new empty DB is created | prevent (`fileMustExist: true`, opened at startup)                                                                                        | process exits 1 with `Could not open the movies database at "…" (check MOVIES_DB_PATH)` | run with a bad env var                                |
| FM-25 | Dependency: config        | `PORT=abc`, `LOG_LEVEL=loud`                                                    | server listens on a random port or crashes later     | prevent (zod config)                                                                                                                      | exit 1, every invalid var listed                                                        | run with bad env vars                                 |
| FM-26 | Dependency: DB at runtime | query throws (file locked or corrupted)                                         | stack trace or SQL in the response                   | degrade gracefully                                                                                                                        | 500 `INTERNAL_ERROR` with `requestId`; full error in logs                               | integration test with a fake repo that throws         |
| FM-27 | Dependency: health        | a DB is unreadable                                                              | load balancer keeps routing to a broken instance     | degrade gracefully (each repository's `ping()` reads its own table, so an emptied or truncated file also fails)                           | `/health` 503                                                                           | integration test with a fake repo whose `ping` throws |
| FM-28 | Dependency: ratings       | ratings DB fails during a details call                                          | —                                                    | 500 (fail loudly; a silent `null` would claim "no ratings" when the truth is "unknown")                                                   | 500 `INTERNAL_ERROR`                                                                    | integration test with throwing fake                   |
| FM-29 | Concurrency               | many concurrent requests                                                        | —                                                    | n/a: better-sqlite3 is synchronous and read-only; Node serializes queries, each <40 ms                                                    | normal responses                                                                        | note in README (scaling section)                      |
| FM-30 | Operations: logging       | errors logged without context, or with sensitive data                           | can't trace incidents                                | prevent (every request log line has `req.id`; error handler logs the error object; no request bodies exist to leak)                       | `requestId` in error body                                                               | integration test asserts `requestId` matches header   |
| FM-31 | Operations: request id    | client sends a 5 KB or newline-filled `X-Request-Id`                            | log injection / bloat                                | prevent (accept only `^[\w-]{1,128}$`, else generate a UUID)                                                                              | generated id echoed                                                                     | integration test                                      |
| FM-32 | Operations: shutdown      | SIGTERM during a request                                                        | dropped request, open file handles                   | recover (`server.close()`, then close DBs, 10 s force-exit timer)                                                                         | in-flight request completes                                                             | manual (UP-18)                                        |
| FM-33 | Output: headers           | missing security headers, `X-Powered-By: Express`                               | fingerprinting                                       | prevent (helmet, disable x-powered-by)                                                                                                    | headers present                                                                         | integration test                                      |
| FM-34 | Input: URL encoding       | malformed percent-encoding (`/api/v1/movies/%E0%A4%A`)                          | Express answers with its default HTML error page     | degrade gracefully (the error handler maps any 4xx `status` from Express to JSON)                                                         | 400 JSON `BAD_REQUEST` with `requestId`                                                 | integration test                                      |

## 9. Errors

| Code               | Status | When                               | Message (client-facing)                                                                                                                  |
| ------------------ | ------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `VALIDATION_ERROR` | 400    | any zod failure on params or query | "Invalid request parameters." plus `details[]` with `path` and a plain message, e.g. "year must be a 4-digit year between 1800 and 2100" |
| `MOVIE_NOT_FOUND`  | 404    | details lookup found nothing       | "No movie found with IMDb id tt9999999."                                                                                                 |
| `ROUTE_NOT_FOUND`  | 404    | no route matched                   | "No route for GET /api/v1/nope. See the README for available endpoints."                                                                 |
| `INTERNAL_ERROR`   | 500    | anything unexpected                | "Something went wrong on our side. Please retry; if it keeps happening, share this requestId with support."                              |
| (health)           | 503    | DB ping failed                     | `{ "status": "unavailable" }`                                                                                                            |

## 10. Limits, cost, and security

- **Read-only by construction:** read-only DB handles, GET-only routes, no body parser.
- **Injection:** bound parameters only; the one non-bindable part (sort direction) comes from a two-value whitelist.
- **Input bounds:** every param has a length or range limit (§5.4).
- **Headers:** helmet defaults, `x-powered-by` off.
- **Error hygiene:** no stack traces, SQL or file paths in responses.
- **Not in scope:** auth and rate limiting (API gateway's job in their setup), CORS (no browser client yet). Each is listed in the README with what we would add.
- **Cost:** none; no external services.

## 11. Test plan

Unit (`tests/unit`, no DB):

| Test file                       | Covers                                                                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `format/currency.test.ts`       | `formatUsd`: 0, 4000000, 380000000, null → null (FM-16)                                                                                   |
| `format/named-list.test.ts`     | valid JSON, `[]`, `''`, null, the real malformed company string, total garbage (FM-18, FM-19)                                             |
| `http/pagination.test.ts`       | schema accepts 1, "2"; rejects 0, -1, 1.5, abc, 1000001, arrays; `toPageRequest`; `totalPages` for 0, 50, 51, 45430 (FM-01–03)            |
| `movies/movies.mapper.test.ts`  | empty strings → null, `toRuntime` (`''` → null), `roundRating` (null stays null), IMDb `''` → null, genres array (FM-17, FM-22, FM-23)    |
| `movies/movies.service.test.ts` | with fake repos: details composes rating; rounding 3.178… → 3.18; no ratings → null (FM-23); missing movie → NotFoundError; envelope math |
| `config/env.test.ts`            | defaults; invalid PORT and LOG_LEVEL rejected with all issues listed (FM-25)                                                              |

Integration (`tests/integration`, Vitest + Supertest + real DBs via `useRealApp()` in `tests/helpers/test-app.ts`, which builds `createApp()` from the real container):

| Test file                 | Covers                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------ |
| `movies.list.test.ts`     | UP-01–04, FM-01, FM-02                                                                                 |
| `movies.details.test.ts`  | UP-05–07, FM-11, FM-12, FM-14, FM-20                                                                   |
| `movies.year.test.ts`     | UP-08–10, FM-05–07                                                                                     |
| `movies.genre.test.ts`    | UP-11–12, FM-08–10, FM-13                                                                              |
| `app.test.ts`             | FM-15, FM-30, FM-31, FM-33, UP-14, health 200 (UP-13)                                                  |
| `failures.test.ts`        | builds the app with fake repos that throw: FM-26 (including the error reaching the logs), FM-27, FM-28 |
| `repository-ping.test.ts` | each repository's `ping()` against a copy of its DB truncated or corrupted while open (FM-27)          |

**Fault injection is dependency injection.** `createApp()` takes its services as arguments, so tests reach every failure mode by passing a fake. No debug routes or test-only flags ship in production code.

Verify-only (manual, logged in the handoff): FM-24, FM-25 (run with bad env), FM-32 / UP-18 (SIGTERM), UP-15–17.

## 12. Acceptance

- Gates: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` all pass. CI workflow green on the first push.
- `verify-feature` walks: UP-01 … UP-18, FM-01 … FM-34.
- Postman screenshots in `docs/screenshots/` for every request in the collection (14): the four stories with their variants, four errors, the empty-genre page and `/health`. Two are embedded in the README and the rest linked.

## 13. Rollout and runbook

- **Local:** `npm ci && npm run dev` (defaults need no `.env`). `.env.example` documents every variable.
- **CI:** `.github/workflows/ci.yml` runs `npm ci`, lint, typecheck, test on push and PR (Node 24).
- **Rollback:** stateless and read-only; redeploy the previous image.
- **Commit order** (each one builds and passes its tests):
  1. `chore: scaffold TypeScript + Express project with lint, format and test tooling`
  2. `feat(config): validate environment with zod`
  3. `feat(shared): logger with request ids, error types, error handler, validation helper`
  4. `feat(shared): pagination helpers and formatters for currency and TMDB lists`
  5. `feat(db): open SQLite databases read-only`
  6. `feat(movies): list all movies, paginated` (repository, mapper, service, controller, routes, tests)
  7. `feat(ratings): ratings repository`
  8. `feat(movies): movie details with average rating`
  9. `feat(movies): movies by year with sort order`
  10. `feat(movies): movies by genre`
  11. `feat(health): health endpoint and graceful shutdown`
  12. `test: failure-mode integration tests with injected fakes`
  13. `chore: CI workflow`
  14. `docs: README, Postman collection and screenshots`

## 14. Handoff notes (the builder writes these into the README)

The README is written like a PR description:

1. **Summary:** what the service does, in three lines.
2. **Quick start:** clone, install, run, test.
3. **Endpoints:** the table from §5.4 with one curl example each, and screenshots.
4. **Architecture:** a small diagram (request → middleware → router → controller → service → repositories → SQLite ×2), the folder tree, and one paragraph on how to add a new endpoint (worked example: "movies by language").
5. **Design decisions and trade-offs:** the important rows of §2, each with its reason.
6. **Data notes:** budget `0`, empty strings, malformed company JSON, empty `language`, 17 empty IMDb ids, and the ratings ID mismatch (ratings look like MovieLens `ml-latest-small` ids; movies use TMDB ids; only 2,830 of 9,066 rated ids exist in movies; e.g. movieId 318 is Shawshank in MovieLens but "The Million Dollar Hotel" here; the fix would be a links table mapping MovieLens id → IMDb id).
7. **If the constraints changed:** ratings becomes a remote service (swap the repository for an HTTP client with timeout, retries and a circuit breaker; decide degrade vs fail with product); much more data or traffic (Postgres with indexes on `releaseDate` and a genres join table, keyset pagination, response caching); auth (gateway JWT validation middleware); observability (New Relic / CloudWatch metrics on p95 latency and 5xx rate, alert on symptoms).
8. **Testing:** what is covered and how failure modes are reached (DI fakes).
9. **How I used AI:** Claude Code for scaffolding and drafting, how output was checked (tests derived from the failure-mode table, reading every line, profiling the data by hand with `sqlite3`).
10. **Next steps:** OpenAPI, auth, rate limiting, caching headers, metrics.
