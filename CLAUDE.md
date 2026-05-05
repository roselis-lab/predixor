# CLAUDE.md — Threat Modeling Governance

## Project Overview

Threat modeling system for GenAI architectures with:
- **Backend:** Python FastAPI (`backend/`) with Alembic migrations
- **Frontend:** TypeScript/React (`frontend/`)
- **Domain:** Agents, MCP servers, Tools, Info Systems with architectural predicates

---

## Code Quality Standards

### No Speculative Code

Не оставлять код "на будущую имплементацию", "для backward compatibility" или "временно" без явного запроса пользователя.

**Правило:** Если legacy код мешает — переписывай под новую версию. Если не нужен — удаляй.

**Запрещено без запроса:**
- `// TODO: implement later`
- `// FIXME: temporary workaround`
- Дублирование полей "для совместимости со старой версией"  
- Неиспользуемые параметры, которые "могут пригодиться"
- Абстракции на случай "если понадобится расширить"

**Требуется:** Полная имплементация сейчас или никак. Чистый код без dead code.

---

## Codebase Structure

```
backend/                    # FastAPI backend
├── app/
│   ├── models/            # SQLAlchemy models (threat, control, product, etc.)
│   ├── schemas/           # Pydantic schemas
│   ├── routes/            # API endpoints (threat_library, analysis, products)
│   ├── services/          # Business logic (analysis, export, import, health)
│   ├── mcp/               # MCP server & tools for threat model operations
│   ├── cli/               # CLI commands
│   └── lib/               # Utilities (i18n)
├── alembic/               # Database migrations
├── tests/
└── evaluations/           # Evaluation scripts

frontend/                   # React frontend
├── src/
│   ├── components/        # React components
│   │   ├── ui/            # Base UI components
│   │   ├── nodes/         # Graph node components
│   │   ├── edges/         # Graph edge components
│   │   └── threat-library/# Threat library components
│   ├── pages/             # Page components
│   ├── lib/               # API client, utilities
│   └── locales/           # i18n translations

docs/                       # Documentation
├── architecture/          # Architecture decisions
├── guides/                # Style guides
│   └── tool-style-guides/ # Tool-specific guides
├── plans/                 # Implementation plans
└── archive/               # Legacy materials

backups/                    # Database backups (gitignored)
reports/                    # Generated reports (gitignored)
```

---

## Working with Threat Model

**Используй MCP tools** (префикс `mcp__threat-model__`) для всех операций с моделью угроз:
- `list_threats`, `get_threat`, `create_threat`, `update_threat`
- `list_controls`, `get_control`, `create_control`
- `assess_product` — анализ архитектуры на угрозы
- и другие (см. доступные MCP tools)

Не обращайся к API напрямую через HTTP — MCP предоставляет типизированный интерфейс.