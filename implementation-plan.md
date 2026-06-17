# Temu Scraper Chrome Extension — Implementation Plan

## Tech Stack (Reference)

| Layer | Technology |
|-------|-----------|
| Popup / Options UI | React 18 + TypeScript |
| Build tool | Vite + `vite-plugin-web-extension` |
| Styling | Tailwind CSS |
| Content scripts | Vanilla TypeScript (no React) |
| Service worker | Vanilla TypeScript |
| Storage | IndexedDB via `idb` |
| CSV export | Papa Parse |
| JSON export | Native `JSON.stringify` |
| XLSX export | SheetJS (Phase 5 only) |

---

## Phase 1 — Project Scaffold & Single Product Scraper

**Goal:** Load the extension in Chrome, open it on a Temu product page, click a button, and get a downloaded JSON/CSV file.

### 1.1 Project Setup
- [x] Initialize project with Vite + React + TypeScript template
- [x] Install dependencies: `vite-plugin-web-extension`, `idb`, `papaparse`, `tailwindcss`
- [x] Configure `vite.config.ts` for MV3 multi-entry build (popup + content scripts + service worker)
- [x] Write `manifest.json` (MV3) with permissions: `tabs`, `storage`, `downloads`, `scripting`, `activeTab`
- [x] Set `host_permissions` to `https://www.temu.com/*`
- [x] Configure `tsconfig.json`
- [x] Verify extension loads in Chrome (`chrome://extensions` → Load unpacked → `dist/`)

### 1.2 Shared Types
- [x] Create `src/utils/types.ts` with TypeScript interfaces:
  - `Product` — all product detail fields
  - `ProductCard` — search result card fields
  - `ScrapeSession` — session metadata
  - `ScrapeMessage` — chrome message payloads
  - `AppSettings` — user settings shape

### 1.3 Product Content Script (`src/content/product.ts`)
- [x] Create `src/content/shared.ts` — safe DOM query helpers (`getText`, `getAttr`, `getAll`)
- [x] Write selectors for all product page fields:
  - Title, subtitle
  - Current price, original price, discount %
  - Currency
  - All image URLs
  - Product ID / SKU
  - Category breadcrumb
  - Star rating, review count
  - Sold count
  - Seller / store name
  - Shipping info
  - Variants (size, color) and per-variant pricing
  - Product description
  - Page URL + scrape timestamp
- [x] Per-field null safety: missing nodes return `null`, never throw
- [x] Listen for `chrome.runtime.onMessage` → `{ action: 'SCRAPE_PRODUCT' }`
- [x] Reply with scraped `Product` object

### 1.4 Service Worker (`src/background/service-worker.ts`)
- [x] Set up `chrome.runtime.onMessage` listener
- [x] Handle `SCRAPE_PRODUCT` action: inject content script into active tab, collect result
- [x] Handle `EXPORT` action: trigger CSV or JSON download via `chrome.downloads`
- [x] Basic error handling: catch injection failures, reply with `{ error: string }`

### 1.5 Export Utility (`src/utils/exporter.ts`)
- [x] `toCSV(products: Product[]): string` using Papa Parse
- [x] `toJSON(products: Product[]): string` using `JSON.stringify`
- [x] `downloadFile(content: string, filename: string, mimeType: string)` using Blob + anchor

### 1.6 Popup UI — Phase 1 (minimal)
- [x] `src/popup/main.tsx` — React root
- [x] `src/popup/App.tsx` — single view (no tabs yet)
- [x] Detect current tab URL; show badge: "Product Page" / "Unsupported Page"
- [x] "Scrape This Product" button → sends `SCRAPE_PRODUCT` message to service worker
- [x] Show result count or success message
- [x] Format selector: CSV / JSON radio buttons
- [x] "Download" button → sends `EXPORT` message

**Phase 1 Exit Criteria:**
- [x] Extension loads without errors (`npm run build` → clean `dist/`)
- [x] On a Temu product page, clicking "Scrape This Product" produces a downloadable CSV and JSON

> **Known gap (pre-Phase 2 fix):** Title and images captured correctly. Price, rating, productId, variants, seller, and shipping return `null` — Temu uses obfuscated/dynamic class names that don't match generic selectors. Selectors in `src/content/product.ts` need to be updated by inspecting the live DOM.

---

## Phase 2 — Search & Category Scraper + Pagination

**Goal:** Scrape multiple products from a search results or category page, page by page, with live progress shown in the popup.

### 2.1 Search Content Script (`src/content/search.ts`)
- [x] Write selectors for search result card fields:
  - Title, price, original price, discount %
  - Thumbnail image URL
  - Rating, review count
  - Product URL
  - Sponsored/ad flag
- [x] `scrapeCurrentPage(): ProductCard[]` — extract all visible cards
- [x] Pagination handler:
  - Detect page type: infinite scroll vs numbered pagination
  - Infinite scroll: trigger scroll-to-bottom, wait for new cards to load
  - Numbered pagination: detect and click "next page" button
- [x] Listen for `{ action: 'START_SCRAPE', maxPages: number }`
- [x] Loop: scrape page → send batch to service worker → advance to next page → repeat until `maxPages` reached or no next page
- [x] Send `{ action: 'SCRAPE_BATCH', page, totalPages, cards }` updates after each page

### 2.2 Service Worker Updates
- [x] Handle `SCRAPE_SEARCH` message: inject `search.ts` into active tab
- [x] Handle `SCRAPE_BATCH` messages: accumulate `ProductCard[]` + forward `PROGRESS` to popup via `chrome.runtime.sendMessage`
- [x] Handle `STOP_SCRAPE` message: forward to content script to abort loop
- [x] Handle `GET_SCRAPE_STATE` message: return current scrape state (for popup restore on reopen)

### 2.3 Parser Utility (`src/utils/parser.ts`)
- [x] Normalize prices: strip currency symbols, convert to float
- [x] Normalize ratings: convert "4.8 stars" → `4.8`
- [x] Clean titles: trim whitespace, remove excess newlines
- [x] Deduplicate by product URL within a session

### 2.4 Popup UI — Phase 2
- [x] Add page-limit input field (number, default 10, min 1)
- [x] Show "Scrape Search Results" button when on a search/category page
- [x] Live progress display: "Page 3 / 10 — 240 products collected"
- [x] Progress bar (width = currentPage / maxPages × 100%)
- [x] "Stop" button: sends `STOP_SCRAPE` message

**Phase 2 Exit Criteria:**
- On a Temu search page, extension scrapes N pages automatically
- Popup shows live page + count progress
- Stop button halts scraping mid-run
- All collected cards exportable as CSV/JSON

---

## Phase 3 — IndexedDB Storage + Data Table UI

**Goal:** Persist all scraped data locally across popup open/close cycles. View, filter, and sort it in the popup.

### 3.1 Storage Utility (`src/utils/storage.ts`)
- [x] Open IndexedDB database `temu-scraper` with two object stores:
  - `products` — keyed by `storeKey` (sessionId::url); indexes on `sessionId`, `price`, `rating`
  - `sessions` — keyed by `sessionId`; stores session metadata (name, date, type, count)
- [x] Implement:
  - `saveProducts(sessionId, products[])` — bulk insert with deduplication (upsert by storeKey)
  - `getProducts(filters?)` — query with optional price range, rating, keyword, sessionId filters
  - `getSessions()` — list all sessions sorted newest-first
  - `deleteSession(sessionId)` — remove session + its products
  - `clearAll()` — wipe both stores

### 3.2 Service Worker — Persist to IndexedDB
- [x] On `SCRAPE_BATCH`: call `storage.saveProducts()` and `updateSession()` (fire-and-forget async)
- [x] On `SCRAPE_COMPLETE` / `STOP_SCRAPE`: finalize session (set endedAt, pageCount)
- [x] Active sessionId persisted via `chrome.storage.session` to survive SW restarts

### 3.3 Session Management
- [x] Auto-name sessions: `"Product: {title} — {date}"` or `"Search: {query} — {date}"`
- [x] Store session start/end time, page count, product count, scrape type
- [x] Product-page scrapes create their own single-product session

### 3.4 Popup UI — Tab Layout
- [x] Refactor `App.tsx` to 4-tab layout: **Scrape | Data | Export | Settings**
- [x] Use Tailwind for tab navigation styling

### 3.5 Data Tab (`src/popup/components/DataTable.tsx`)
- [x] Fetch and display all products from IndexedDB on mount
- [x] Table columns: Title, Price, Original Price, Discount %, Rating, Reviews, URL, Scraped At
- [x] Sortable column headers (click to sort asc/desc)
- [x] Search/filter bar:
  - Keyword filter (matches title)
  - Price range: min/max inputs
  - Min rating: dropdown (Any / 4+ / 4.5+)
- [x] Row checkboxes for selective export
- [x] "Select all" / "Deselect all" checkbox in header (per-page)
- [x] "Clear all data" button with confirmation dialog
- [x] Session filter dropdown: show products from a specific session or all
- [x] Delete session button with confirmation dialog
- [x] Pagination: 50 rows per page
- [x] Auto-refresh on SCRAPE_COMPLETE message
- [x] Export selected (or all) directly from DataTable as CSV/JSON

**Phase 3 Exit Criteria:**
- Scraped data persists after popup is closed and reopened
- Data table loads from IndexedDB, supports filtering and sorting
- Individual rows can be selected for export

---

## Phase 4 — Export Tab, Settings Tab & Bulk URL Scraper ✅ COMPLETE

**Goal:** Complete the popup UI and add power-user bulk scraping from a URL list.

### 4.1 Export Tab (`src/popup/components/ExportTab.tsx`)
- [x] Format selector: CSV / JSON (radio buttons)
- [x] Scope selector:
  - All products
  - Selected rows only (reads checkbox state from Data tab)
  - Current session only
- [x] Filename input (auto-populated: `temu-products-2026-06-17`)
- [x] "Download" button → triggers export
- [x] Show count of records to be exported before download

### 4.2 Settings Tab (`src/popup/components/SettingsTab.tsx`)
- [x] Delay between requests: slider (500ms – 5000ms, default 2000ms)
- [x] Delay jitter toggle (±20% randomization, default on)
- [x] Max pages per search scrape: number input (default 10)
- [x] Auto-deduplicate toggle (default on)
- [x] "Clear all stored data" button
- [x] Persist settings to `chrome.storage.sync`
- [x] Load settings on popup open; apply to all scrape actions

### 4.3 Options Page (`src/options/`)
- [x] Mirror settings tab content in a full options page
- [x] Link from popup footer: "Open full settings"

### 4.4 Bulk URL Scraper
- [x] Add "Bulk Scrape" section to Scrape tab:
  - Textarea for pasting URL list (one per line)
  - OR file upload button to import a `.txt` / `.csv` of URLs
- [x] Validate URLs: filter to `temu.com` product URLs only, warn on invalid
- [x] Show URL count: "32 product URLs detected"
- [x] "Start Bulk Scrape" button
- [x] Service worker logic:
  - Open each URL in a new background tab
  - Inject `product.ts`, collect result
  - Close tab
  - Wait for configured delay (+ jitter)
  - Move to next URL
- [x] Progress: "Scraping 7 / 32 — 6 succeeded, 1 failed"
- [x] Failed URLs tracked and exportable separately as a CSV

### 4.5 Anti-Detection Hardening
- [x] Apply delay + jitter from settings to all inter-page actions (search pagination, bulk tabs)
- [x] Service worker keep-alive: popup pings service worker every 20s during active scrape to prevent MV3 sleep
- [x] Content script DOM version check: if key selectors return 0 results, send `{ warning: 'selectors_may_be_outdated' }` and show banner in popup

**Phase 4 Exit Criteria:**
- [x] All 4 popup tabs fully functional
- [x] Settings persist across sessions
- [x] Bulk scraper processes a list of URLs and exports results
- [x] Failed URLs are logged and exportable

---

## Phase 5 — Polish, Error Handling & Stretch Goals

**Goal:** Production-ready reliability, edge case handling, and optional power features.

### 5.1 Error Handling Hardening
- [ ] Per-field null safety audit across all content scripts
- [ ] Session error log: store failed scrapes in a `errors` IndexedDB store
- [ ] Popup warning banner: "X products failed to scrape — download error log"
- [ ] Retry logic in bulk scraper: retry failed URLs once before logging as failed
- [ ] Timeout handling: if tab doesn't load within 15s, skip and log

### 5.2 UI Polish
- [ ] Empty states: friendly message when Data tab has no products
- [ ] Loading spinners during scrape and data fetch
- [ ] Toast notifications: "12 products saved", "Export downloaded"
- [ ] Truncate long titles in table with tooltip on hover
- [ ] Responsive popup width (min 400px)
- [ ] Extension icon badge: show product count while scraping

### 5.3 Category Page Support
- [ ] Detect Temu category browse pages (distinct URL pattern from search)
- [ ] Re-use `search.ts` logic with category-specific selectors if needed
- [ ] Surface in popup: "Category Page — Scrape All Products"

### 5.4 XLSX Export (Stretch)
- [ ] Add SheetJS dependency
- [ ] `toXLSX(products[])` in `exporter.ts`
- [ ] Add XLSX option to Export tab format selector
- [ ] Separate sheets for products and variants

### 5.5 Price Drop Alerts (Stretch)
- [ ] Background polling: re-scrape saved products on a schedule (every 24h)
- [ ] Compare new price vs saved price
- [ ] Show Chrome notification if price dropped by ≥ configured threshold (default 10%)
- [ ] Permission required: `alarms`, `notifications`

**Phase 5 Exit Criteria:**
- Extension handles all known error paths gracefully
- UI feels complete and polished
- Category pages work
- (Stretch) XLSX export and price alerts functional

---

## File Delivery Checklist

```
src/
├── background/
│   └── service-worker.ts         Phase 1 → extended in 2, 3, 4
├── content/
│   ├── shared.ts                 Phase 1
│   ├── product.ts                Phase 1
│   └── search.ts                 Phase 2
├── popup/
│   ├── index.html                Phase 1
│   ├── main.tsx                  Phase 1
│   ├── App.tsx                   Phase 1 (single view) → Phase 3 (tabs)
│   └── components/
│       ├── ScrapeTab.tsx         Phase 1 → extended in 2, 4
│       ├── DataTable.tsx         Phase 3
│       ├── ExportTab.tsx         Phase 4
│       └── SettingsTab.tsx       Phase 4
├── options/
│   ├── index.html                Phase 4
│   └── main.tsx                  Phase 4
└── utils/
    ├── types.ts                  Phase 1
    ├── exporter.ts               Phase 1
    ├── parser.ts                 Phase 2
    └── storage.ts                Phase 3
```

---

## Risk Register

| Risk | Phase | Mitigation |
|------|-------|------------|
| Temu changes DOM selectors | Any | All selectors isolated in `shared.ts`; one file to patch |
| MV3 service worker sleeps mid-scrape | 2+ | Keep-alive ping from popup every 20s |
| Infinite scroll doesn't trigger on synthetic scroll | 2 | Fall back to scroll event + MutationObserver |
| Large datasets (1000+ products) slow popup render | 3 | Paginate table; 50 rows per page |
| Rate limiting / temporary IP block | 4 | Conservative default delay (2s); jitter; user-configurable |
| Content script injection blocked by CSP | 1 | Use `chrome.scripting.executeScript` (bypasses page CSP) |
