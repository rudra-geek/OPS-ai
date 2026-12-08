# OPSai (Orion)

Full-stack AI operations and incident management platform featuring a React/Vite/Electron frontend (`orion/`) and a **FastAPI** backend (`backend/`) fronted by **NGINX**, **MySQL**, and **Redis**.

## Architecture

1. **NGINX (`nginx/nginx.conf`)** — Front door handling HTTPS, serving the built `orion/dist` frontend, and reverse-proxying `/api/` requests to the FastAPI API Gateway.
2. **API Gateway (`backend/gateway/app.py`)** — Validates JWTs, checks Redis for revoked/logged-out tokens, enforces per-user rate limits (default `100 req/min`), and routes requests using Service Discovery + Circuit Breakers.
3. **Service Discovery (`backend/registry/app.py`)** — Dynamic service registry where microservices register, send heartbeats, and resolve by name (e.g. `incident-service`).
4. **Config Server (`backend/config_server/app.py`)** — Centralized YAML configuration (`backend/config_repo/config.yaml`) supporting runtime reloads (`POST /api/config/refresh`) without rebuilding.
5. **FastAPI Domain Services (`backend/services/`)**:
   - **Auth (`/api/auth`)** — Register, login (signed JWT), logout (Redis token revocation), `/me`.
   - **Services (`/api/services`)** — Monitored service catalog with Redis caching.
   - **Incidents (`/api/incidents`)** — Incident lifecycle + automated triage protected by distributed Redis locks.
   - **Approvals (`/api/approvals`)** — Operational change approvals with RBAC (`admin` / `approver`).
   - **Policies (`/api/policies`)** — Governance & remediation policy rules and evaluation.
   - **AI (`/api/ai`)** — AI incident analysis protected by an async **Circuit Breaker** with automatic fallback.
   - **Messaging (`/api/messaging`)** — **Kafka** event stream (logs/metrics/events with multi-consumer groups and offset replay) and **RabbitMQ** task queue (retries + Dead-Letter Queue).
6. **Storage (`backend/shared/`)** — SQLAlchemy ORM (`MySQL` in Docker, `SQLite` fallback locally) and `Redis` (with automatic in-memory fallback locally).

## Project Structure

```text
OPSai/
├── backend/
│   ├── main.py                  # Unified FastAPI entrypoint
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── config_repo/config.yaml  # Central configuration & feature flags
│   ├── config_server/           # Dynamic Config Server
│   ├── gateway/                 # JWT + Rate Limit + Proxy middleware
│   ├── registry/                # Service Discovery registry
│   ├── services/                # Auth, Services, Incidents, Approvals, Policies, AI
│   ├── shared/                  # DB, ORM models, Redis store, Security, Circuit Breaker
│   └── tests/                   # Backend test suite
├── nginx/
│   └── nginx.conf               # HTTPS & reverse proxy config
├── orion/                       # React + Vite + Electron frontend
├── docker-compose.yml           # NGINX + FastAPI + MySQL + Redis
├── .env.example                 # Environment variable template
└── .gitignore
```

## Setup

1. Copy `.env.example` to `.env` and fill in your secrets (`JWT_SECRET`, `MYSQL_PASSWORD`, `AI_PROVIDER_API_KEY`, etc.):

   ```bash
   cp .env.example .env
   ```

2. Never commit `.env` — it is already listed in `.gitignore`.

## Running Locally (Zero-Config Dev)

Start the FastAPI backend (automatically uses local SQLite and in-memory Redis fallback if MySQL/Redis are not running):

```bash
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

Interactive API docs will be available at `http://127.0.0.1:8000/docs`.

Start the frontend:

```bash
npm run dev
```

## Running with Docker Compose

Build the frontend (`npm run build`), place TLS certs in `nginx/certs/` (`server.crt` and `server.key`), and start the full stack:

```bash
docker compose up --build
```
