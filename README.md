# temu-scraper-extension

A Chrome extension that scrapes product data from Temu — individual product pages, search result pages, and bulk URL lists — and exports the results as CSV or JSON.

## Features

- Scrape a single Temu product page (title, price, images, rating, reviews, variants)
- Scrape all products from a Temu search results page with live progress
- Bulk scrape multiple Temu URLs in one run
- IndexedDB persistence — scraped data survives tab reloads
- Filter, sort, and export results (CSV / JSON) from the built-in data table

## Tech stack

- TypeScript + React 19
- Tailwind CSS v4
- Vite + vite-plugin-web-extension
- IndexedDB via `idb`
- PapaParse for CSV export

## Development

```bash
npm install
npm run dev      # watch mode — rebuilds on change
npm run build    # production build → dist/
```

Load the `dist/` folder as an unpacked extension in `chrome://extensions` (Developer mode on).

## Project structure

```
src/
  background/   service worker
  content/      content scripts injected into Temu pages
  popup/        extension popup (React)
  sidepanel/    side panel UI (React) — 4-tab data table
```
