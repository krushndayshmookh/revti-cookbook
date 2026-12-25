# Revti's Cookbook

A small family recipe site. Anyone can read, search, print and share the recipes.
One person (Revti) signs in with a shared password and adds, edits or deletes them
from her phone. Recipe text can be English, Hindi or Marathi.

One Node.js container serves both the API and the built frontend. Recipes and
photos live in Postgres.

## What is inside

| Path | What |
| --- | --- |
| `server/` | Express 5 API (plain ESM JavaScript, `pg`, `zod`, `helmet`). Creates its tables at startup. |
| `web/` | React + Vite + Tailwind + shadcn/ui frontend, installable as a PWA. |
| `data/recipes/*.md` | Seed recipes, imported once when the table is empty. |
| `k8s/`, `scripts/`, `secrets/` | Deployment to the home k3s server. |

Pages: `/` (cards, search, filter by kind), `/r/<slug>` (the recipe; the server fills in
the title and Open Graph tags so WhatsApp previews show the name and photo),
`/sign-in`, `/new`, `/edit/<slug>`.

API, all JSON under `/api`:

| Method and path | Sign-in | What |
| --- | --- | --- |
| `POST /login` | no | `{password}` gives `{token, expiresAt}` (90 days). Wrong tries are limited per address and overall. |
| `GET /session` | no | `{signedIn}`; with a valid token also a fresh `{token, expiresAt}`, so a phone in use stays signed in. |
| `GET /recipes?q=&category=` | no | Published recipes and the list of kinds. Drafts too when signed in. |
| `GET /recipes/:slug` | no | One recipe. Drafts only when signed in. |
| `POST /recipes`, `PUT /recipes/:id`, `DELETE /recipes/:id` | yes | Create, change, delete. |
| `PUT /recipes/:id/photo[?variant=thumb]` | yes | Raw JPEG, PNG or WebP body (checked by content), up to 3 MB. |
| `DELETE /recipes/:id/photo` | yes | Remove the photo. |

Also `GET /photos/<hash>.<ext>` (cached for a year, with ETag) and `GET /healthz`
(checks the database). The token goes in `Authorization: Bearer <token>`.

## Run locally

Needs Node 22 or newer and a Postgres 16.

```sh
npm install
docker run -d --name cookbook-dev-pg -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=cookbook \
  -p 127.0.0.1:5432:5432 postgres:16-alpine
export DATABASE_URL=postgres://postgres:dev@127.0.0.1:5432/cookbook
npm run dev        # API on :3000, frontend with hot reload on :5173
```

Outside production the sign-in password is `cookbook-dev` unless `COOKBOOK_PASSWORD`
is set. To try the production build: `npm run build && npm start`, then open
http://localhost:3000.

Settings (environment):

| Name | Needed | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | always | Postgres connection string. |
| `COOKBOOK_PASSWORD` | in production, 8+ characters | The shared sign-in password. Changing it signs everyone out. |
| `SESSION_SECRET` | in production, 32+ characters | Signs the sign-in tokens. |
| `PUBLIC_URL` | recommended | Site address for links in previews, e.g. `https://cookbook.dayshmookh.work`. |
| `PORT`, `HOST` | no | Default `3000`, `0.0.0.0`. |

The server refuses to start in production without the password and the secret.

## Tests

```sh
scripts/test.sh
```

Starts a throwaway Postgres in Docker, runs the server tests (`node:test`) against
it and removes it. The tests drop and recreate their tables, so they only ever read
`TEST_DATABASE_URL`, never `DATABASE_URL`.

## Deploy to the home server

Run on the k3s node. The app goes to namespace `cookbook` at
`cookbook.dayshmookh.work` and uses the shared Postgres in the `default` namespace.

```sh
scripts/bootstrap-db.sh    # once: creates role + database "cookbook", writes secrets/cookbook.env
scripts/deploy.sh          # build, push to localhost:30500, apply k8s/, wait for the rollout
```

If `docker build` cannot resolve DNS on the node:
`DOCKER_BUILD_ARGS=--network=host scripts/deploy.sh`.

`secrets/cookbook.env` is gitignored. The password to give to Revti is the
`COOKBOOK_PASSWORD` line in it (three groups of four letters and digits). To change
it, edit the file and run `scripts/deploy.sh` again.

The container runs as the `node` user with a read-only root filesystem; it writes
nothing to disk. Back up the `cookbook` database to back up everything, photos
included.

## Adding seed recipes

Put a Markdown file in `data/recipes/` (see `01-noodles.md`). Seeds are imported only
when the recipes table is empty, so on a running site add recipes through the app.
