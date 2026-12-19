# FoodBridge: Technology Stack and System Architecture

Draft v1. Updated as design decisions are made. Related: [ROADMAP.md](../ROADMAP.md).

**Purpose:** connect food donors (restaurants, supermarkets, event organizers) with verified NGOs
and volunteers so surplus edible food is collected and delivered before it expires.
**Project type:** full-stack web application, built as a learning project.

## 1. Overview

Four kinds of users:

- **Donors** list surplus food with quantity, expiry time and pickup location.
- **NGOs** (verified by an admin) browse nearby donations and request them.
- **Volunteers** accept pickup assignments and deliver the food.
- **Admins** verify NGOs and oversee the platform.

Core capabilities: surplus listing, nearby search, request and approval, volunteer assignment,
pickup and delivery tracking, expiry handling and notifications, impact analytics.

### Design principles

- One language (TypeScript) across frontend, backend and worker.
- Industry-standard tools that are common in job requirements, rather than niche ones.
- Business rules live in the API; the frontend is only a client.
- PostgreSQL is the single source of truth; everything else (cache, queue) is disposable.
- Algorithms are pure functions, isolated from the database and HTTP so they can be tested and visualised.

## 2. System Architecture

```mermaid
flowchart TD
  B["Browser: React SPA<br/>TypeScript, Vite, React Router, TanStack Query"]
  A["API Server: Node.js + Express<br/>auth, authorization, validation,<br/>business rules, status workflow"]
  P[("PostgreSQL + PostGIS<br/>source of truth, transactions,<br/>geospatial queries")]
  R[("Redis<br/>job queue, cache<br/>(disposable data)")]
  W["Worker Process<br/>expiry jobs, notifications,<br/>scheduled tasks"]
  B -- "HTTPS, JSON (REST)" --> A
  A -- SQL --> P
  A -- "enqueue jobs" --> R
  W -- "reads / writes" --> P
  W -- "consumes jobs" --> R
```

| Component | Responsibility |
|---|---|
| Frontend (React SPA) | Role-specific dashboards, forms, map view, notifications. Talks only to the API, never to the database. |
| API server | Authenticates users, checks roles, validates input, enforces business rules and legal status transitions, exposes REST endpoints. |
| PostgreSQL + PostGIS | Stores all durable data. Transactions prevent two NGOs claiming the same donation; PostGIS answers "donations within N km". |
| Redis | Backs the background job queue and caches expensive analytics queries. Can be wiped without losing real data. |
| Worker | Work that must not block a request or must run on a schedule: expiring donations, expiry warnings, email and in-app notifications. |

## 3. Technology Stack

Status: **Installed** in the repository, **Phase N** planned, **Open** decision not yet made.

### 3.1 Language

TypeScript for frontend, backend, worker and shared types. One language across the stack; static
typing catches errors early; a baseline requirement in most JavaScript job listings.

### 3.2 Frontend

| Tool | Purpose | Status |
|---|---|---|
| React 19 | Component-based UI | Installed |
| Vite 8 | Dev server and production bundler | Installed |
| TypeScript 7 | Static typing | Installed |
| oxlint | Linting (ships with the Vite template) | Installed |
| React Router | Client-side page routing | Phase 1 |
| TanStack Query | Fetching and caching server data | Phase 2 |
| React Hook Form + Zod | Forms and validation | Phase 2 |
| Leaflet + OpenStreetMap | Maps (free, no API key) | Phase 3 |
| Recharts | Impact analytics charts | Phase 8 |
| Vitest + Testing Library | Component tests | Phase 9 |
| Playwright | End-to-end browser tests | Phase 9 |
| Prettier | Code formatting | Installed (root) |
| Styling approach | CSS modules or Tailwind | Open |

### 3.3 Backend

| Tool | Purpose | Status |
|---|---|---|
| Node.js 26 | Runtime | Installed |
| Express 5 | HTTP framework: routing, middleware, error handling | Installed |
| tsx | Run and watch TypeScript in development | Installed |
| Vitest | Unit and integration tests | Installed |
| cors | Cross-origin request control | Installed |
| Zod | Request validation | Phase 1 |
| bcrypt or argon2 | Password hashing | Phase 1 |
| JWT or sessions | Authentication tokens | Open |
| helmet + rate limiter | Security hardening | Phase 9 |
| BullMQ or pg-boss | Background job queue | Open |
| Nodemailer + Mailpit | Email, with a local dev inbox | Phase 6 |

**Why Express:** it is minimal, so routing, middleware and error handling are visible rather than
hidden behind a framework's conventions. A framework such as NestJS can be adopted later.

### 3.4 Data

| Tool | Purpose | Status |
|---|---|---|
| PostgreSQL | Primary relational database | Phase 1 |
| PostGIS | Geospatial extension for proximity queries | Phase 3 |
| Redis | Job queue and cache | Phase 6 |
| Data access layer | Prisma, Drizzle, or raw SQL with migrations | Open |

**Why PostgreSQL:** the data is strongly relational. Safe claiming needs transactions and row
locking, and proximity search needs spatial indexes. A document database would not teach these
concepts as directly.

### 3.5 Algorithms

Pure TypeScript functions in `backend/src/algorithms/`, each with tests and Big-O notes:

- Haversine distance and bounding-box filtering for proximity search (done)
- Priority queue (binary heap) to rank donations by urgency (done)
- Matching of donations to NGOs: greedy, compared with optimal assignment
- Route ordering for multi-stop pickups: nearest-neighbour, then 2-opt improvement
- Shortest path (Dijkstra or A*) for travel time

### 3.6 DevOps (deferred)

| Tool | Purpose | Status |
|---|---|---|
| Git + GitHub | Version control and pull requests | Phase 0 |
| Docker + Compose | Containers and local environment | Phase 10 |
| GitHub Actions | CI: lint, test, build images | Phase 11 |
| GitHub Container Registry | Container image storage | Phase 11 |
| Kubernetes (kind) + kubectl | Orchestration and local cluster | Phase 12 |
| Helm or Kustomize | Packaging Kubernetes manifests | Open |

## 4. Domain Model (first draft)

| Entity | Key fields and relationships |
|---|---|
| User | email, password hash, role (donor, ngo, volunteer, admin) |
| Organization | belongs to a user; address, location; verified flag for NGOs |
| Donation | donor, title, quantity and unit, category, expires_at, pickup lat/lng, status |
| Request | an NGO asks for a donation; one is approved and the others rejected |
| Assignment | a volunteer takes the pickup for an approved request |
| Event | audit log of every status change: who, when, from, to |
| Notification | message to a user with read/unread state |

### Donation status workflow

```
available → requested → approved → assigned → picked_up → delivered
    │            │           │          │
    └────────────┴───────────┴──────────┴──→ cancelled
available ──(expiry time passes)──→ expired
```

Illegal transitions are rejected in one central place in the API
([`backend/src/domain/donationStatus.ts`](../backend/src/domain/donationStatus.ts)), and every
transition is recorded in the Event table.

## 5. Repository Structure

```
foodbridge/
├── ROADMAP.md
├── docs/                  documentation
├── frontend/              React + Vite application
│   └── src/
├── backend/               Express API (worker added later)
│   └── src/
│       ├── server.ts
│       └── algorithms/    pure, tested logic
└── (later) docker-compose.yml, k8s/, .github/workflows/
```

## 6. Engineering Conventions

| Area | Convention |
|---|---|
| Branching | One feature = one branch (e.g. `feat/donation-list`) = one pull request into `main` |
| Commits | Prefixes: feat, fix, chore, docs, test |
| API design | REST and JSON, plural nouns (`/api/donations`), correct status codes, all input validated |
| Configuration | Environment variables only; `.env` is never committed |
| Schema changes | Always through migrations, never by hand |
| Testing | Algorithms, the status workflow and claim logic must have automated tests |

## 7. Development Environment

| Software | Needed for | This machine |
|---|---|---|
| Node.js + npm | Everything | Node 26.0.0, npm 12.2.2 |
| Git | Version control | 2.54.0 |
| PostgreSQL + PostGIS | Phases 1 and 3 | Not installed |
| Redis | Phase 6 | Not installed |
| GitHub CLI (gh) | Phase 0 | Not installed |
| Docker Desktop | Phase 10 | Not installed |
| kind + kubectl | Phase 12 | Not installed |

## 8. Open Decisions

| Decision | Options | Decide by |
|---|---|---|
| Data access | Prisma / Drizzle / raw SQL with migrations | Phase 1 |
| Authentication | JWT / server-side sessions | Phase 1 |
| Styling | CSS modules / Tailwind | Phase 1 |
| Job queue | BullMQ (Redis) / pg-boss (Postgres only) | Phase 6 |
| Kubernetes packaging | Helm / Kustomize | Phase 12 |
