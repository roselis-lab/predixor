# predixor — Threat Model Visualizer

Local visualizer for **arbitrary** threat models in YAML format that follow the [threat_model.template](../threat_model.template) (meta / predicates / threats / controls).

- **Universal**: works with any compliant YAML model.
- **Local**: reads YAML from disk, no external services.
- **One command**: serve or build static site.
- **Validation**: strict schema and cross-reference checks (required_controls, applicability keys, enum values).

## Quick start

```bash
# From repo (no install)
npx predixor serve examples/sample.yaml
# → Starts local server and opens the app in the browser.

npx predixor build examples/sample.yaml
# → Produces dist/ with a static site + model.json.
```

After global install:

```bash
npm install -g predixor
predixor serve ./path/to/model.yaml
predixor build ./path/to/model.yaml
```

## Commands

| Command | Description |
|--------|-------------|
| `predixor serve <model.yaml>` | Start local server, validate model, serve UI. Opens browser. |
| `predixor build <model.yaml>` | Validate and build static site into `dist/` (model embedded as `model.json`). |

## Requirements

- **Node.js** 18+
- No other runtime dependencies.

## UI

- **Overview**: meta, counts, predicate_scope warning.
- **Predicates**: table with key, type (boolean/enum), allowed_values, description; search and type filter.
- **Threats**: list and detail cards (description, examples, impact/consequences, applicability chips, required_controls links, references, notes).
- **Controls**: list and detail cards (description, control_type, enforce_class, prerequisites, enforcement_points, verification_artifacts, notes).
- **Graph**: Threat → required_controls graph (Cytoscape); click node to open card.

## Validation

- Uniqueness: `predicate.key`, `threat.threat_id`, `control.control_id`.
- All `threats[].required_controls[]` must exist in `controls[]`.
- Applicability: only existing predicate keys; enum conditions use keys with `type: enum` and values from `allowed_values`.
- Control prerequisites: same predicate/key rules.
- Errors are shown in CLI and in the UI “Validation errors” panel when the server returns them.

## Examples

- `examples/sample.yaml` — minimal model (boolean predicates, a few threats/controls).
- `examples/extended.yaml` — enum predicates, control_prerequisites, enforcement_points, verification_artifacts, dictionaries.

Using the MCP threat model from this repo:

```bash
npx predixor serve ../threat_models/mcp_threat_model.yaml
npx predixor build ../threat_models/mcp_threat_model.yaml
```

## Development

```bash
cd predixor
npm install
npm run build-frontend   # build UI to dist-pkg
node bin/cli.js serve examples/sample.yaml
# In another terminal, run Vite dev for frontend hot reload (optional):
# npx vite --config vite.config.js
# Then open http://localhost:5173 (proxies /model.json to serve).
```

## License

Same as the parent repository.
