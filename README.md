# IndiaX — Unified Farm Chemical Intelligence & Traceability Platform

## Connected workspaces

IndiaX records crop applications, livestock treatments and harvests in PostgreSQL. A farmer can share records with approved specialists and follow a harvest through lab reporting and regulatory review. The sign-in page offers sample accounts in the same role-specific application shell and pages as authenticated accounts. Demo mutations stay in browser memory; live mutations use the authenticated API and PostgreSQL. Sample role switching is unavailable to authenticated users.

| Workspace | Workflow |
| --- | --- |
| Farmer | Register a farm, create fields and herds, record applications and treatments, issue harvest QR links and manage the farm team. |
| Veterinarian | View assigned herds and add treatment records with the prescribed withdrawal period. |
| Laboratory | Enter a sample ID, analyte, method, date and measured concentration for an assigned harvest. |
| Regulator | Review measurements, record a reason and place a batch on hold, reject it or verify the reported evidence. |
| Administrator | Assign account roles, maintain sourced residue limits and inspect the latest audit events. |

### Run locally

1. Use Node 22 or later and a fresh PostgreSQL database. In `indiax-backend`, run `npm ci`. Create a private `.env` with `DATABASE_URL` and a random `JWT_SECRET` of at least 32 characters. Use fresh credentials. Never deploy the sample seed accounts.
2. Run `npm run prisma:push`, then `npm run build`. To create the first administrator, run `node scripts/bootstrap-admin.mjs operator@example.org` with a new administrator address in a private terminal. Save the generated password. This command refuses to run if an admin already exists.
3. Run `npm start`. In a second terminal, run `npm ci` and `npm run dev` from `frontend`. Open `http://localhost:5173`. The development proxy targets port 5000.
4. New registrations start as farmers. A specialist must register without creating a farm. After identity checks, the administrator assigns the role. Farmers grant and revoke access under **Farm team & access**. Changing a specialist’s role removes previous assignments.
5. For optional estimates, install `indiax-ai-engine/requirements.txt` into an isolated Python environment. From that directory run `python generate_datasets.py`, `python train_models.py`, then `python -m uvicorn crop_service:app --port 8000`. Select **Diagnostic intelligence** and a saved application. The demo runs crop inference through a validated sample-only endpoint without a saved-record lookup. The random forests use synthetic data. Unsupported inputs and unavailable models produce errors. Predictions never change batch status. The PHI tool compares the application date with a user-entered label interval, the AMU tool compares recorded treatment duration with an entered reference and flags review, and One Health illustrates possible transfer pathways for records on the same farm. These tools do not establish regulatory compliance, resistance, actual contamination or food safety.

### Live analytics and traceability

The shared workspace offers separate pages for holdings, parcels, crop cycles, applications, herds, withdrawal intervals, traceability, reporting and role-scoped evidence. Parcel locations use recorded coordinates (not invented boundaries). CSV exports reflect visible records. The dashboard displays real record metrics, 7/30/90-day activity, a progressive setup checklist, parcel coverage and maps, recorded withdrawal intervals, batch evidence pipeline, unread notifications and recent operations. Empty accounts retain guided setup and honest zero/unknown states; a richer fictional portfolio is isolated to the browser demo. The branded intro is skippable. Demo accounts continue to use temporary sample data.

### Evidence and limits

An administrator enters a crop, analyte, category, limit in mg/kg and source reference. A new rule supersedes the previous rule for the same normalized crop and analyte. No official limits are preloaded. The comparison uses current workspace limits. The audit event retains the limits and references used for a decision. A verified batch requires at least one measurement and all reported measurements must have a matching rule and fall within its limit. The system cannot determine whether a laboratory tested every relevant analyte. Verification covers the recorded evidence only and does not certify food safety. A hold allows more evidence. Rejection and verification close the review.

QR pages show crop, batch code, date, quantity and status. They exclude account details, private review notes and measurements. Visible workspaces poll for alerts and review changes every 30 seconds. Use Refresh to reload the ledger. The application requires connectivity.

### Test and deploy

Use a disposable local database. Set `NODE_ENV=test`, `DATABASE_URL` and `JWT_SECRET` in both the API and test process environments. Start the built API on port 5000, then run `npm test` in `indiax-backend`. Set `TEST_AI=1` to exercise the running model as well. Tests create accounts, roles, a synthetic limit and farm records. For browser smoke testing, start Vite on 5173 and the disposable API on 5000, install Playwright locally (without changing the lockfile if desired), and run `NODE_ENV=test node frontend/tests/portal.cjs` with the same local DATABASE_URL. Set CHROMIUM_PATH if using an installed Chromium. The browser test checks matching demo/live navigation, mutations, persistence and narrow-screen navigation.

The existing Render Node service builds the frontend alongside the API. Set `SERVE_CLIENT=true` and `AI_SERVICE_URL` to the existing Python service origin. The API uses the configured `DATABASE_URL`. Never run seed scripts against the live database. For separate frontend hosting, set `VITE_API_URL` to the API origin ending in `/api/v1` at build time and set `FRONTEND_URL` on the backend. Set proxy depth only when it matches the network topology.

The live API exposes auth, ledger, workspace and estimate routes. Never enable `ENABLE_LEGACY_DEMO_API` on a live database. The older routes lack consistent owner filtering. The original pitch below describes prototype and planned capabilities, including simulated features.

## Original prototype overview


> **SIH 2026 — Problem Statement: Development of a Unified Farm Chemical Intelligence and Traceability Platform for Integrated Monitoring of Crop Agrochemical Usage and Livestock Antimicrobial Usage**

[![Vercel](https://img.shields.io/badge/Frontend-Vercel-black?logo=vercel)](https://indiax-unified-farm.vercel.app)
[![Render](https://img.shields.io/badge/Backend-Render-blue?logo=render)](https://indiax-unified-farm-chemical.onrender.com/health)
[![Python](https://img.shields.io/badge/AI-FastAPI-green?logo=fastapi)](https://indiax-ai-engine.onrender.com/health)

---

## 🌾 What Is IndiaX?

**IndiaX** is a farm-level chemical intelligence and traceability platform that connects:
- Crop **pesticide and agrochemical** application records
- Livestock **veterinary drug and antimicrobial** treatment records
- **Regulatory intelligence** (FSSAI, CIBRC, ICAR, WHO)
- **Traceability** from farm soil → harvest batch → NABL lab → consumer QR

It is positioned as an **operational intelligence layer** — not a replacement for labs, vets, or regulators, but the digital evidence system that connects them.

---

## ✦ Signature Features

| Feature | Description |
|---|---|
| **Unified Chemical Ledger** | One farm identity connects crop + livestock chemical events |
| **Deterministic Regulatory Engine** | FSSAI/CIBRC rules separated from AI inferences — `COMPLIANT / REVIEW / NON-COMPLIANT / DATA UNAVAILABLE` |
| **Cross-Domain Traceability Graph** | 8-node SHA-256 cryptographic lineage: Farm → Field → Spray → Batch → Lab → QR |
| **One Health Cross-Contamination** | ML engine detecting antimicrobial residue transfer from livestock manure to crop parcels |
| **Interactive AI Scenario Simulator** | Live PHI Chronometer + pesticide risk sliders in the browser |
| **Public QR Verification Passport** | Scannable consumer food-safety passport with NABL 142-compound assay — zero PII exposed |
| **5 Role-Specific Portals** | Farmer, Veterinarian, Lab, Regulator, Admin each with dedicated dashboards |
| **Offline-First Sync** | Local state capture with server sync indicator |

---

## 🤖 Trained ML Models

All 7 AI modules are backed by **real trained Scikit-Learn / XGBoost models** on 13,500+ synthetic agronomic records.

| Model | Accuracy | Purpose |
|---|---|---|
| Pesticide Risk Classifier | **88.67%** | LOW/MEDIUM/HIGH risk with R² 0.929 regression |
| PHI Harvest Safety | **100.00%**, MAE 0.01 days | Safe harvest date chronometer |
| AMU Misuse Detector | **99.50%** | WHO HPCIA over-dosing/duration detection |
| One Health Contamination | **93.60%** | Manure-to-crop AMR transmission |
| Farm Compliance Score | Deterministic | 0–100 vigour grade (A+ to C) |

---

## 🏗️ Architecture

```
Browser (React + Vite + Tailwind)
        │
        ▼
Express.js API (Node.js + TypeScript + Prisma)
        │
   ┌────┴────┐
   ▼         ▼
PostgreSQL  FastAPI AI Engine (Python, Port 8000)
(PostGIS)   └── Trained .joblib ML Models
```

---

## 🚀 Local Setup

### Prerequisites
- Node.js 18+
- Python 3.10+
- PostgreSQL 14+ with PostGIS

### 1. Backend
```bash
cd indiax-backend
npm install
# Set up .env (copy from .env.production template)
node ./node_modules/prisma/build/index.js generate
node ./node_modules/prisma/build/index.js migrate dev
node ./node_modules/prisma/build/index.js db seed
node ./node_modules/ts-node-dev/bin/ts-node-dev.js --respawn --transpile-only src/index.ts
```

### 2. AI Engine
```bash
cd indiax-ai-engine
pip install -r requirements.txt
python generate_datasets.py     # Generate 13,500 training records
python train_models.py          # Train all 7 ML models
uvicorn main:app --host 0.0.0.0 --port 8000
```

### 3. Frontend
```bash
cd frontend
npm install
node ./node_modules/vite/bin/vite.js
```

Open http://localhost:5173 — use **Demo Access** buttons to explore each role.

---

## ☁️ Deployment

### Frontend → Vercel
1. Import `frontend/` directory on [vercel.com](https://vercel.com)
2. Set environment variable: `VITE_API_URL=https://your-backend.onrender.com/api/v1`
3. Vercel auto-detects Vite — deploy.

### Backend → Render
1. New **Web Service** → connect GitHub repo
2. Root directory: `indiax-backend`
3. Build command: `npm install && node ./node_modules/prisma/build/index.js generate && node ./node_modules/prisma/build/index.js migrate deploy && node ./node_modules/typescript/bin/tsc`
4. Start command: `node dist/index.js`
5. Add environment variables from `.env.production` template.
6. Add **PostgreSQL** addon on Render — copy `DATABASE_URL` into env vars.

### AI Engine → Render
1. New **Web Service** → Python environment
2. Root directory: `indiax-ai-engine`
3. Build command: `pip install -r requirements.txt && python generate_datasets.py && python train_models.py`
4. Start command: `uvicorn main:app --host 0.0.0.0 --port 8000`

---

## 📁 Repository Structure

```
IndiaX/
├── frontend/                  # React + Vite + Tailwind SPA
│   ├── src/
│   │   ├── pages/             # Role dashboards, QR, Risk Intelligence
│   │   ├── context/           # AppContext — unified state & mock fallbacks
│   │   ├── components/        # Card, Badge, Button, ProgressBar, Modal, FarmMap
│   │   └── mocks/             # Seed demo data for offline mode
│   └── vercel.json
│
├── indiax-backend/            # Express.js TypeScript API
│   ├── src/
│   │   ├── modules/           # 19 API modules (auth, farms, crops, ai, ...)
│   │   ├── services/          # ai.service.ts, regulatory.service.ts
│   │   └── middleware/        # auth, rateLimiter, errorHandler
│   └── prisma/                # PostgreSQL/PostGIS schema + seed
│
└── indiax-ai-engine/          # Python FastAPI + ML Inference
    ├── generate_datasets.py   # Generates 13,500 agronomic training records
    ├── train_models.py        # Trains all 7 Scikit-Learn models
    ├── main.py                # FastAPI REST inference server
    ├── data/                  # Generated CSVs
    └── models/                # Trained .joblib artifacts
```

---

## 📊 Data Sources & Regulatory References

| Source | Role in IndiaX |
|---|---|
| **FSSAI Pesticide Data Repository** | MRL standards and chemical commodity pairings |
| **CIBRC Registration Database** | Approved pesticide active ingredients |
| **ICAR-NIVEDI AMU Tool** | Livestock antimicrobial use benchmarks |
| **WHO CIA/HPCIA Classifications** | Critically Important Antimicrobial categories |
| **WOAH ANIMUSE** | International AMR surveillance reference |
| **APEDA HortiNet** | Export traceability and residue monitoring reference |
| **National One Health Mission** | Cross-sector data integration mandate |

---

## ⚠️ Disclaimer

This is a **SIH 2026 Hackathon Prototype**. Synthetic demo data is used for demonstration. IndiaX does **not**:
- Replace laboratory testing or veterinary judgment
- Determine legal MRL values (these are from official regulatory sources)
- Prove or certify food safety without NABL-accredited laboratory results

---

## 🏆 Team

**Team IndiaX — SIH 2026**
