# Debugging Atlas

How I track down problems, roughly in the order I check things.

## 1. Figure out which side is broken

Open the browser dev tools -> Network tab and redo the thing that failed.

- **No request at all** - frontend problem. Check the Console tab for a red error. Usually a page crashed while rendering.
- **Request failed / "Could not reach the server"** - API isn't running (local) or Render is asleep/down (live). Try `/api/health`.
- **Request came back 4xx/5xx** - read the response body, the API always sends `{"detail": "..."}` with the reason.

| Status | Means | Where to look |
|---|---|---|
| 400 | a linked id doesn't exist (client deleted?) or a db check failed | the ids in the request body |
| 401 | not logged in / token expired | log in again, check `JWT_SECRET` didn't change |
| 404 | that id doesn't exist | the url |
| 413 / 415 | file too big / wrong type | the file |
| 422 | validation failed, `detail` lists which fields | `schemas.py` for the rules |
| 503 | db is down or `DATABASE_URL` is wrong | `/api/health/db`, `.env` |
| 500 | bug in the API | the logs, see below |

## 2. Find the request in the logs

Every response has an `X-Request-ID` header (Network tab -> the request -> Headers). Every request is logged with it:

```
2026-12-08 04:54:07 INFO atlas request_id=f3bc28db7ca5 GET /api/documents 200 41ms
```

- Locally: the terminal running uvicorn.
- Live: Render dashboard -> atlas-api -> Logs, search for the request id.

A crash looks like `request_id=... POST /api/tasks crashed` followed by the full traceback. The browser only gets "Something went wrong on the server." plus the request id.

## 3. Reproduce it in a test

Once I know which route and input break, I write a failing test first:

- Logic problem (validation, dates, filters) -> a unit test in `src/services/*.test.ts` or `server/tests/test_<area>.py`. These run in under a second.
- Only happens with real data / SQL -> a test in `server/tests/integration/test_workflows.py` against a local test db.

Then fix it until the test passes. Useful commands:

```bash
npm run test:watch                          # reruns frontend tests on save
cd server && python -m pytest -k primary -x # only tests with "primary" in the name, stop at first failure
python -m pytest -x --pdb                   # drop into the debugger on the failing line
```

## 4. Look at the database directly

```bash
psql "$DATABASE_URL"
\d tasks                         -- columns and constraints
SELECT * FROM contacts WHERE client_id = 1;
```

Things that bit me:
- `waiting_needs_contact` check: a task with status `waiting` must have `waiting_on_contact_id`. The API checks this first (422) but the db enforces it too.
- `one_primary_contact_per_client` unique index: you have to unmark the old primary before marking the new one, in the same transaction. `make_primary_contact` does this.
- `CURRENT_DATE` in SQL is the server's date (UTC on Render). That's why follow-up grouping happens in the browser.

## 5. Live site specific

- `/api/health` shows which commit Render is running. If it's not the latest main commit, the deploy didn't happen or failed - check the CI/CD run in the GitHub Actions tab and the Render deploy logs.
- Works locally but not live: compare env vars in Render (`DATABASE_URL`, `JWT_SECRET`) and check if a migration is needed. New columns go in `server/db/migrations.sql`, it runs on every startup.
- Frontend changes not showing: Vercel deployments tab, then hard refresh (old JS is cached).
- First request takes 30-60s: Render free plan waking up, not a bug.

## 6. CI is red

Click the failed job in the Actions tab.
- `frontend` failed on lint -> `npm run lint` locally shows the same error.
- `backend` failed -> run `python -m pytest` with `TEST_DATABASE_URL` set so the integration tests run like in CI.
- `deploy` failed on "Wait for the API" -> Render build failed or took over 15 min.
- `deploy` failed on the smoke test -> the new version is live but broken. Fix forward or redeploy the last good commit from the Render dashboard.
