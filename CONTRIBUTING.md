# Contributing to Predixor

Thanks for your interest in contributing! This document captures everything
you need to get a development environment running and to land a change.

## Repository layout

```
backend/           FastAPI engine, MCP server, CLI, Alembic migrations
frontend/          React + Vite UI (graph editor, threat library)
examples/          Public sample data (seed YAML, etc.)
internal/          Local-only content — gitignored
docker-compose.yml          Default stack (db + api + ui)
docker-compose.dev.yml      Override that swaps in a hot-reload Vite UI
```

`internal/` and `dist-pkg/` are gitignored; do not commit anything inside
them.

## Development environment

### Quickest path: Docker

```bash
cp .env.example .env             # optional — defaults work without it
docker compose -f docker-compose.yml -f docker-compose.dev.yml up
```

This brings up Postgres, the API, and the UI in **hot-reload mode**, with
your local `frontend/` mounted into the container.

Add the MCP server when you need it:

```bash
docker compose --profile mcp -f docker-compose.yml -f docker-compose.dev.yml up
```

### Without Docker

**Backend:**

```bash
cd backend
uv sync                          # or: pip install -e .[dev]
# Point DATABASE_URL at your local Postgres
export DATABASE_URL=postgresql+asyncpg://tm_user:tm_password@localhost:5432/threat_model
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

**Frontend:**

```bash
cd frontend
npm install
npm run dev
```

## Running tests

```bash
# Backend — uses an in-memory SQLite, no Postgres needed
cd backend && uv run pytest

# Frontend — vitest + jsdom
cd frontend && npm test

# Frontend type-check
cd frontend && npx tsc --noEmit
```

CI runs all three on every pull request — see
[`.github/workflows/ci.yml`](.github/workflows/ci.yml). Match the same
commands locally before pushing.

## Coding conventions

- **No speculative code.** Don't ship `// TODO: implement later` or
  backwards-compatibility shims unless explicitly requested. The relevant
  policy lives in [`CLAUDE.md`](CLAUDE.md) and applies to humans too.
- **Database changes go through Alembic.** Add a migration in
  `backend/alembic/versions/` for any schema change. Existing prod data
  must survive the migration; backfill explicitly when you add a NOT NULL
  column.
- **Object types are extensible.** Don't hardcode the canonical type ids
  (`agent`, `mcp_server`, `tool`, `info_system`) anywhere — read them from
  the database. The icon registry in
  [`frontend/src/lib/icon-registry.ts`](frontend/src/lib/icon-registry.ts)
  is the only legitimate hardcode of icon shapes.
- **Frontend i18n.** Both `en.json` and `ru.json` must stay in sync. Add
  keys to both files in the same change.
- **Tests.** New behaviour deserves a test. Bug fixes deserve a regression
  test that fails without the fix.

## Commit and PR style

- One change per PR. If you find unrelated cleanup along the way, send it
  as a follow-up.
- Conventional-style prefixes are encouraged but not required:
  `feat(frontend): ...`, `fix(api): ...`, `refactor(...)`, `docs: ...`.
- Reference any issue your PR closes (`Closes #123`).
- The CI workflow must be green before review. If it isn't, the PR will
  bounce.

## Reporting bugs and requesting features

Use the issue templates in [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/).
For security issues, follow [`SECURITY.md`](SECURITY.md) instead — please
do not file a public issue.

## Releases

Versioning follows [Semantic Versioning](https://semver.org/). Bump the
version in `frontend/package.json` and `backend/pyproject.toml` together,
add a `[x.y.z]` section to [`CHANGELOG.md`](CHANGELOG.md), tag the commit
(`git tag -a vX.Y.Z`), and push the tag. A GitHub release is drafted from
the tag.

## License

By contributing you agree that your contribution is licensed under the
project's [Apache-2.0 license](LICENSE).
