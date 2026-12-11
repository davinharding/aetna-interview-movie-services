# Verification

Unit and integration tests show the code agrees with itself. This walk checked that the running service does what the [spec](specs/movie-api.md) promises, including when things go wrong.

**How it was done**

- Every usage path (`UP-`) and failure mode (`FM-`) in the spec, plus 14 cross-cutting checks (`XC-`) the spec did not list, against commit `db6bb60`.
- The production build (`npm run build`, then `node dist/server.js` with `NODE_ENV=production`), the real databases opened read-only, and real HTTP requests. Response bodies, headers and server logs were all checked, not just status codes.
- Data checks compared API responses with direct SQL against the same files.
- Failure modes used copies of the databases, emptied or overwritten while the server had them open. The files in `db/` were never modified.

**Result:** 65 pass, 0 fail. One row was removed with the Dockerfile.

## Found and fixed

**`/health` said ok while the ratings database was empty (XC-12).** With `ratings.db` truncated to 0 bytes while the server was running, every details request returned 500, but `/health` still returned 200. The health probe read SQLite's own catalog table, and a 0-byte file is a valid, empty SQLite database, so the probe passed. Each repository now has a `ping()` that reads its own table, and `/health` returns 503. `tests/integration/repository-ping.test.ts` empties and corrupts open copies of both databases to keep it fixed.

## Worth knowing

- **Ratings attach to the wrong films (FM-21).** The ratings database uses MovieLens ids and the movies database uses TMDB ids. Only 2,830 of 9,066 rated ids exist in the movies data. See the README's data notes.
- **Page numbers are read leniently (XC-04).** `page=1e1`, `0x2` and `2.0` are accepted as the whole numbers they denote. Harmless, and left as is.
- **Shutdown is graceful (UP-18).** A request held open across `SIGTERM` still got its 200 before the process exited with code 0. New connections were refused.
- **Speed (XC-14, FM-29).** The slowest route was a deep genre page (`/movies/genre/Drama?page=400`) at about 60 ms p95; details answered in under 2 ms p95. 300 concurrent requests all returned 200 with identical bodies.

## Every check

### List all movies

| ID    | Check               | Trigger                             | Expected                                                                                      | Result |
| ----- | ------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------- | ------ |
| UP-01 | First page          | `GET /api/v1/movies`                | 200, 50 items, page 1, totalItems 45430, totalPages 909, each item exactly the 5 summary keys | Pass   |
| UP-02 | Second page         | `GET /api/v1/movies?page=2`         | 200, next 50, no overlap with page 1                                                          | Pass   |
| UP-03 | Last page           | `?page=909`                         | 200, 30 items                                                                                 | Pass   |
| UP-04 | Past the end        | `?page=910`                         | 200, `data: []`, totals unchanged                                                             | Pass   |
| FM-01 | Bad page values     | `page=0`, `-1`, `1.5`, `abc`, empty | 400 VALIDATION_ERROR, details name `page`                                                     | Pass   |
| FM-02 | Repeated page param | `?page=1&page=2`                    | 400                                                                                           | Pass   |
| FM-03 | Huge page           | `page=99999999999`                  | 400                                                                                           | Pass   |
| FM-04 | Page beyond last    | same as UP-04                       | 200 empty, real totals                                                                        | Pass   |

### Movie details

| ID    | Check                       | Trigger                                                           | Expected                                                                                      | Result |
| ----- | --------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------ |
| UP-05 | Details of Four Rooms       | `GET /api/v1/movies/tt0113101`                                    | 200, all 10 contract fields, budget "$4,000,000", runtime 98, companies include Miramax Films | Pass   |
| UP-06 | Movie with ratings          | `tt0120753`                                                       | 200, averageRating 4.49                                                                       | Pass   |
| UP-07 | Movie with no ratings       | `tt0105695`                                                       | 200, averageRating null                                                                       | Pass   |
| FM-11 | Malformed IMDb id           | `abc`, `tt12`, `1234567`                                          | 400 naming `imdbId`                                                                           | Pass   |
| FM-12 | Unknown IMDb id             | `tt9999999`                                                       | 404 MOVIE_NOT_FOUND naming the id                                                             | Pass   |
| FM-14 | `/movies/year` with no year | `GET /api/v1/movies/year`                                         | 400 naming `imdbId`                                                                           | Pass   |
| FM-17 | Empty-string columns        | a movie whose releaseDate/overview/runtime is `''` (found by SQL) | those fields are `null`, never `""` or 0                                                      | Pass   |
| FM-18 | Malformed companies JSON    | `tt0075902` (Man of Marble)                                       | 200, companies `['Film Polski Film Agency', 'Zespól Filmowy "X"']`                            | Pass   |
| FM-19 | Empty or bad genres JSON    | a movie whose genres is `'[]'` (found by SQL)                     | `"genres": []`                                                                                | Pass   |
| FM-20 | Language column empty       | any details                                                       | `"originalLanguage": null` present                                                            | Pass   |
| FM-21 | Ratings id mismatch         | compare `tt0120753` with ratings for MovieLens 318                | average equals AVG over movieId 318; README documents the mismatch                            | Pass   |
| FM-22 | Empty imdbId rows           | a list page containing a movie with `imdbId = ''`                 | list item shows `"imdbId": null`                                                              | Pass   |
| FM-23 | No ratings                  | same as UP-07                                                     | null, not 0                                                                                   | Pass   |

### Movies by year

| ID    | Check               | Trigger                              | Expected                                                            | Result |
| ----- | ------------------- | ------------------------------------ | ------------------------------------------------------------------- | ------ |
| UP-08 | Year, default order | `/year/1995`                         | 200, totalItems 598, all dates `1995-`, non-decreasing              | Pass   |
| UP-09 | Year, descending    | `/year/1995?order=desc`              | 200, 598, non-increasing, first is tt0114272 Restoration 1995-12-29 | Pass   |
| UP-10 | Last page of desc   | `?order=desc&page=12`                | 200, 48 items                                                       | Pass   |
| FM-05 | Bad year            | `abc`, `95`, `19955`, `1700`, `3000` | 400 naming `year`                                                   | Pass   |
| FM-06 | Bad order           | `order=sideways`                     | 400 naming `order`                                                  | Pass   |
| FM-07 | Upper-case order    | `order=DESC`                         | 200, descending                                                     | Pass   |

### Movies by genre

| ID    | Check                     | Trigger                                        | Expected                         | Result |
| ----- | ------------------------- | ---------------------------------------------- | -------------------------------- | ------ |
| UP-11 | Drama                     | `/genre/Drama`                                 | 200, 20243, every item has Drama | Pass   |
| UP-12 | Lower case, encoded space | `/genre/science%20fiction`                     | 200, 3042                        | Pass   |
| FM-08 | Unknown genre             | `/genre/Nope`                                  | 200, empty page                  | Pass   |
| FM-09 | Padded, mixed case        | `/genre/%20dRaMa%20`                           | 200, 20243                       | Pass   |
| FM-10 | Too long or blank         | 51 chars; `%20%20`                             | 400 naming `genre`               | Pass   |
| FM-13 | Injection                 | `/genre/' OR 1=1 --`, `/movies/tt0000001;DROP` | 200 empty / 400; DB unchanged    | Pass   |

### Errors, routing and transport

| ID    | Check                                          | Trigger                                                                   | Expected                                                                                                                    | Result |
| ----- | ---------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------ |
| FM-15 | Unknown route / method                         | `GET /api/v1/nope`, `POST /api/v1/movies`                                 | 404 JSON ROUTE_NOT_FOUND                                                                                                    | Pass   |
| FM-34 | Malformed percent-encoding                     | `GET /api/v1/movies/%E0%A4%A`                                             | 400 JSON, not an HTML page                                                                                                  | Pass   |
| FM-30 | requestId on errors                            | any 400 with `X-Request-Id: verify-fm30`                                  | error body requestId equals header                                                                                          | Pass   |
| FM-31 | Unsafe request id                              | 5 KB id; id with a newline-like char                                      | a generated UUID is echoed instead                                                                                          | Pass   |
| FM-33 | Security headers                               | any response                                                              | helmet headers present, no X-Powered-By                                                                                     | Pass   |
| XC-01 | JSON + request id everywhere                   | every response in the walk                                                | `X-Request-Id` on every response; JSON on every response with a body (`OPTIONS` is answered by Express itself, see spec §5) | Pass   |
| XC-02 | No internals in error bodies                   | every 4xx/5xx body in the walk                                            | no stack, SQL, file path or `node_modules`                                                                                  | Pass   |
| XC-03 | Unknown query params ignored                   | `?page=2&utm_source=x`                                                    | same as page 2                                                                                                              | Pass   |
| XC-04 | Non-decimal page spellings                     | `page=1e1`, `page=0x2`, `page=%202`                                       | spec says "integer"; either 400 or the same whole number                                                                    | Pass   |
| XC-05 | HEAD, OPTIONS, trailing slash, upper-case path | `HEAD /api/v1/movies`, `OPTIONS ...`, `/api/v1/movies/`, `/API/V1/MOVIES` | no 500; sensible status                                                                                                     | Pass   |
| XC-06 | Unicode and long genre                         | `/genre/Ciência`, emoji, 10 000 chars                                     | 200 empty / 400; no 500                                                                                                     | Pass   |
| XC-07 | Conditional GET                                | repeat UP-01 with `If-None-Match`                                         | 304                                                                                                                         | Pass   |

### Data correctness (API vs SQL)

| ID    | Check                       | Trigger                                                                           | Expected                                       | Result |
| ----- | --------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------- | ------ |
| XC-08 | Year filter boundaries      | API 1995 total vs `substr(releaseDate,1,4)='1995'`; earliest year 1874; year 2100 | equal counts; 1874 non-empty; 2100 → 200 empty | Pass   |
| XC-09 | Pagination is stable        | walk all 12 pages of 1995 asc and desc                                            | 598 unique ids each way, no duplicates or gaps | Pass   |
| XC-10 | Genre counts match SQL      | Western via API vs SQL                                                            | equal (1042)                                   | Pass   |
| XC-11 | Detail fields match the row | tt0113101 fields vs raw SQL row                                                   | every field maps as the mapper documents       | Pass   |

### Health and dependencies

| ID    | Check                               | Trigger                                                       | Expected                                                | Result |
| ----- | ----------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- | ------ |
| UP-13 | Health ok                           | `GET /health`                                                 | 200 `{status:"ok"}`, Cache-Control no-store             | Pass   |
| FM-24 | Bad DB path at startup              | `MOVIES_DB_PATH=/nope.db node dist/server.js`                 | exit 1, message names the path and env var              | Pass   |
| FM-25 | Bad config at startup               | `PORT=abc LOG_LEVEL=loud`                                     | exit 1, every bad var listed                            | Pass   |
| FM-26 | Movies DB breaks at runtime         | fault server: overwrite movies copy with garbage, then list   | 500 INTERNAL_ERROR + requestId; error logged with stack | Pass   |
| FM-27 | Health sees a broken DB             | same fault server, `GET /health`                              | 503 `{status:"unavailable"}`                            | Pass   |
| FM-28 | Ratings DB breaks at runtime        | fault server: garbage ratings copy, then details              | 500, not `averageRating: null`                          | Pass   |
| XC-12 | Ratings DB truncated to 0 bytes     | fault server: truncate ratings copy, then details and health  | details 500; health 503                                 | Pass   |
| XC-13 | Health not logged, secrets redacted | `/health` x3; a request with Authorization and Cookie headers | no health lines in log; header values redacted          | Pass   |

### Operations

| ID    | Check                         | Trigger                                         | Expected                                                                                         | Result  |
| ----- | ----------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------- |
| UP-14 | Trace a request               | `X-Request-Id: abc-123`                         | `X-Request-Id: abc-123` is echoed; the log line has `req.id: "abc-123"`                          | Pass    |
| UP-15 | Fresh clone                   | `git clone`, `npm ci`, `npm run dev`, no `.env` | listens with defaults; README examples work                                                      | Pass    |
| UP-16 | Docker                        | —                                               | Removed: the Dockerfile was taken out of scope; `npm run build && npm start` is the deploy path. | Removed |
| UP-17 | Postman collection            | run all 14 requests                             | each returns its documented status                                                               | Pass    |
| UP-18 | SIGTERM                       | SIGTERM during a request                        | "shutting down" logged, request completes, exit 0                                                | Pass    |
| FM-29 | Concurrency                   | 300 concurrent mixed requests                   | all succeed, no 5xx                                                                              | Pass    |
| FM-32 | In-flight request on shutdown | same as UP-18                                   | in-flight request gets its 200                                                                   | Pass    |
| XC-14 | Latency                       | 20 runs per endpoint                            | p95 under 100 ms                                                                                 | Pass    |

### Data quirks

| ID    | Check    | Trigger                       | Expected | Result |
| ----- | -------- | ----------------------------- | -------- | ------ |
| FM-16 | Budget 0 | a movie with budget 0 via API | `"$0"`   | Pass   |
