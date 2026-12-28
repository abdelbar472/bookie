# Web Service — Next.js Frontend & BFF

`web` is the Bookie user-facing Next.js application. It also acts as a **Backend for Frontend (BFF)**: the browser calls same-origin `/api/bff/*` route handlers, which forward to the FastAPI services so backend URLs and auth headers stay on the server. Server components, metadata, and sitemaps call `web/lib/*` directly.

## Runtime

| Item | Value |
|------|-------|
| Container | `bookiev2-web` (`web/Dockerfile`, built from `./web`) |
| HTTP | Container `:3000`, host `127.0.0.1:3001` |
| Public URL | `NEXT_PUBLIC_SITE_URL` (compose sets `https://nita-solvolytic-robby.ngrok-free.dev`) |
| Backend URLs | `CATALOGUE_API_URL=http://catalogue:8001`, `CORE_API_URL=http://core:8000`, `DISCOVERY_API_URL=http://discovery:8002` |
| Depends on | `catalogue` (healthy), `core` (healthy) |
| Exposed by | `ngrok` → `web:3000` |
| Start locally | `cd web && npm install && npm run dev` (http://localhost:3000) |

Stack: Next.js 15 (App Router, React 19, TypeScript). Styling is plain scoped CSS in `app/globals.css` (no Tailwind in this app).

## Layout

| Path | Responsibility |
|------|----------------|
| `app/page.tsx`, `app/books/`, `app/authors/`, `app/series/` | Home, catalogue browsing, book/author/series detail pages, `/books/[id]/similar` recommendations |
| `app/users/[username]/page.tsx`, `app/profile/page.tsx` | Reader profiles and own profile editor |
| `components/profile-view.tsx` | Letterboxd-style profile: poster-wall backdrop, stats, tabs (Overview/Books/Reviews/Shelves), per-book reading progress, `ShareMenu` in hero |
| `app/shelves/page.tsx`, `app/shelves/[id]/page.tsx` | Public shelf directory and shelf detail; 403 private-shelf state ("This shelf is private"), owner attribution, `ShareMenu` |
| `app/reading/progress/page.tsx`, `app/reading/quotes/page.tsx` | Reading progress and quote tools |
| `app/import/goodreads/page.tsx` | Goodreads import UI |
| `app/share/reading-card/`, `app/share/shelf/`, `app/share/profile/` | Card-only share routes; `.rc-only-shell` hides site header/footer/back-to-top |
| `app/share/entity-card-view.tsx` | Shared shelf/profile dark-navy card renderer |
| `components/share-menu.tsx` | Share menu: native share, copy page link, copy card link, open share card |
| `app/api/og/reading-card/route.tsx` | Dynamic SVG Open Graph images (`type=review`, `shelf`, `profile`, …) |
| `components/review-card.tsx` | Single `<ReviewCard />` implementation: dark-navy card, large serif quote, amber fractional stars, cover right (stacked on mobile), avatar/title fallbacks, Like toggle, Copy review |
| `app/api/bff/{catalogue,core,discovery}/[...path]/route.ts` | BFF proxies |
| `app/api/metrics/route.ts`, `app/api/metrics/record/route.ts`, `app/api/import/goodreads/route.ts` | Frontend metrics and import API |
| `app/sitemap.ts`, `app/robots.ts`, `middleware.ts` | SEO feeds, robots rules, request middleware |
| `lib/{catalogue,core,discovery,reading,social,frontendMetrics}.ts` | Server-side API clients and shared types/helpers |
| `components/cover-image.tsx` | Cover rendering with fallbacks |

## BFF endpoints

- `/api/bff/catalogue/<path>` → `${CATALOGUE_API_URL}/api/v1/catalogue/<path>`
- `/api/bff/core/<path>` → `${CORE_API_URL}/api/v1/<path>` (forwards `Authorization` header; includes `/login`, `/register`, `/logout`, `/me`)
- `/api/bff/discovery/<path>` → `${DISCOVERY_API_URL}/api/v1/discovery/<path>`

Auth tokens are kept in `localStorage` and sent as `Authorization: Bearer <token>` on authenticated requests.

## Scoped CSS conventions

All new UI styling is isolated via class prefixes in `app/globals.css`:
- `.rc-*` — review, shelf, and profile share cards; `body:has(.rc-only-shell)` hides site chrome on card-only share pages
- `.lp-*` — dark Letterboxd-inspired reader profile (`#14181c` charcoal, `#f5b942` amber)
- `.sa-*` — share menu (`ShareMenu`)

## Share features

- **Reading cards:** `/share/reading-card?...` accepts the existing `type`, `title`, `quote`, `cover`, `rating`, `likes`, etc. params unchanged; Like toggles `0 ↔ 1`, Copy review copies quote + attribution + rating.
- **Shelf & profile sharing:** `ShareMenu` on public shelves and reader profiles produces `/share/shelf?...` and `/share/profile?...` card-only links, with OG images generated at `/api/og/reading-card`.
- **Per-book progress:** public `GET /api/v1/reading/progress/users/{user_id}` feeds status pills, progress bars, "Currently reading", and stats on every reader profile, not only the owner's.

## SEO

Server-rendered `generateMetadata` on book/author/series pages, `schema.org/Book` JSON-LD, `/books/[id]/similar`, and `sitemap.ts` backed by catalogue sitemap endpoints. `robots.ts` points to `sitemap.xml` and disallows `/api/`.

## Health

Compose checks `wget -q --spider http://127.0.0.1:3000/` inside the container. Prometheus also scrapes `web:3000/metrics` in the `bookiev2-services` job.
