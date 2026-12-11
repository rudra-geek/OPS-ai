# OPSai (Orion)

Full-stack AI operations and incident management platform featuring a **React + TypeScript + Electron** desktop/web app (`orion/`) and a **FastAPI** backend (`backend/`) fronted by **NGINX**, **MySQL**, **Redis**, **Kafka**, and **RabbitMQ**.

## Architecture

1. **NGINX (`nginx/nginx.conf`)** — Front door handling HTTPS, serving the built `orion/dist` frontend, and reverse-proxying `/api/` requests to the FastAPI API Gateway.
2. **API Gateway (`backend/app/services/gateway.py`)** — Validates JWTs, checks Redis for revoked/logged-out tokens, enforces per-user rate limits (default `100 req/min`), and routes requests using Service Discovery + Circuit Breakers.
3. **Service Discovery (`backend/app/services/registry.py`, `/api/registry`)** — Dynamic service registry where microservices register, send heartbeats, and resolve by name.
4. **Config Server (`backend/app/core/config.py`, `/api/config`)** — Centralized YAML configuration (`backend/config_repo/config.yaml`) supporting runtime reloads (`POST /api/config/refresh`) without rebuilding.
5. **FastAPI Domain APIs (`backend/app/api/`)**:
   - **Auth (`/api/auth`)** — Register, login (signed JWT), logout (Redis token revocation), `/me`.
   - **Services (`/api/services`)** — Monitored service catalog with Redis caching.
   - **Incidents (`/api/incidents`)** — Incident lifecycle + automated triage protected by distributed Redis locks.
   - **Approvals (`/api/approvals`)** — Operational change approvals with RBAC (`admin` / `approver`).
   - **Policies (`/api/policies`)** — Governance & remediation policy rules and evaluation.
   - **AI (`/api/ai`)** — AI incident analysis protected by an async **Circuit Breaker** (`backend/app/utils/circuit_breaker.py`) with automatic fallback.
   - **Messaging (`/api/messaging`)** — **Kafka** event stream (logs/metrics/events with multi-consumer groups and offset replay) and **RabbitMQ** task queue (retries + Dead-Letter Queue).
6. **Desktop App & Floating Pet (`orion/`)** — Minimal monochrome AI workspace with an always-on-top **OPSai Pet** (`Launch Pet` button in the searchbar) supporting screen observation and quick commands.

## Project Structure

```text
OPSai/
├── backend/
│   ├── app/
│   │   ├── main.py              # Unified FastAPI entrypoint
│   │   ├── core/                # Config Server, Security (JWT/bcrypt), SQLAlchemy DB
│   │   ├── models/              # ORM models (User, ServiceEntry, Incident, Approval, Policy)
│   │   ├── schemas/             # Pydantic request/response schemas
│   │   ├── api/                 # FastAPI routers (auth, services, incidents, approvals, policies, ai, messaging, registry)
│   │   ├── services/            # API Gateway & Service Discovery
│   │   ├── workers/             # Kafka & RabbitMQ messaging brokers
│   │   └── utils/               # Redis store & Circuit Breaker
│   ├── config_repo/config.yaml  # Central configuration & feature flags
│   ├── tests/                   # Backend test suite
│   ├── Dockerfile
│   ├── requirements.txt
│   └── .env.example
├── nginx/
│   └── nginx.conf               # HTTPS & reverse proxy config
├── orion/                       # React + Vite + Electron frontend & OPSai Pet
├── docker-compose.yml           # NGINX + FastAPI + MySQL + Redis + Kafka + RabbitMQ
├── .env.example
└── .gitignore
```

## Setup

1. Copy `.env.example` to `.env` (in root or `backend/`) and set your secrets (`JWT_SECRET`, `MYSQL_PASSWORD`, `AI_PROVIDER_API_KEY`, etc.):

   ```bash
   cp backend/.env.example .env
   ```

2. Never commit `.env` — it is already ignored by `.gitignore`.

## Running Locally (Zero-Config Dev)

Start the FastAPI backend (automatically uses local SQLite and in-memory fallbacks when MySQL/Redis/Kafka/RabbitMQ are not running):

```bash
pip install -r backend/requirements.txt
uvicorn backend.app.main:app --reload --port 8000
```

Interactive API docs: `http://127.0.0.1:8000/docs`

Start the frontend / Electron desktop app:

```bash
npm run dev
```

## Running with Docker Compose

Build the frontend (`npm run build`), place TLS certs in `nginx/certs/` (`server.crt` and `server.key`), and start the full stack:

```bash
docker compose up --build
```
