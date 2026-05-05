<div align="center">

<img src="docs/logo.png" alt="Predixor logo" width="120" />

# Predixor

<a href="https://github.com/roselis-lab/predixor/actions/workflows/ci.yml"><img src="https://github.com/roselis-lab/predixor/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache_2.0-blue.svg" alt="License: Apache-2.0" /></a>
<a href="https://github.com/roselis-lab/predixor/releases"><img src="https://img.shields.io/github/v/release/roselis-lab/predixor?include_prereleases&sort=semver" alt="Release" /></a>

<p>
  <a href="https://github.com/roselis-lab/predixor">
    <img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=20&duration=3000&pause=900&color=6366F1&center=true&vCenter=true&width=720&lines=Deterministic+threat+modeling.;Predicate-based+library.;Built+for+GenAI+architectures." alt="Predixor — deterministic threat modeling for GenAI architectures" />
  </a>
</p>

Predixor analyzes architectures of AI agents, MCP servers, tools, and information<br />
systems against a predicate-based threat library. Given a product graph, Predixor<br />
deterministically identifies which threats apply and which controls are required.

<img src="docs/screenshots/08_aegis_simulation.png" alt="Predixor architecture simulation" width="100%" />

</div>

## Features

- **Predicate-based threat library** — node and edge predicates describe architectural facts; threats apply when their predicate conditions match
- **MCP server with typed tools** — integrates with Claude Code / IDE workflows under the `mcp__threat-model__*` namespace
- **Visual graph editor** — React + React Flow UI for modeling agents, tools, MCP servers, and information systems
- **Deterministic assessment** — given a product graph and a library, the set of applicable threats is fully determined
- **REST API + Python CLI**

## Quick Start

```bash
git clone https://github.com/roselis-lab/predixor.git
cd predixor
docker compose up
```

This brings up Postgres, the API, and the built UI.

- **UI:** http://localhost:5173
- **API:** http://localhost:8000/docs

The first run creates an empty Postgres database with the schema applied. To
populate it with a demo library:

```bash
curl -X POST "http://localhost:8000/api/v1/threat-library/import?merge=true" \
  --data-binary @examples/sample-library.yaml \
  -H "Content-Type: application/x-yaml"
```

The same import is available from **Threat Library → Import** in the UI.
[`examples/sample-library.yaml`](examples/sample-library.yaml) is a tiny
public catalogue (3 threats, 3 controls, 4 object types) intended as a
starting point — replace it with your own library as the project matures.

> **Heads up.** The default stack has **no authentication** and is intended
> for trusted local networks. If you expose any port beyond `localhost`,
> put a reverse proxy with auth + TLS in front of it.

## Configuration

All configuration lives in a `.env` file at the repo root. Copy
[`.env.example`](.env.example) and edit values you want to change. Defaults
match the legacy hard-coded values, so an existing local stack keeps working
without an `.env` file.

## Optional services and profiles

| Goal | Command |
|------|---------|
| Default stack (db + api + ui) | `docker compose up` |
| Add the MCP server (`:8001`) | `docker compose --profile mcp up` |
| Develop with hot-reload | `docker compose -f docker-compose.yml -f docker-compose.dev.yml up` |

The dev overlay swaps the production-built UI for a Vite dev server that
mounts `./frontend`, so file changes show up live.

## Screenshots

### Threat library

| | |
|---|---|
| **Threats** — predicate-conditioned cases per object type | **Controls** — required mitigations linked to threat cases |
| ![Threats](docs/screenshots/02_threat_library_threats.png) | ![Controls](docs/screenshots/03_threat_library_controls.png) |
| **Objects** — node and edge type definitions, predicates per type | **Methodology** — style guide for predicates / threats / controls |
| ![Objects](docs/screenshots/04_threat_library_objects.png) | ![Methodology](docs/screenshots/05_threat_library_methodology.png) |

### Product assessment

| | |
|---|---|
| **Overview** — product metadata and graph summary | **Configuration** — set predicate values per node and edge |
| ![Overview](docs/screenshots/06_aegis_overview.png) | ![Configuration](docs/screenshots/07_aegis_configuration.png) |
| **Simulation** — flip a predicate, see which threats appear or vanish | **Threats** — applicable threats for the current architecture |
| ![Simulation](docs/screenshots/08_aegis_simulation.png) | ![Threats](docs/screenshots/09_aegis_threats.png) |
| **Controls** — required controls with predicate-based traces | **Export** — Markdown / Confluence / HTML reports |
| ![Controls](docs/screenshots/10_aegis_controls.png) | ![Export](docs/screenshots/11_aegis_export.png) |

See [`docs/report-example.md`](docs/report-example.md) for a full sample of the Markdown export.

## Architecture

| Layer | Stack |
|---|---|
| Backend | FastAPI · SQLAlchemy · Alembic · asyncpg |
| Database | Postgres 16 (Docker volume) |
| MCP server | Python, registered as `threat-model` (see `.mcp.json`) |
| Frontend | React · TypeScript · Vite · React Flow · Tailwind |

## Project structure

```
backend/                 # FastAPI engine, MCP server, CLI, migrations
frontend/                # React UI (graph editor, library browser)
examples/                # Public sample data (demo library YAML)
internal/                # Reserved for local-only content (gitignored)
.claude/                 # Claude Code config (skills are gitignored)
docker-compose.yml       # Default stack (db + api + ui)
docker-compose.dev.yml   # Override: hot-reload UI for contributors
CLAUDE.md                # Guidance for Claude Code in this repo
```

The `internal/` directory is reserved for content that should not be public —
production threat libraries, methodology rules, internal docs, database
snapshots. It is excluded from version control by `.gitignore`.

## Development

### Without Docker

Backend:

```bash
cd backend
pip install -e .
# Set DATABASE_URL to your local Postgres
alembic upgrade head
uvicorn app.main:app --reload
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

### Tests

```bash
# Backend
cd backend && uv run pytest

# Frontend
cd frontend && npm test
```

### MCP integration

`docker compose --profile mcp up` brings up an MCP server on
`http://localhost:8001/mcp/` (Streamable HTTP). It exposes a typed interface
to the threat model for any MCP-compatible agent — not only Claude Code.

#### What's inside

- **Threats / Controls / Objects** — CRUD over the threat library
- **Analysis** — `assess_product` (architecture-vs-threats analysis)
- **Style guide** — `get_style_guide`, `update_style_guide_field`,
  `list_incomplete_style_fields`, `import_style_guide_yaml`,
  `export_style_guide_yaml`

(Full tool list: `tools/list` via any MCP client, or
[backend/app/mcp/tools/](backend/app/mcp/tools/).)

#### Connecting

- **Claude Code** — `.mcp.json` is in the repo, just open the project. After
  the container is up, Claude Code connects to the HTTP endpoint
  automatically.
- **Any other MCP client** — point it at `http://localhost:8001/mcp/`,
  transport `streamable-http`, no auth (local-only).

#### Bootstrapping methodology

On a fresh DB the style guide is empty. Load methodology via either path:

- **UI:** Threat Library → **Style Guide** tab → **Import** (file picker)
- **curl:**
  ```bash
  curl -X POST "http://localhost:8000/api/v1/style-guide/import?mode=merge" \
    --data-binary @internal/style-guide.yaml \
    -H "Content-Type: application/x-yaml"
  ```

Methodology lives in Postgres after the first import. The Docker image is
methodology-free — `internal/` is never copied into the image and is not
mounted as a volume. Periodic export via the **Export** button (or
`GET /api/v1/style-guide/export`) lets you commit a snapshot back to
`internal/style-guide.yaml` for git history.

#### Architecture

| Surface | How it reads/writes style guide |
|---|---|
| Frontend (Style Guide tab + field tooltips) | `GET/PUT /api/v1/style-guide/...` |
| MCP clients (Claude Code, any agent) | `get_style_guide`, `update_style_guide_field`, ... |
| Database | Single source of truth — table `style_guide_field` |
| YAML in `internal/` | Seed/export format only — not loaded at runtime |

When a new column is added to a model, the next process startup runs a
skeleton sync that inserts a placeholder row in `style_guide_field` and
exposes the gap via `/api/v1/style-guide/coverage` (and the colored badge
in the Style Guide tab UI).

## Releases

See [CHANGELOG.md](CHANGELOG.md) for version history.

## License

Apache-2.0 — see [LICENSE](LICENSE).
