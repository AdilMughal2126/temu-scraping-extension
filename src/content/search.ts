import type { ProductCard } from "../utils/types";

// Guard against double-registration when script is injected more than once
const _w = window as unknown as Record<string, unknown>;
console.log("[CS] search.ts executing, already loaded?", !!_w.__temuSearchLoaded);
if (!_w.__temuSearchLoaded) {
  _w.__temuSearchLoaded = true;
  initSearchScraper();
}

function initSearchScraper() {
  let shouldStop = false;
  let isRunning = false;

  console.log("[CS] initSearchScraper — registering onMessage listener");

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    console.log("[CS] message received:", message.action);

    if (message.action === "START_SCRAPE") {
      if (isRunning) {
        console.warn("[CS] already running — stopping current loop then restarting");
        shouldStop = true;
      }
      const maxPages: number = message.payload?.maxPages ?? 10;
      console.log("[CS] START_SCRAPE received, maxPages:", maxPages);
      sendResponse({ started: true });
      // Brief delay so an in-flight loop can exit on the shouldStop check
      setTimeout(() => {
        shouldStop = false;
        isRunning = true;
        runScrapeLoop(maxPages)
          .catch((err) => {
            console.error("[CS] runScrapeLoop error:", err);
            chrome.runtime.sendMessage({
              action: "SCRAPE_ERROR",
              payload: { error: String(err) },
            });
          })
          .finally(() => {
            isRunning = false;
          });
      }, 80);
      return false;
    }

    if (message.action === "STOP_SCRAPE") {
      shouldStop = true;
      sendResponse({ success: true });
      return false;
    }
  });

  // ── Main loop ──────────────────────────────────────────────────────────────

  async function runScrapeLoop(maxPages: number): Promise<void> {
    console.log("[CS] runScrapeLoop started, maxPages:", maxPages);
    let page = 0;
    let totalCollected = 0;
    const allSeen = new Set<string>();

    while (page < maxPages && !shouldStop) {
      console.log(`[CS] waiting for cards on page ${page + 1}...`);
      await waitForCards();

      const cardCount = getCardCount();
      console.log(`[CS] cards found in DOM: ${cardCount}`);

      const cards = scrapeCurrentPage(allSeen);
      console.log(`[CS] new cards scraped: ${cards.length}`);
      totalCollected += cards.length;
      page++;

      console.log(`[CS] sending SCRAPE_BATCH page=${page}/${maxPages}`);
      chrome.runtime.sendMessage({
        action: "SCRAPE_BATCH",
        payload: { cards, page, totalPages: maxPages },
      });

      // Warn on first page if no cards found (selectors may be outdated)
      if (page === 1 && cards.length === 0) {
        chrome.runtime
          .sendMessage({ action: "SELECTOR_WARNING", payload: { type: "search" } })
          .catch(() => {});
      }

      if (shouldStop || page >= maxPages) break;

      console.log("[CS] attempting to advance to next page...");
      const hasMore = await clickSeeMore();
      console.log("[CS] hasMore:", hasMore);
      if (!hasMore) break;

      // Delay from user settings with optional jitter
      await sleep(await getConfiguredDelay());
    }

    console.log("[CS] loop done, totalCollected:", totalCollected);
    chrome.runtime.sendMessage({
      action: "SCRAPE_COMPLETE",
      payload: { totalCount: totalCollected },
    });
  }

  // ── Page scraping ──────────────────────────────────────────────────────────

  function scrapeCurrentPage(seen: Set<string>): ProductCard[] {
    const cards = Array.from(
      document.querySelectorAll('[data-tooltip^="goodContainer-"]'),
    );
    const results: ProductCard[] = [];

    for (const card of cards) {
      const data = extractCardData(card);
      if (!data) continue;
      const key = normalizeUrl(data.url);
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(data);
    }

    return results;
  }

  function extractCardData(card: Element): ProductCard | null {
    // Product ID is encoded in the data-tooltip attribute
    const tooltipAttr = card.getAttribute("data-tooltip") ?? "";
    const productId = tooltipAttr.replace("goodContainer-", "") || null;

    // Title comes from data-tooltip-title (the full untruncated title)
    const title = card.getAttribute("data-tooltip-title")?.trim() ?? null;

    // URL: the main anchor inside the card
    const anchor = card.querySelector("a[href]") as HTMLAnchorElement | null;
    if (!anchor) return null;
    const url = anchor.href;

    // Thumbnail: the high-res product image Temu marks with data-js-main-img
    const mainImg = card.querySelector('img[data-js-main-img="true"]') as HTMLImageElement | null;
    const thumbnail = mainImg?.src ?? null;

    // Price: Temu marks the current price container with data-type="price"
    const priceEl = card.querySelector('[data-type="price"]');
    const price = parsePrice(priceEl?.textContent ?? null);

    // Original / market price (not always present)
    const marketPriceEl = card.querySelector('[data-type="marketPrice"]');
    const originalPrice = parsePrice(marketPriceEl?.textContent ?? null);

    // Discount label (e.g. "-30%") — Temu uses data-type="discount"
    const discountEl = card.querySelector('[data-type="discount"]');
    const discountPercent = discountEl
      ? parseIntSafe(discountEl.textContent?.replace(/[^0-9]/g, "") ?? "")
      : price && originalPrice && originalPrice > price
        ? Math.round(((originalPrice - price) / originalPrice) * 100)
        : null;

    // Rating: Temu renders "4.6 out of five stars" in a span with aria-hidden
    const ratingEl = card.querySelector('span._2-JEhrO6[aria-hidden="true"]');
    const ratingMatch = ratingEl?.textContent?.match(/^([0-9.]+)\s+out of five stars/);
    const rating = ratingMatch ? parseFloat(ratingMatch[1]) : null;

    // Review count: the visible number inside _3CizNywp
    const reviewSpan = card.querySelector("span._3CizNywp span[aria-hidden='true']");
    const reviewCount = parseIntSafe(
      reviewSpan?.textContent?.replace(/[^0-9]/g, "") ?? "",
    );

    const isSponsored = detectSponsored(card);

    return {
      productId,
      title,
      price,
      originalPrice,
      discountPercent,
      thumbnail,
      rating,
      reviewCount,
      isSponsored,
      url,
      scrapedAt: new Date().toISOString(),
    };
  }

  // ── Pagination ─────────────────────────────────────────────────────────────

  async function clickSeeMore(): Promise<boolean> {
    // Temu's "See more items" button is a div with aria-label, not a <button>
    const btn = document.querySelector(
      'div[aria-label="See more items"]',
    ) as HTMLElement | null;

    if (!btn) return false;

    const beforeCount = getCardCount();
    btn.click();

    // Wait up to 8 s for new cards to appear
    return new Promise((resolve) => {
      let elapsed = 0;
      const iv = setInterval(() => {
        elapsed += 400;
        if (getCardCount() > beforeCount) {
          clearInterval(iv);
          resolve(true);
        } else if (elapsed >= 8000) {
          clearInterval(iv);
          resolve(false);
        }
      }, 400);
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  function getCardCount(): number {
    return document.querySelectorAll('[data-tooltip^="goodContainer-"]').length;
  }

  async function waitForCards(timeout = 6000): Promise<void> {
    if (getCardCount() > 0) return;
    return new Promise((resolve) => {
      let elapsed = 0;
      const iv = setInterval(() => {
        elapsed += 300;
        if (getCardCount() > 0 || elapsed >= timeout) {
          clearInterval(iv);
          resolve();
        }
      }, 300);
    });
  }

  function parsePrice(raw: string | null): number | null {
    if (!raw) return null;
    const digits = raw.replace(/[^0-9.,]/g, "");
    // Handle "1,234.56" (US) and "1.234,56" (EU)
    const normalized = /,\d{2}$/.test(digits)
      ? digits.replace(".", "").replace(",", ".")
      : digits.replace(",", "");
    const n = parseFloat(normalized);
    return isNaN(n) ? null : n;
  }

  function parseIntSafe(s: string): number | null {
    // Handle "3.1K+" style counts
    const kMatch = s.match(/^([\d.]+)[kK]/);
    if (kMatch) return Math.round(parseFloat(kMatch[1]) * 1000);
    const n = parseInt(s, 10);
    return isNaN(n) ? null : n;
  }

  function normalizeUrl(url: string): string {
    try {
      const u = new URL(url);
      return u.origin + u.pathname;
    } catch {
      return url;
    }
  }

  function detectSponsored(card: Element): boolean {
    return (
      !!card.querySelector('[class*="sponsor"], [data-sponsored]') ||
      (card.textContent ?? "").toLowerCase().includes("sponsored")
    );
  }

  function sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  async function getConfiguredDelay(): Promise<number> {
    try {
      const result = await chrome.storage.sync.get("appSettings");
      const s = result.appSettings ?? {};
      const delayMs = (s.delayMs as number) ?? 2000;
      const jitter = (s.jitterEnabled as boolean) !== false;
      return jitter ? delayMs * (0.8 + Math.random() * 0.4) : delayMs;
    } catch {
      return 1200 + Math.random() * 600;
    }
  }
}
