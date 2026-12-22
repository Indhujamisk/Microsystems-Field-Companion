# Microsystems Smart Field Sales & Outlet Intelligence Platform

A mobile-first Progressive Web Application (PWA) for Business Development Managers (BDMs) and a desktop-first Management Dashboard for an iPhone distribution business operating across Tamil Nadu.

## 🔗 Live Demo

**App:** https://microsystems-field-companion-1.onrender.com/

**API health check:** https://microsystems-field-companion.onrender.com/api/health

> ⏳ **Note:** This MVP runs on Render's free tier. If the app has been idle, the first load or login can take **30-60 seconds** while the backend wakes up. Please wait and retry once if you see a network error.

### Demo Login Credentials

| Role | Username | Password |
|------|----------|----------|
| BDM (Madurai) | `bdm.madurai` | `Demo@2026` |
| BDM (Chennai) | `bdm.chennai` | `Demo@2026` |
| Manager | `manager` | `Demo@2026` |
| Admin | `admin` | `Demo@2026` |

**Demo OTP (visit verification step):** `246810`

*All data in the live demo is demonstration data. Uploaded photos are not permanent on the free tier.*
## 1. Product Overview

The platform digitises the BDM daily field workflow around **12 territories**, **820 outlets**, **2,142 monthly billing rows**, and **5,904 preserved historical visit logs**:

- **BDM Mobile PWA (Primary Product):**
  - `My Day` summary with KPI counters, follow-up reminders, prominent **Start Planning** CTA, and a fact-grounded rule-based **BDM Copilot**.
  - `Outlets` directory with search, 6 filters, transparent priority scoring, one-tap `tel:` dialing, separate call outcome logging, and missing/incorrect phone updates.
  - `Plan` beat planner with confirmed-outlet checkboxes, pinned selected-outlets list, manual reordering, override notes, monthly frequency awareness, nearest-neighbour optimization, and interactive **Leaflet Route Map** (Haversine straight-line distance + OSRM road-route when available, clearly labelled `SIMULATED START LOCATION`).
  - **Three-Page Outlet Visit Form:** Check-in timestamp + real browser GPS capture (never fabricated when denied), **Page 1** read-only 5-group Outlet Briefing (with 6-month chronological billing distinguishing missing vs zero), **Page 2** backend-controlled Demo OTP verification, and **Page 3** 5-question conversation checklist (mandatory photo upload with preview + editable per-outlet-type Q2–Q4 + agreed next action & due date).
  - Automatic backend-authoritative `check_out_time` and `duration_minutes` calculation.
  - Offline IndexedDB visit draft storage with **Pending Sync** indicator and idempotent retry sync.
  - `Follow-ups` tracking and `Profile` with PWA install prompt.

- **Management Dashboard (Desktop-First):**
  - Overview with live KPIs & Recharts visualizations.
  - Outlet Intelligence table with side-by-side original vs derived status and briefing modal.
  - Territory Map plotting Tamil Nadu outlets by derived status + recorded app visit GPS check-ins separately with accuracy.
  - BDM Performance table (preserves missing historical durations as `Unavailable`, never coerces to zero, avoids simplistic visit-count ranking).
  - Visit Monitoring & full Visit Detail view with checklist responses and protected photo evidence preview.
  - Billing Analytics (monthly trend, by outlet type, top 15 outlets, never-billed count).
  - Follow-ups overview across all BDMs.
  - Data Quality Review queue (highlights **Meenakshi Traders OA0812** onboarding-purpose conflict without modifying source data).
  - Checklist Management (Admin editable per outlet type; Manager read-only) & Admin User Management.

## 2. User Roles & Demo Evaluation Credentials

All passwords are stored as salted **scrypt** hashes (never plaintext). Clearly labelled demo credentials are seeded by `python -m app.seed`:

| Role | Username | Territory / Scope | Password (env `DEMO_USER_PASSWORD`) |
|---|---|---|---|
| BDM | `bdm.madurai` | Madurai (BDM002 — includes OA0812 Meenakshi Traders) | `Demo@2026` |
| BDM | `bdm.chennai` | Chennai (BDM001) | `Demo@2026` |
| BDM | `bdm.coimbatore` | Coimbatore (BDM008) | `Demo@2026` |
| BDM | `bdm.<territory>` | All 12 territories seeded | `Demo@2026` |
| Manager | `manager` | All BDMs, territories, and outlet records | `Demo@2026` |
| Admin | `admin` | Full access + User & Checklist template management | `Demo@2026` |

- **MVP Demo OTP Code** (backend-controlled env `DEMO_OTP_CODE`): `246810`

## 3. Technology Stack

- **Frontend:** React 18, Vite, Tailwind CSS, React Router v6, Axios, Recharts, Lucide React, Leaflet & React Leaflet, Service Worker + Web App Manifest, IndexedDB.
- **Backend:** Python 3.15, FastAPI, SQLAlchemy 2, Psycopg 3, Pandas, Pydantic v2, Alembic, PyJWT, Pillow, httpx.
- **Database:** PostgreSQL (Neon managed PostgreSQL via `DATABASE_URL`).
- **Routing & Maps:** OpenStreetMap tiles, Haversine straight-line formula, optional OSRM road routing.
- **Deployment:** Render Static Site (frontend), Render Web Service (backend), Neon PostgreSQL.

## 4. Database Schema (16 Relational Tables)

Managed via Alembic (`backend/alembic/versions/0001_initial_schema.py`):
`users`, `bdms`, `outlets`, `billing_monthly`, `historical_visits`, `outlet_status_snapshots`, `daily_call_checks`, `beat_plans`, `beat_plan_outlets`, `visits`, `checklist_templates`, `checklist_questions`, `visit_checklist_responses`, `visit_attachments`, `follow_ups`, `data_quality_flags`.

## 5. Historical Data Preservation & Honest Assumptions

- Cleaned datasets loaded from `data/cleaned/`: `bdms_cleaned.csv`, `outlets_cleaned.csv`, `billing_monthly_cleaned.csv`, `visit_log_historical_cleaned.csv`.
- **Historical visits (`historical_visits`) and new application visits (`visits`) are stored in separate tables.**
- Original `Status`, `Phone`, missing `Outlet Name` (9 outlets), missing coordinates (108 outlets), missing historical durations (811 visits), and missing billing months are **never overwritten or coerced to zero**.
- **Meenakshi Traders (OA0812):** Onboarded `2020-08-21`, missing original status, `derived_status = ACTIVE`, billed across all 6 months, and carries historical visit `V02417` labelled `New onboarding` on `2026-06-21`. Automatically flagged in Data Quality Review for human review without inventing a resolution.

### Prototype Derived Status Rules (`prototype-v1`)
Application-defined assumptions (not official company definitions), evaluated in priority order:
1. **HOLD** — Onboarded less than 2 calendar months before calculation date.
2. **ACTIVE** — Billing present in both latest available months with units > 0 in both.
3. **INACTIVE** — No billing records in latest 4 consecutive months.
4. **DORMANT** — 6-month history available, no billing in latest 3 months, billing exists in month 4 back.
5. **UNCLASSIFIED** — Insufficient or mixed billing history.

> Billing records reflect invoices only and do **not** prove physical stock receipt.

### Transparent Rule-Based Priority Formula
$$P = 30B + 25D + 20F + 15N + 10R$$
- **B:** Billing decline score (0–1)
- **D:** Days since last visit score (0–1, scaled 0–90+ days)
- **F:** Follow-up urgency score (0–1)
- **N:** New/reactivation need score (0–1)
- **R:** Historical billing importance score (0–1)

Missing components are never invented; weights of available components are **renormalised to 100**.

## 6. Local Installation & Startup

### Prerequisites
- Python 3.15+ (`.venv` recommended)
- Node.js 20+
- Neon PostgreSQL database URL (or local PostgreSQL 15+)

### Setup
```powershell
# 1. Backend
cd backend
cp .env.example .env
# Edit backend/.env and paste your Neon DATABASE_URL
..\.venv\Scripts\python.exe -m pip install -r requirements.txt
..\.venv\Scripts\python.exe -m alembic upgrade head
..\.venv\Scripts\python.exe -m app.seed

# 2. Frontend
cd ..\frontend
cp .env.example .env
npm install
```

### Run (two terminals or `.\start.ps1`)
```powershell
# Terminal 1 (Backend)
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# Terminal 2 (Frontend)
cd frontend
npm run dev
```

Or run `.\start.ps1` from the repository root on Windows PowerShell.

## 7. Deployment (GitHub + Neon + Render)

1. Push the repository to GitHub (`.env` files and `uploads/` are gitignored).
2. Create a **Neon managed PostgreSQL** project and copy the connection string (`postgresql+psycopg://USER:PASS@HOST/DB?sslmode=require`).
3. Create a **Render Blueprint** using `render.yaml`:
   - **Web Service** (`backend/`): Set `DATABASE_URL`, `CORS_ORIGINS` (Static Site URL), and auto-generated `JWT_SECRET`. Runs `alembic upgrade head && python -m app.seed && uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
   - **Static Site** (`frontend/`): Set `VITE_API_BASE_URL` to `https://<your-api>.onrender.com/api`.

## 8. Running Tests

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -v
```

Tests verify all 15 required end-to-end scenarios (login, territory RBAC, recommendations, call outcomes, beat plan selection & manual reorder, route calculation, visit check-in, demo OTP, mandatory photo upload, 5 checklist responses, backend-authoritative duration, persistence, manager review, historical data preservation, and missing-data handling).

## 9. Limitations & Future Enhancements

- **OTP Verification:** MVP uses a backend-controlled fixed demonstration OTP (`246810`). Future: integrate real SMS OTP gateway (MSG91 / Twilio / AWS SNS) behind the existing `verification_mode` field.
- **Photo Storage:** Stored on local server disk under `UPLOAD_DIR` (ephemeral on free Render dynos). Future: attach S3 / Cloudflare R2 object storage with signed URLs.
- **Simulated Start Point:** Route map uses a clearly labelled `SIMULATED START LOCATION` near the first selected outlet for demo planning. Future: opt-in live device GPS origin.
- **BDM Copilot:** Currently uses deterministic PostgreSQL rule-based retrieval (zero hallucination risk). Future: optional constrained LLM summarisation layer strictly citing retrieved DB rows.
- **Photo Verification:** Uploaded images are tagged `Demo evidence uploaded`. Future: optional human audit workflow or computer-vision shelf check with explicit confidence review.
