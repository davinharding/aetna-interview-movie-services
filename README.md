# Movie API

A read-only REST API in **TypeScript on Express 5**, built on the two SQLite databases provided with the exercise (`db/movies.db`, `db/ratings.db`). All four user stories are implemented: list all movies, movie details, movies by year, and movies by genre.

The original exercise is in [docs/assignment.md](docs/assignment.md). The implementation spec, which lists every usage path and failure mode and how each is handled, is in [docs/specs/movie-api.md](docs/specs/movie-api.md).

**At a glance**

- Organized by domain (`movies`, `ratings`, `health`), with each domain split into layers: routes, controller, service, repository.
- Dependencies are wired in one composition root through constructor injection, so tests can swap in fakes for any layer.
- Input is validated with Zod at the HTTP edge, and every error uses one consistent JSON shape.
- Logs are structured JSON with a request id. `/health` reports on both databases, and shutdown is graceful.
- 125 tests (Vitest + Supertest), including the failure modes. CI runs on every push.

---

## Quick start

Requires Node 24 (see `.nvmrc`). No configuration is needed: every setting has a working default.

```bash
npm ci
npm run dev          # http://localhost:3000, restarts on change
```

```bash
npm test             # all tests
npm run check        # lint + typecheck + format check + tests (what CI runs)
npm run build && npm start   # compiled production build
```

### Configuration

Set these in the environment (12-factor). `.env.example` documents them, and a local `.env` file is loaded if one exists.

| Variable          | Default           | Notes                                                                    |
| ----------------- | ----------------- | ------------------------------------------------------------------------ |
| `PORT`            | `3000`            |                                                                          |
| `NODE_ENV`        | `development`     | `development` pretty-prints logs; otherwise logs are JSON, one per line. |
| `LOG_LEVEL`       | `info`            | `fatal` … `trace`, or `silent`                                           |
| `MOVIES_DB_PATH`  | `./db/movies.db`  | The file must exist; startup fails with a clear message otherwise.       |
| `RATINGS_DB_PATH` | `./db/ratings.db` | Same.                                                                    |

Invalid values stop the process at startup, with every problem listed.

---

## Endpoints

All API routes share the `/api/v1` prefix. List endpoints return 50 movies per page; choose the page with `?page=` (1-based, default 1).

| Story         | Request                                           | Notes                                                          |
| ------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| List all      | `GET /api/v1/movies?page=1`                       | Ordered by internal id, so pages are stable                    |
| Movie details | `GET /api/v1/movies/{imdbId}`                     | e.g. `tt0113101`. 404 if the id doesn't exist                  |
| By year       | `GET /api/v1/movies/year/{year}?page=1&order=asc` | Chronological; `order=desc` for newest first                   |
| By genre      | `GET /api/v1/movies/genre/{genre}?page=1`         | Exact genre name, case-insensitive (`science%20fiction` works) |
| Health        | `GET /health`                                     | 200 when both databases are readable, 503 otherwise            |

A Postman collection with every request (and a status check on each) is in [`postman/movie-api.postman_collection.json`](postman/movie-api.postman_collection.json).

### List responses

```bash
curl "http://localhost:3000/api/v1/movies?page=2"
```

```json
{
  "data": [
    {
      "imdbId": "tt0430051",
      "title": "The Elementary Particles",
      "genres": ["Drama", "Romance"],
      "releaseDate": "2006-02-10",
      "budget": "$6,000,000"
    }
  ],
  "pagination": { "page": 2, "pageSize": 50, "totalItems": 45430, "totalPages": 909 }
}
```

The year and genre endpoints return the same shape:

```bash
curl "http://localhost:3000/api/v1/movies/year/1995?order=desc"   # 598 movies, newest first
curl "http://localhost:3000/api/v1/movies/genre/Science%20Fiction" # 3,042 movies
```

A page past the end returns `200` with an empty `data` array and the real totals, so a client can tell it went too far.

### Details response

```bash
curl "http://localhost:3000/api/v1/movies/tt0113101"
```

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

`runtime` is in minutes. `averageRating` comes from the ratings database, rounded to 2 decimals, and is `null` when a movie has no ratings. See [Data notes](#data-notes) for why `originalLanguage` is always `null`.

### Errors

Every error has the same shape, and the `requestId` matches the `X-Request-Id` response header and the server logs:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request parameters.",
    "details": [{ "path": "year", "message": "year must be a 4-digit year between 1800 and 2100" }],
    "requestId": "862c9d5d-b0ee-48dd-8334-42dde5630bbb"
  }
}
```

| Code               | Status | When                                                               |
| ------------------ | ------ | ------------------------------------------------------------------ |
| `VALIDATION_ERROR` | 400    | A param or query value is invalid; `details` lists every bad field |
| `BAD_REQUEST`      | 400    | The URL itself can't be parsed (e.g. broken percent-encoding)      |
| `MOVIE_NOT_FOUND`  | 404    | No movie has that IMDb id                                          |
| `ROUTE_NOT_FOUND`  | 404    | No such endpoint                                                   |
| `INTERNAL_ERROR`   | 500    | Anything unexpected. Logged in full; the client sees no internals  |

An unknown genre, or a valid year with no movies, is not an error: it returns an empty page. A filter that matches nothing is still a valid query. A 404 means a specific resource doesn't exist.

### Screenshots

Taken in Postman against a local server (`npm run dev`), using the collection in [`postman/`](postman/).

![List all movies, page 1](docs/screenshots/01-list-all.png)

![Movie details with an average rating](docs/screenshots/03-details.png)

All 14 requests in the collection:

| Stories                                                                                | Errors and edge cases                                                             | Operations                                        |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------- |
| [01 List all movies, page 1](docs/screenshots/01-list-all.png)                         | [09 Invalid page (400)](docs/screenshots/09-error-invalid-page.png)               | [14 Health check](docs/screenshots/14-health.png) |
| [02 List all movies, page 2](docs/screenshots/02-list-page-2.png)                      | [10 Invalid year (400)](docs/screenshots/10-error-invalid-year.png)               |                                                   |
| [03 Movie details, with a rating](docs/screenshots/03-details.png)                     | [11 Malformed IMDb id (400)](docs/screenshots/11-error-malformed-imdb-id.png)     |                                                   |
| [04 Movie details, no ratings](docs/screenshots/04-details-no-ratings.png)             | [12 Unknown movie (404)](docs/screenshots/12-error-unknown-movie.png)             |                                                   |
| [05 Movies by year, oldest first](docs/screenshots/05-year-asc.png)                    | [13 Unknown genre (empty page, 200)](docs/screenshots/13-unknown-genre-empty.png) |                                                   |
| [06 Movies by year, newest first](docs/screenshots/06-year-desc.png)                   |                                                                                   |                                                   |
| [07 Movies by genre](docs/screenshots/07-genre.png)                                    |                                                                                   |                                                   |
| [08 Movies by genre, multi-word, lower case](docs/screenshots/08-genre-multi-word.png) |                                                                                   |                                                   |

---

## Architecture

```mermaid
flowchart LR
  C[Client] --> MW["app.ts<br/>helmet · request logger + request id"]
  MW --> R["movies.routes.ts<br/>URL → handler"]
  R --> CT["MoviesController<br/>validate input (Zod), send JSON"]
  CT --> S["MoviesService<br/>pagination, mapping, compose movie + rating"]
  S --> MR["SqliteMoviesRepository<br/>SQL"] --> MDB[("movies.db<br/>read-only")]
  S --> RR["SqliteRatingsRepository<br/>SQL"] --> RDB[("ratings.db<br/>read-only")]
  CT -. thrown errors .-> EH["errorHandler<br/>one JSON error shape"]
```

Each layer has one job and only knows about the layer below it, through an interface:

| Layer                             | Responsibility                                                  | Knows nothing about     |
| --------------------------------- | --------------------------------------------------------------- | ----------------------- |
| Routes                            | Map URLs to controller methods                                  | Validation, SQL         |
| Controller                        | Validate params and query with Zod, call the service, send JSON | SQL, where ratings live |
| Service                           | Business rules: pagination, composing movies with ratings, 404s | Express, SQL            |
| Repository                        | SQL against one database                                        | HTTP, formatting        |
| Mapper                            | Turn database rows into API shapes, cleaning data quirks        | Where rows come from    |
| Composition root (`container.ts`) | Build the concrete classes and wire them together               | Requests                |

```
src/
├─ server.ts               entrypoint: config, wiring, listen, graceful shutdown
├─ app.ts                  createApp(deps): middleware order, routers, error handling
├─ container.ts            composition root: databases → repositories → services
├─ config/env.ts           Zod-validated environment
├─ shared/                 code used by every module
│  ├─ db/sqlite.ts         opens databases read-only
│  ├─ errors/app-error.ts  AppError, ValidationError, NotFoundError
│  ├─ http/                error handler, validation helper, pagination
│  ├─ logging/logger.ts    pino logger + request ids
│  └─ format/              currency and TMDB-list formatting
└─ modules/
   ├─ movies/              types · repository · mapper · service · schemas · controller · routes
   ├─ ratings/             repository: the RatingsRepository interface and its SQLite implementation
   └─ health/              /health and its checks
```

### Adding an endpoint

The README asks whether the API can easily take new endpoints. For example, "movies by language" is four small additions, and none of the existing code changes:

1. **Repository:** add `findByLanguage(language, page)` to the `MoviesRepository` interface and a prepared statement in `SqliteMoviesRepository`.
2. **Service:** add `listByLanguage(language, page)`, a single line that reuses the shared `paginate()` helper, so pagination, mapping and the response envelope come for free.
3. **Schema + controller:** add a Zod schema for `:language` and a handler that validates and calls the service.
4. **Route:** add `router.get('/language/:language', controller.listByLanguage)` above `/:imdbId`.

---

## Design decisions and trade-offs

| Decision                                                                        | Why                                                                                                                                                                                            | What I'd change if…                                                                                                                                       |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Express 5, no framework on top**                                              | Small and explicit. Express 5 forwards rejected promises from async handlers to the error middleware, so no `asyncHandler` wrapper is needed.                                                  | The team wanted enforced module and DI conventions across many services: NestJS.                                                                          |
| **Manual constructor injection, one composition root**                          | Wiring is plain code you can read top to bottom. Tests pass fakes straight into constructors.                                                                                                  | Dozens of services: a small DI container (awilix, tsyringe).                                                                                              |
| **Repository interfaces are async, even though better-sqlite3 is synchronous**  | Service code won't change if a repository moves to Postgres or an HTTP call.                                                                                                                   | Never: this costs nothing measurable.                                                                                                                     |
| **The two databases are composed in the service, not `ATTACH` + `JOIN` in SQL** | Movies and ratings are separate domains. Keeping them apart in code is what lets ratings become their own service later. Only the details endpoint needs ratings: one extra query, under 5 ms. | List pages needed ratings: one batched `WHERE movieId IN (…)` query per page (no N+1), or a precomputed averages table.                                   |
| **Databases opened read-only, `fileMustExist`**                                 | The API physically can't write. A wrong path fails at startup instead of SQLite silently creating an empty database.                                                                           | Write endpoints arrived: a separate write path with its own connection and migrations.                                                                    |
| **Movies addressed by IMDb id**                                                 | It's the public, stable id and appears in every story's column list. The internal `movieId` is a database detail.                                                                              | —                                                                                                                                                         |
| **Sub-routes per filter (`/movies/year/:year`, `/movies/genre/:genre`)**        | Each story maps to one obvious route.                                                                                                                                                          | Filters needed combining (year _and_ genre): `GET /movies?year=&genre=&order=`, keeping these routes as aliases during a deprecation window.              |
| **Offset pagination with totals**                                               | The stories ask for page numbers. Totals let a client build a pager. `movieId` breaks ties, so no movie appears on two pages.                                                                  | Much larger or frequently changing tables: keyset (cursor) pagination, which avoids deep `OFFSET` scans and skipped or duplicated rows when data changes. |
| **Budget as `"$4,000,000"`, and `0` shown as `"$0"`**                           | The story says "displayed in dollars". The API reports the source value rather than silently reinterpreting it (see Data notes).                                                               | Product decided `0` should mean unknown: return `null`. Clients needed to compute with it: also return the raw integer.                                   |
| **Blank strings returned as `null`**                                            | `""` and "missing" mean the same thing here, and `null` is easy for clients to check.                                                                                                          | —                                                                                                                                                         |
| **A ratings failure returns 500, not `averageRating: null`**                    | `null` would claim "no ratings" when the truth is "unknown". Confidently wrong data is worse than an error.                                                                                    | Availability mattered more than completeness: degrade with an explicit flag (`ratingAvailable: false`), decided with product.                             |
| **Zod at the edges**                                                            | One schema gives validation and the TypeScript type together, so they can't drift. Every field gets a plain-language message.                                                                  | —                                                                                                                                                         |
| **pino JSON logs with request ids**                                             | Logs go to stdout as JSON, which CloudWatch or New Relic can parse. The request id ties a client's error report to the matching log lines.                                                     | —                                                                                                                                                         |

---

## Data notes

I profiled both databases with `sqlite3` before designing anything. These findings shaped the code:

| Finding                                         | Scale                                                                      | How it's handled                                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Ratings and movies use different id systems** | Only 2,830 of the 9,066 movie ids in the ratings DB exist in the movies DB | See below                                                                                                                           |
| `budget` is `0`                                 | 36,550 of 45,430 movies (80%)                                              | TMDB uses `0` for "unknown". Shown as `"$0"` (the source value) and documented here                                                 |
| `language` is empty                             | All 45,430 rows                                                            | `originalLanguage` stays in the contract, as the story requires, and is always `null`                                               |
| `productionCompanies` is invalid JSON           | 483 rows: names with unescaped quotes, e.g. `"Zespól Filmowy "X""`         | `JSON.parse` first; on failure, a fallback extracts each name. Checked against all 483 rows                                         |
| Blank strings instead of NULL                   | 84 release dates, 257 runtimes (stored as text), some overviews            | Returned as `null`. A blank runtime would otherwise become `Number('') = 0`                                                         |
| Blank IMDb ids                                  | 17 rows                                                                    | Shown as `null` in lists; never matched by the details route, which validates the id format                                         |
| No indexes in either database                   | —                                                                          | Measured instead: the slowest query (genre, via `json_each` over 45k rows) takes about 40 ms. The provided files are left untouched |

### The ratings id mismatch

The ratings database matches the MovieLens `ml-latest-small` dataset exactly: 100,004 ratings from 671 users across 9,066 movies. MovieLens numbers movies its own way: id 1 is Toy Story. The movies database uses TMDB ids, where Toy Story is 862. The two databases share a column name, not an id space.

So joining on `movieId`, the only key they have in common, attaches most averages to the wrong film. MovieLens id 318 is _The Shawshank Redemption_; in the movies DB, 318 is _The Million Dollar Hotel_, which therefore shows Shawshank's 4.49 average.

The story asks for ratings from the ratings database, so the API joins on `movieId` and this README calls out the problem rather than guessing at a fix. The real fix is MovieLens' `links` table, which maps each MovieLens id to its IMDb and TMDB ids. With it, the ratings repository would look up by IMDb id, and nothing outside that one class would change.

---

## Testing

```bash
npm test
```

| Kind          | Where                                       | What it proves                                                                                                                                                                                    |
| ------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit          | `tests/unit/`                               | Pure functions (currency, list parsing, pagination math, the row mapper, config) and `MoviesService`, using in-memory fake repositories                                                           |
| Integration   | `tests/integration/`                        | Every endpoint through the real Express app and the real databases, using Supertest (in-process HTTP, no server or port needed). Exact counts, sort order, page boundaries, every validation rule |
| Failure modes | `tests/integration/failures.test.ts`        | The app built with repositories and health checks that throw: a generic 500 with the request id, the full error in the logs, and a 503 from `/health`                                             |
| Health probes | `tests/integration/repository-ping.test.ts` | Each repository's `ping()` fails when its database file is truncated to 0 bytes or overwritten while the app has it open, so `/health` returns 503                                                |

Beyond the automated tests, every spec item was also walked against the running production build, including broken databases and shutdown mid-request. The results, and the one bug the walk found, are in [docs/verification.md](docs/verification.md).

Failure modes are reached through dependency injection rather than debug flags, so no test-only code ships in production. Each test names the spec item it covers (`UP-nn` for usage paths, `FM-nn` for failure modes).

---

## If the constraints changed

| Change                              | Response                                                                                                                                                                                                                                                                           |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ratings becomes its own service** | Write an `HttpRatingsRepository` implementing the same interface and wire it in `container.ts`. Add a timeout, retries with backoff (safe because the call is a read), and a circuit breaker. Decide with product whether to fail or degrade when it's down. Nothing else changes. |
| **100× the data**                   | Move to Postgres. Index `release_date`. Replace the JSON `genres` column with a `movie_genres` join table so genre lookups use an index. Use keyset pagination. Consider dropping exact totals, since `COUNT` gets expensive on large tables.                                      |
| **100× the traffic**                | The service is stateless, so add instances behind a load balancer. The data is read-mostly: add `Cache-Control` (Express already sends ETags), a CDN or Redis in front of list pages, and precomputed rating averages.                                                             |
| **Auth / compliance**               | Validate JWTs at the gateway or in a middleware, add per-route scopes and audit logs keyed by request id, never log bodies, and rate-limit at the gateway.                                                                                                                         |
| **Production observability**        | Track request rate, 5xx rate, and p95/p99 latency per route, plus database query time. Alert on symptoms (error rate, latency SLO burn), not causes. `/health` already returns 503 so a load balancer can pull a broken instance.                                                  |

## Next steps

- An OpenAPI spec generated from the Zod schemas, plus Swagger UI.
- Auth and rate limiting (likely at the API gateway).
- `Cache-Control` headers on list and detail responses.
- Request metrics (latency histograms, error counters) for New Relic or CloudWatch.
- The MovieLens `links` table, to make the ratings join correct.

## How I used AI

I used Claude Code throughout, as a pair programmer that I directed and reviewed:

1. **Data first.** Before any design, I had it profile both databases with `sqlite3` queries. The data notes above come from that work, and I checked the findings that shaped the design, including the ratings id mismatch.
2. **Spec before code.** It drafted [docs/specs/movie-api.md](docs/specs/movie-api.md), which lists every usage path and failure mode and how each is handled. I reviewed it and changed decisions (for example, the test runner) before implementation started.
3. **Small, gated commits.** The code was built story by story, and every commit had to pass lint, typecheck, format check and the full test suite (`npm run check`).
4. **Tests as the check on the AI.** The tests come from the spec's failure-mode table and use values confirmed against the real data. They caught one wrong assumption (that _Four Rooms_ had no ratings), which is fixed in the commit history.
