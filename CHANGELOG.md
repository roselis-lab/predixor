# Changelog

All notable changes to Predixor are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] — 2026-05-04

Initial public release.

### Added
- Object-centric threat model with `ObjectType`, `EdgeSchema`, and per-type
  predicate definitions, all extensible at runtime via the API.
- Display metadata (`display_name`, `icon`, `color`) on `ObjectType` so new
  types added through the API render correctly without frontend code edits.
- Frontend icon registry decoupling icon shapes from type ids.
- Predicate-based threat library: threats apply when their predicate
  conditions match the product graph.
- FastAPI backend with REST API and Alembic migrations.
- MCP server exposing typed tools under the `mcp__threat-model__*` namespace
  for Claude Code and any other MCP-compatible client.
- React + React Flow visual graph editor.
- Style guide subsystem for capturing methodology and field-level guidance.
- Sample threat library at `examples/sample-library.yaml` (3 threats,
  3 controls, 4 object types) for first-time users.

### Configuration
- Root `.env` / `.env.example` for credentials, ports, and the public API URL.
- Docker Compose split into a default stack (db + api + ui) and an `mcp`
  profile for the optional MCP server.
- `docker-compose.dev.yml` overlay swapping the production-built UI for a
  Vite hot-reload dev server.

[Unreleased]: https://github.com/roselis-lab/predixor/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/roselis-lab/predixor/releases/tag/v0.1.0
