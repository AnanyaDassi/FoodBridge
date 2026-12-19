# FoodBridge Roadmap

Build order, derived from the phase numbers in the architecture document. Phases marked
*(proposed)* were not specified in the document and are a suggested grouping of its capabilities.

| Phase | Goal | Tools introduced |
|---|---|---|
| 0 | Project setup | Git + GitHub, `gh`, Prettier, scaffold (done: frontend, backend, algorithms folder) |
| 1 | Accounts and donation listing | React Router, Zod, bcrypt/argon2, PostgreSQL, data access layer, auth (decide) |
| 2 | Forms and server state | TanStack Query, React Hook Form + Zod |
| 3 | Nearby search and map | PostGIS, Leaflet + OpenStreetMap, Haversine and bounding box |
| 4 | Request and approval *(proposed)* | Transactions and row locking so two NGOs cannot claim one donation |
| 5 | Volunteer assignment and delivery tracking *(proposed)* | Assignment, pickup and delivery status, Event audit log |
| 6 | Expiry handling and notifications | Redis, job queue (BullMQ or pg-boss), worker process, Nodemailer + Mailpit |
| 7 | Matching and routing algorithms *(proposed)* | Priority queue, greedy vs optimal matching, nearest-neighbour + 2-opt, Dijkstra/A* |
| 8 | Impact analytics | Recharts, Redis cache |
| 9 | Hardening and tests | Vitest + Testing Library, Playwright, helmet, rate limiter |
| 10 | Containers | Docker + Compose |
| 11 | CI | GitHub Actions (lint, test, build images), GitHub Container Registry |
| 12 | Orchestration | Kubernetes (kind) + kubectl, Helm or Kustomize |

## Open decisions

| Decision | Options | Decide by |
|---|---|---|
| Data access | Prisma / Drizzle / raw SQL with migrations | Phase 1 |
| Authentication | JWT / server-side sessions | Phase 1 |
| Styling | CSS modules / Tailwind | Phase 1 |
| Job queue | BullMQ (Redis) / pg-boss (Postgres only) | Phase 6 |
| Kubernetes packaging | Helm / Kustomize | Phase 12 |

## Already done in the scaffold

- Frontend: React 19, Vite 8, TypeScript 7, oxlint, API health check through a dev proxy.
- Backend: Express 5, tsx, Vitest, cors, `GET /api/health`.
- `backend/src/algorithms/`: Haversine distance, bounding box and radius search, binary-heap priority queue.
- `backend/src/domain/donationStatus.ts`: central status transition rules, with tests.
