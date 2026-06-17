# Temu Scraper Chrome Extension — Project Plan

## Why a Chrome Extension?
Building a standalone scraper for Temu is expensive and fragile: it requires rotating proxies, headless browser farms, and constant maintenance as Temu's anti-bot measures evolve. A Chrome extension runs inside the user's own authenticated browser session, bypasses most bot detection, and costs nothing to operate.

---

## Core Features

### 1. Product Page Scraper
Scrape a single product's full detail page.

**Data fields to capture:**
- Product title & subtitle
- Current price, original price, discount %
- Currency
- All product images (URLs)
- Product ID / SKU
- Category & subcategory breadcrumb
- Star rating & review count
- Sold count / popularity signal
- Seller / store name
- Shipping info (estimated delivery, cost)
- Product variants (size, color, quantity) and per-variant pricing
- Product description
- URL & timestamp of scrape

### 2. Search Results Scraper
Scrape a search results listing page, with full pagination support.

**Behavior:**
- Detect and scrape the current page's product cards
- Auto-click "next page" or scroll-to-load-more to continue pagination
- User sets a max page limit (e.g., stop after 10 pages) to avoid runaway sessions
- Show live progress counter: "Page 3/10 — 240 products collected"
- Handles both infinite scroll and numbered pagination

**Data fields per card:**
- Title, price, original price, discount %
- Thumbnail image URL
- Rating, review count
- Product URL
- Sponsored/ad flag

### 3. Category Page Scraper
Same as search scraper but triggered on Temu category browse pages, with the same pagination handling.

### 4. Bulk Product Scraper (from URL list)
User pastes or imports a list of product URLs → extension opens each in a background tab, scrapes it, closes the tab, and moves to the next. Configurable delay between tabs (default 2–3s) to stay under rate limits.

---

## Data Export

| Format | Detail |
|--------|--------|
| CSV    | Flat rows, one product per row; variant rows expanded |
| JSON   | Full nested structure including image arrays and variants |
| Excel (XLSX) | Optional stretch goal via SheetJS |

Export options:
- Export all collected data
- Export selected rows only (checkbox UI)
- Append to a previous export file vs overwrite

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Popup / Options UI | React 18 + TypeScript |
| Build tool | Vite + `vite-plugin-web-extension` |
| Styling | Tailwind CSS |
| Content scripts | Vanilla JS (plain JS only — no React in page context) |
| Service worker | Vanilla JS |
| Storage | IndexedDB via `idb` library |
| CSV export | Papa Parse |
| JSON export | Native `JSON.stringify` |
| XLSX export | SheetJS (stretch goal) |

---

## Extension Architecture (Manifest V3)

```
temu-scraper-extension/
├── manifest.json                   # MV3, permissions: tabs, storage, downloads, scripting
├── vite.config.ts                  # Vite + vite-plugin-web-extension config
├── package.json
├── tsconfig.json
├── src/
│   ├── background/
│   │   └── service-worker.ts       # Coordinates tab management, bulk jobs, message routing
│   ├── content/
│   │   ├── product.ts              # Injected on product detail pages (plain JS/TS)
│   │   ├── search.ts               # Injected on search/category pages (plain JS/TS)
│   │   └── shared.ts               # DOM helpers, field extractors
│   ├── popup/
│   │   ├── index.html
│   │   ├── main.tsx                # React entry point
│   │   ├── App.tsx                 # Tab layout (Scrape / Data / Export / Settings)
│   │   └── components/
│   │       ├── ScrapeTab.tsx
│   │       ├── DataTable.tsx
│   │       ├── ExportTab.tsx
│   │       └── SettingsTab.tsx
│   ├── options/
│   │   ├── index.html
│   │   └── main.tsx                # React entry point for options page
│   └── utils/
│       ├── parser.ts               # Data normalization & cleaning
│       ├── exporter.ts             # CSV/JSON export logic
│       ├── storage.ts              # IndexedDB wrapper via idb
│       └── types.ts                # Shared TypeScript interfaces
└── dist/                           # Built output — load this folder in Chrome
```

**Message flow:**
- React Popup → Service Worker: start/stop/export commands via `chrome.runtime.sendMessage`
- Content Script → Service Worker: scraped data payloads via `chrome.runtime.sendMessage`
- Service Worker → IndexedDB: persist results via `idb`
- Service Worker → React Popup: progress updates via `chrome.runtime.onMessage`

---

## Storage

Use **IndexedDB** (via a thin wrapper) for local persistence:
- `products` store: keyed by product ID + scrape timestamp
- `sessions` store: groups scrapes into named sessions (e.g., "search: running shoes 2026-06-17")
- Deduplication: if same product ID scraped again, update the record rather than duplicate
- Data is retained until the user manually clears it or exports

---

## UI — Popup

**Tab 1: Scrape**
- Detect current page type (product / search / category / unsupported) and show the relevant action button
- "Scrape This Product" / "Scrape Search Results" with page-limit input
- Live status: progress bar + count
- Stop button

**Tab 2: Data**
- Table view of all collected products (sortable columns: price, rating, date)
- Search/filter bar (by keyword, price range, min rating)
- Row checkboxes for selective export
- "Clear all" button

**Tab 3: Export**
- Format selector (CSV / JSON)
- Scope selector (all / selected / current session)
- Download button

**Tab 4: Settings**
- Delay between requests (ms): slider, default 2000ms
- Max pages per search scrape
- Auto-deduplicate toggle
- Clear stored data

---

## Anti-Detection & Reliability

- All scraping runs inside the user's actual browser session — no separate HTTP client
- Configurable delay between actions (avoids burst rate-limits)
- Randomize delay with ±20% jitter
- Do not inject scripts that modify page behavior visibly
- Graceful fallback: if a selector is missing, log the field as `null` rather than crash
- Retry logic: if a product tab fails to load within 15s, skip and log the URL as failed

---

## Error Handling

- Per-field null safety: missing DOM nodes produce `null`, not exceptions
- Session error log: failed URLs collected and exportable as a separate CSV
- Popup shows warning banner if scrape partially failed
- Content script version-checks the page structure; if Temu changes their DOM, show a "selectors may be outdated" warning

---

## Phased Delivery

| Phase | Scope |
|-------|-------|
| 1 | Product page scraper + basic popup + CSV/JSON export |
| 2 | Search page scraper + pagination + IndexedDB storage |
| 3 | Data table UI with filter/sort + session management |
| 4 | Bulk URL scraper + settings page |
| 5 | (Stretch) Price change alerts, XLSX export |

---

## Permissions Required (manifest.json)

```json
"permissions": ["tabs", "storage", "downloads", "scripting", "activeTab"],
"host_permissions": ["https://www.temu.com/*"]
```

---

## Known Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Temu changes DOM structure | Modular selectors in `shared.js`; easy to patch one file |
| User gets rate-limited | Configurable delay + jitter; default is conservative |
| Large datasets slow the popup | Paginated table UI; IndexedDB keeps data off the main thread |
| MV3 service worker sleeps | Keep-alive ping from popup while scrape is active |
