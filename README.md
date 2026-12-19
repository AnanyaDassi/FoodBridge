# FoodBridge

Food surplus redistribution platform. Connects donors (restaurants, supermarkets, event
organizers) with verified NGOs and volunteers so surplus edible food is collected and delivered
before it expires. A full-stack TypeScript learning project.

See [docs/TECH_STACK.md](docs/TECH_STACK.md) for the architecture and [ROADMAP.md](ROADMAP.md) for
the build order.

## Quick start

```bash
npm install                       # root tooling (Prettier)
npm --prefix backend install
npm --prefix frontend install

npm run dev:api                   # API on http://localhost:3000  (GET /api/health)
npm run dev:web                   # SPA on http://localhost:5173  (proxies /api to the API)
npm test                          # backend unit tests
```

Copy `.env.example` to `.env` for local configuration. `.env` is never committed.

## Layout

```
foodbridge/
├── ROADMAP.md
├── docs/                  documentation
├── frontend/              React + Vite application
└── backend/               Express API (worker added later)
    └── src/
        ├── server.ts      entry point
        ├── app.ts         Express app factory (testable)
        ├── domain/        status workflow and business rules
        └── algorithms/    pure, tested logic
```

## Conventions

- One feature = one branch (`feat/donation-list`) = one pull request into `main`.
- Commit prefixes: `feat`, `fix`, `chore`, `docs`, `test`.
- REST + JSON, plural nouns (`/api/donations`), correct status codes, all input validated.
- Configuration via environment variables only. Schema changes only through migrations.
- Algorithms, the status workflow and claim logic must have automated tests.
