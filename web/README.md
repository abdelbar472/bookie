# Bookie Web (Next.js BFF)

Next.js frontend for Bookie. It uses a **BFF (Backend for Frontend)** layer:

- **Browser → Next.js**: client-side requests go to `web/app/api/bff/*` (Next.js Route Handlers).
- **Next.js BFF → backend services**: the BFF proxies to FastAPI services (`catalogue`, `core`, `discovery`).
- **Server components / sitemap / metadata**: call backend services directly on the server via `web/lib/*`.

This keeps backend URLs/keys server-side and gives the frontend a single origin.

## Setup

```bash
cd web
npm install
copy .env.example .env.local
npm run dev
```

Open http://localhost:3000.

## Env

See `.env.example`.

- `CATALOGUE_API_URL` (server-only): catalogue FastAPI base URL, default `http://127.0.0.1:8001`
- `CORE_API_URL` (server-only): core FastAPI base URL, default `http://127.0.0.1:8000`
- `DISCOVERY_API_URL` (server-only): discovery FastAPI base URL, default `http://127.0.0.1:8002`
- `NEXT_PUBLIC_SITE_URL`: public site URL for sitemap/canonical metadata

## Auth

- `GET/POST /api/bff/core/login` — email/username + password, returns access + refresh tokens
- `GET/POST /api/bff/core/register` — create a new account
- `GET/POST /api/bff/core/logout` — revoke refresh token
- `GET /api/bff/core/me` — current user profile (Bearer token required)
- Tokens are stored in `localStorage` and sent as `Authorization: Bearer <token>` on authenticated requests.
- Protected routes: `/login`, `/register` (public); everything else requiring a user needs a valid token.

## UI

- Responsive earth-tone design with Georgia serif typeface
- **Dark mode** toggle in the navbar (persisted in `localStorage`, respects system preference)
- Main navigation (Home, Books, English, Arabic, All, Login/Register or Logout + Grafana)
- Home page with hero section and recently added books
- Books list with pagination, language filter, and empty states
- Book detail pages with cover, metadata, JSON-LD, OG/Twitter tags, and "See books like this"
- "Books like this" recommendation pages powered by discovery semantic search
- Author pages with bio, Wikipedia link, and books search
- Series pages with description and books search
- Back-to-top button, loading skeletons, focus indicators

## SEO

- Book/author/series pages use server-rendered metadata (`generateMetadata`).
- Book pages include JSON-LD (`schema.org/Book`) and a "books like this" page (`/books/[id]/similar`) powered by discovery semantic search.
- `app/sitemap.ts` builds sitemap entries from catalogue sitemap endpoints (`/api/v1/catalogue/sitemap/*`), including similar-book pages.
- `app/robots.ts` exposes `sitemap.xml` and blocks `/api/`.

## BFF endpoints

- `GET/POST/... /api/bff/catalogue/<catalogue-path>`
  - Example: `/api/bff/catalogue/books?limit=10&language=en`
  - Proxies to: `${CATALOGUE_API_URL}/api/v1/catalogue/<catalogue-path>`
- `GET/POST/... /api/bff/core/<core-path>`
  - Example: `/api/bff/core/auth/login`
  - Proxies to: `${CORE_API_URL}/api/v1/<core-path>` (forwards `Authorization` header)
- `GET/POST/... /api/bff/discovery/<discovery-path>`
  - Example: `/api/bff/discovery/vectors/books/search?q=dune`
  - Proxies to: `${DISCOVERY_API_URL}/api/v1/discovery/<discovery-path>`

## Monitoring

- **Grafana**: http://localhost:3000 (admin / secret123) — Prometheus datasource pre-provisioned, Bookiev2 dashboard available.
- **Prometheus**: http://localhost:9090 — scrapes metrics-exporter on :9115.
