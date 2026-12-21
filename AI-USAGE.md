# AI Usage Disclosure

## AI Tools Used

- **Antigravity (Gemini Helium)** — Used as an engineering coding assistant during architecture design, backend API authoring, React/Tailwind PWA implementation, documentation drafting, and automated test generation.

## What Each Tool Did

- Inspected the cleaned CSV datasets (`data/cleaned/*.csv`) and `data/reports/data_quality_report.md` to verify real column names, row counts, town aliases, missing values, and the Meenakshi Traders (`OA0812`) inconsistency.
- Authored the SQLAlchemy 16-table schema, Alembic migration (`0001_initial_schema.py`), idempotent CSV seed pipeline, FastAPI routers, and transparent scoring/status/routing/data-quality services.
- Built the mobile-first BDM PWA (including IndexedDB offline drafts, Service Worker shell, Leaflet route map, and 3-page visit workflow) and the desktop-first Management Dashboard.
- Authored deployment configs (`render.yaml`, `.env.example`), `README.md`, and end-to-end pytest coverage.

## One Specific Incorrect AI Output & How It Was Corrected

- **Issue encountered:** During initial drafting of `backend/app/routers/visits.py`, a placeholder route `@router.get("/attachments/{attachment_id}")` was generated inside `visits.py` (which also collided conceptually with the authenticated download route registered directly on `app` in `main.py` before router mounting), and a dead `attachment_router` block remained at the bottom of `visits.py` with an unreachable `HTTPException(401)`.
- **How it was identified:** Reviewing route registration order and the OpenAPI route list caught the duplicate placeholder route and unused `decode_token` / `FileResponse` imports before running tests.
- **How it was corrected:** Removed the duplicate placeholder endpoint and dead `attachment_router` from `backend/app/routers/visits.py`, keeping a single protected `GET /api/visits/attachments/{attachment_id}` endpoint in `backend/app/main.py` that verifies JWT auth and BDM territory ownership before returning the stored image file via `FileResponse`.

## Guardrails Against AI Hallucination in the Product

- No external LLM is placed in the runtime critical path.
- The optional **BDM Copilot** (`/api/bdm/copilot`) uses deterministic rule-based PostgreSQL queries and returns the exact source evidence (`outlet_code`, `visit_id`, `due_date`, scoring components) alongside every answer.
- Uploaded visit photos are explicitly labelled **`Demo evidence uploaded`** and never claimed as AI-verified.
