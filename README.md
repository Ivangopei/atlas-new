# Atlas

Atlas is a portal for managing visa cases (H-2A, H-2B, EB-3) for businesses and individuals. Clients, programs, contacts, tasks, follow-ups and documents all in one place instead of spreadsheets and emails.

- Live app: https://atlas-pearl-five-58.vercel.app
- API: https://atlas-api-4303.onrender.com/api/health
- Demo login: `demo@atlas.test` / `AtlasDemo2026!`
- Jira: https://ivangopei.atlassian.net/jira/software/projects/ATL/boards/4

Heads up: the API is on Render's free plan so it sleeps after ~15 min. First login after that can take up to a minute, then it's fine.

## What it does

Sprint 1 - core MVP
- **ATL-1 Sign in** - email + password, wrong ones show an error. Every page and API route needs you to be logged in (API gives 401 otherwise).
- **ATL-2 Add/manage clients** - add, edit and delete clients. Name and type are required, industry is only for businesses.
- **ATL-3 Programs** - a client can be in H-2A, H-2B and EB-3 at the same time. Shows as tags and you can filter by them.

Sprint 2 - features
- **ATL-4 Client page** - click a client to see programs, primary contact, open tasks, document checklist, contacts and upcoming follow-ups on one page. You can add tasks/contacts/documents from there.
- **ATL-5 Tasks** - create tasks with priority, due date and status, move them between to do / in progress / waiting / done. Waiting tasks have to say who they're waiting on. Overdue ones are red.
- **ATL-6 Contacts** - contacts per client with role, email, phone and last contacted. Making someone primary unmarks the old primary.

Sprint 3 - testing & deploy
- **ATL-7 Follow-ups** - schedule a call/email/meeting with a contact, grouped into overdue / today / this week / later. Mark done moves it to the completed tab and updates the contact's last contacted date.
- **ATL-8 Documents** - checklist per client (received / waiting / missing / expiring soon). Upload PDF/PNG/JPG up to 5 MB, download needs a login.
- Integration tests against real postgres, CI/CD pipeline, request logging, docs.

Not done yet (still in the Jira backlog): dashboard with real counts (ATL-9) and search + activity history (ATL-10). The Dashboard, Projects, Activity and News pages still use fake data.

## Screenshots

Wrong password:

![Login error](docs/screenshots/01-login-error.png)

Clients from the database:

![Clients](docs/screenshots/03-clients-from-database.png)

Add client validation:

![Validation](docs/screenshots/04-add-client-validation.png)

More in `docs/screenshots`.

## Stack

- Frontend: React, TypeScript, Vite, React Router
- Backend: Python, FastAPI, Pydantic
- DB: PostgreSQL (psycopg 3)
- Auth: bcrypt + JWT
- Tests: Vitest, pytest (unit + integration)
- CI/CD: GitHub Actions
- Hosting: Vercel (frontend), Render (API + db)

## Architecture

```
React app (Vercel)
   pages -> services -> apiClient (fetch)
   |  /api/*  gets forwarded to Render by vercel.json
   v
FastAPI (Render)
   middleware (logging, request id)
   -> routes (HTTP) -> schemas (validation) -> repositories (SQL) -> Postgres
```

Frontend (`src/`):
- `pages/` - the UI, forms, showing errors. One file per page, `ClientDetail.tsx` reuses the modals from the other pages
- `services/` - logic with no React in it: validation, filters, mapping api rows, api calls (`clientService`, `taskService`, `contactService`, `followUpService`, `documentService`)
- `api/apiClient.ts` - the only place that calls fetch
- `auth/AuthContext.tsx` - who's logged in
- `data/` - fake data for pages that aren't on the API yet (projects)

Backend (`server/app/`):
- `main.py` - app setup, logging middleware, error handlers, which routes need a login
- `routes/` - endpoints, one file per area
- `schemas.py` - validation rules (pydantic)
- `repositories.py` - all the SQL
- `security.py` - password hashing, tokens, `get_current_user`
- `db.py` - db connection
- `init_db.py` - creates tables + demo data on an empty db, runs `db/migrations.sql` on an existing one
- `db/schema.sql`, `db/seed.sql`, `db/migrations.sql`

### Design patterns

**Repository** (`server/app/repositories.py`)
All SQL is behind functions like `create_task(conn, task)` or `make_primary_contact(conn, id)`. Routes never write SQL.
Why: the routes stay about HTTP (status codes, 404s) and the SQL is in one place. The unit tests swap the repository functions for fakes so they run without a database, and the integration tests run the real ones. Things that need a transaction (primary contact swap, client + programs, follow-up done + last contacted) are handled inside the repository so a route can't forget it.

**Dependency injection** (FastAPI `Depends`, `server/app/main.py`)
The login check `get_current_user` is injected into every protected router in one line instead of being called in each route.
Why: a new route is protected by default just by being in one of those routers (that's how the document download got protected for ATL-8 without extra code). Tests override the dependency to pretend a user is logged in.

**Facade** (`src/api/apiClient.ts`)
`apiRequest` and `apiDownload` hide fetch, headers, the token, JSON parsing, error messages and the sign out on 401.
Why: pages and services just call `apiRequest('/api/tasks')` and get data or a readable error. When file uploads came in (ATL-8) only this file had to learn about FormData.

**Observer** (`src/auth/AuthContext.tsx`)
Components call `useAuth()` and rerender when you log in or out. The api client calls a registered handler on any 401.
Why: an expired token anywhere in the app logs you out everywhere without passing callbacks through every page.

**Layered architecture** (both sides)
pages -> services -> api client on the frontend, routes -> schemas -> repositories on the backend. Each layer only talks to the one below.
Why: the logic (validation, overdue, grouping follow-ups) is plain functions that are easy to unit test.

### Why I did it this way

- FastAPI + Postgres: pydantic makes validation easy and the db `CHECK` constraints back it up.
- JWT instead of sessions so the API doesn't need to keep state (Render free plan restarts a lot). Tokens last 8 hours.
- Passwords are bcrypt hashed. Login says the same thing for wrong email and wrong password so you can't guess accounts.
- `client_programs` join table so a client can be in any mix of programs (ATL-3).
- Uploaded files go in postgres (`bytea`), not on disk, because Render's disk is wiped on every deploy. 5 MB limit keeps the db small. File type is checked by the first bytes, not just the name.
- Follow-up groups (today / this week) are worked out in the browser so they use the user's timezone, not the server's (UTC).
- Vercel forwards `/api/*` to Render so there's no CORS stuff to deal with.
- Validation happens on both sides. Frontend for quick feedback, server rejects bad data with 422 anyway.
- If the db is down you get a 503 with a short message, a bad id gets a 400/404, anything unexpected gets a plain 500. Never a stack trace.
- `migrations.sql` instead of a migration tool. It's small and every statement is safe to run twice.

## API

Everything except `/api/health*` and `/api/auth/login` needs `Authorization: Bearer <token>`. List routes take `?client_id=` to filter by client.

- `GET /api/health` - API is up + deployed commit
- `GET /api/health/db` - db is reachable (503 if not)
- `POST /api/auth/login`, `GET /api/auth/me`
- `GET/POST /api/clients`, `GET/PUT/DELETE /api/clients/{id}`
- `GET/POST /api/tasks`, `PATCH /api/tasks/{id}` (status)
- `GET/POST /api/contacts`, `POST /api/contacts/{id}/primary`, `POST /api/contacts/{id}/contacted`
- `GET/POST /api/followups`, `POST /api/followups/{id}/complete`
- `GET/POST /api/documents`, `PATCH /api/documents/{id}` (status), `POST/GET /api/documents/{id}/file` (upload/download)
- `GET /api/projects` - read only

FastAPI docs are at `/docs` when running locally.

## Running locally

You need Node 20+, Python 3.12+ and Postgres 15+.

```bash
git clone https://github.com/Ivangopei/atlas-new.git
cd atlas-new
```

Backend:

```bash
createdb atlas
cd server
python -m venv .venv
source .venv/bin/activate      # windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
# put your DATABASE_URL and a JWT_SECRET in .env
# secret: python -c "import secrets; print(secrets.token_urlsafe(48))"
uvicorn app.main:app --reload  # localhost:8000
```

It creates the tables and demo data by itself the first time. To reset: `python -m app.init_db --reset`.

Frontend (another terminal, repo root):

```bash
npm install
npm run dev   # localhost:5173
```

Log in with `demo@atlas.test` / `AtlasDemo2026!`.

## Using it

1. Log in with the demo account (try a wrong password too)
2. Clients: filter with the program tabs, add a client, click a client's name to open its page
3. On the client page: add a task, upload a PDF to a missing document, add a contact
4. Tasks: change a task's status from the dropdown, pick "Waiting on" and choose who
5. Contacts: "Make primary" on someone, the old primary loses the badge
6. Follow-ups: add one, "Mark done" moves it to Completed
7. Documents: upload / download, try a .docx or a file over 5 MB to see the error
8. Sign out at the bottom of the sidebar

## Tests

```bash
npm test                          # frontend, 80 tests
cd server && python -m pytest     # backend, 101 unit tests (+13 integration if TEST_DATABASE_URL is set)
```

Integration tests need a throwaway database (it gets wiped before each test):

```bash
createdb atlas_test
TEST_DATABASE_URL=postgresql://user:pw@localhost:5432/atlas_test python -m pytest
```

What's covered:
- **Unit tests** - the logic in `src/services/*` and `schemas.py`, and every route with a fake db. Normal case and the common failures for each feature.
- **Error handling tests** - bad input gives 422 and nothing is saved, wrong ids give 404, a missing client gives 400 instead of 500, db down gives 503, wrong file type 415, too big 413, no login 401, unexpected crash gives a plain 500 without the traceback.
- **Integration tests** (`server/tests/integration`) - the real API + real postgres: login with the seeded user, create/edit/delete a client (cascade), task through every status, primary contact swap, follow-up done updates last contacted, upload then download a file, migrations run twice, bad db url.

Files:
- `test_auth.py` - hashing, login, 401s, fake and expired tokens
- `test_clients.py`, `test_tasks.py`, `test_contacts.py`, `test_followups.py`, `test_documents.py` - rules + routes per feature
- `test_api.py` - health checks, list routes, db down
- `test_monitoring.py` - request ids, logging, 500 handler
- `integration/test_workflows.py` - end to end against postgres
- `src/services/*.test.ts`, `src/api/apiClient.test.ts` - frontend logic, token header, errors, uploads/downloads

Also tested by hand on the live site after each deploy.

## CI/CD

`.github/workflows/ci-cd.yml`

On every pull request and push to main:
1. **frontend** - `npm ci`, lint, tests, build
2. **backend** - starts a postgres 16 container, installs deps, runs unit + integration tests

On push to main only, after both pass:

3. **deploy** - triggers the Render and Vercel deploy hooks, waits until `/api/health` reports the new commit (Render sets `RENDER_GIT_COMMIT`), then smoke tests the live site: db check, frontend loads, `/api/clients` through Vercel still returns 401 without a login.

How it helps: nothing reaches main without the tests passing on the PR, broken code doesn't get deployed, and if a deploy goes out but the live site is broken the run goes red right away instead of a user finding it. Vercel also builds a preview for every PR.

Setup (one time):
- Render: Settings -> Deploy Hook, copy the url. Vercel: Settings -> Git -> Deploy Hooks, make one for `main`.
- GitHub: Settings -> Secrets and variables -> Actions, add `RENDER_DEPLOY_HOOK_URL` and `VERCEL_DEPLOY_HOOK_URL`.
- Then turn off auto-deploy in Render (Settings -> Auto-Deploy: Off) and add `"git": { "deploymentEnabled": { "main": false } }` to `vercel.json`, so the only way to deploy is through the pipeline.
- Without the secrets the job still works, it just waits for Render/Vercel's own auto-deploy and then runs the smoke test.

## Monitoring

- Every request is logged on Render with method, path, status, time and a request id. The id is also sent back in the `X-Request-ID` header, so you can find a request from the browser's network tab in the Render logs.
- 5xx responses are logged as warnings, crashes with the full traceback (only in the logs, never in the response).
- `GET /api/health` is Render's health check, `GET /api/health/db` checks the db.
- The deploy job smoke tests the live site after every deploy.

## Troubleshooting

See [docs/DEBUGGING.md](docs/DEBUGGING.md) for how to track down problems. Common ones:

- `DATABASE_URL is not set` / 503 "Database is not configured" - make `server/.env` from `.env.example` and run uvicorn from `server/`
- 503 "Database is unavailable" - postgres isn't running or the url/password is wrong
- `JWT_SECRET is not set` - add it to `.env` and restart
- Login always fails locally - db was made before the users table existed, run `python -m app.init_db --reset` (wipes local data)
- `column "file_data" does not exist` - old local db, restart the API (it runs `migrations.sql`) or reset
- Upload says "Only PDF, PNG and JPG" or "File doesn't match its type" - the file isn't really a pdf/image (a renamed .docx gets caught too)
- 400 "A linked record ... does not exist" - the client/contact id you sent was deleted
- "Could not reach the server" - API isn't running on 8000
- Live site slow on first login - Render is waking up, give it a minute
- Integration tests all skipped - `TEST_DATABASE_URL` isn't set
- `ModuleNotFoundError: app` in pytest - run it from `server/`
- `Form data requires "python-multipart"` - `pip install -r requirements.txt` again
- Port in use - `npm run dev -- --port 5174` or `uvicorn app.main:app --port 8001` (then change `vite.config.ts`)
- Deploy job stuck on "Wait for the API" - Render build failed, check the Render dashboard logs

## Limitations / what's next

Right now:
- only one demo account, no sign up or password reset
- dashboard, projects, activity and news are still fake data
- Render free plan sleeps and the free db expires after 30 days
- token is in localStorage (httpOnly cookie would be safer)
- files are in postgres, fine for small pdfs but object storage (S3) would be better at scale

Next:
- ATL-9 dashboard with real counts that link to filtered lists
- ATL-10 search across clients/contacts/programs + activity history
- projects on the API
- English/Russian switch

## Git workflow

Feature branch per story -> PR -> CI has to pass -> merge to main -> pipeline deploys.

## License

MIT
