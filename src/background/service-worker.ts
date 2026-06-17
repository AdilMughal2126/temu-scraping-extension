import type { Product, ProductCard } from "../utils/types";
import { saveSession, saveProducts, updateSession } from "../utils/storage";

// ── In-memory scrape state (cleared on service worker restart) ─────────────
let activeScrapeTabId: number | null = null;
let scrapeCards: ProductCard[] = [];
let scrapeActive = false;
let scrapePage = 0;
let scrapeTotalPages = 0;
let activeSessionId: string | null = null;

// ── Session helpers ────────────────────────────────────────────────────────

async function getPersistedSessionId(): Promise<string | null> {
  const result = await chrome.storage.session.get("_activeSessionId");
  return (result._activeSessionId as string) ?? null;
}

async function persistSessionId(id: string | null): Promise<void> {
  if (id === null) {
    await chrome.storage.session.remove("_activeSessionId");
  } else {
    await chrome.storage.session.set({ _activeSessionId: id });
  }
}

function extractSearchQuery(url: string): string {
  try {
    return new URL(url).searchParams.get("search_key") ?? "unknown";
  } catch {
    return "unknown";
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

// ── Message listener ───────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.action === "SCRAPE_PRODUCT") {
    handleScrapeProduct().then(sendResponse).catch((err) => {
      sendResponse({ success: false, error: String(err) });
    });
    return true;
  }

  if (message.action === "EXPORT") {
    handleExport(message.payload).then(sendResponse).catch((err) => {
      sendResponse({ success: false, error: String(err) });
    });
    return true;
  }

  if (message.action === "SCRAPE_SEARCH") {
    const maxPages: number = message.payload?.maxPages ?? 10;
    scrapeCards = [];
    scrapeActive = true;
    scrapePage = 0;
    scrapeTotalPages = maxPages;

    const sessionId = crypto.randomUUID();
    activeSessionId = sessionId;
    persistSessionId(sessionId);

    sendResponse({ success: true });
    startSearchScrape(maxPages, sessionId);
    return false;
  }

  if (message.action === "STOP_SCRAPE") {
    scrapeActive = false;
    finalizeSession(activeSessionId, scrapePage).then(() => {
      activeSessionId = null;
      persistSessionId(null);
    });
    sendResponse({ success: true });
    if (activeScrapeTabId !== null) {
      chrome.tabs
        .sendMessage(activeScrapeTabId, { action: "STOP_SCRAPE" })
        .catch(() => {});
    }
    return false;
  }

  if (message.action === "GET_SCRAPE_STATE") {
    sendResponse({
      active: scrapeActive,
      page: scrapePage,
      totalPages: scrapeTotalPages,
      count: scrapeCards.length,
      cards: scrapeCards,
    });
    return false;
  }

  if (message.action === "SCRAPE_BATCH") {
    const { cards, page, totalPages } = message.payload as {
      cards: ProductCard[];
      page: number;
      totalPages: number;
    };
    scrapeCards.push(...cards);
    scrapePage = page;
    scrapeTotalPages = totalPages;

    // Persist batch to IndexedDB (fire and forget)
    (async () => {
      let sid = activeSessionId;
      if (!sid) {
        sid = await getPersistedSessionId();
        if (sid) activeSessionId = sid;
      }
      if (sid) {
        await saveProducts(sid, cards);
        await updateSession(sid, { productCount: scrapeCards.length, pageCount: page });
      }

      chrome.runtime
        .sendMessage({
          action: "PROGRESS",
          payload: { page, totalPages, count: scrapeCards.length, newCards: cards },
        })
        .catch(() => {});
    })();

    return false;
  }

  if (message.action === "SCRAPE_COMPLETE") {
    scrapeActive = false;
    const sid = activeSessionId;

    (async () => {
      if (sid) {
        await finalizeSession(sid, scrapePage);
        activeSessionId = null;
        await persistSessionId(null);
      }
      chrome.runtime
        .sendMessage({
          action: "SCRAPE_COMPLETE",
          payload: { totalCount: scrapeCards.length },
        })
        .catch(() => {});
    })();

    return false;
  }

  if (message.action === "SCRAPE_ERROR") {
    scrapeActive = false;
    const sid = activeSessionId;

    (async () => {
      if (sid) {
        await finalizeSession(sid, scrapePage);
        activeSessionId = null;
        await persistSessionId(null);
      }
      chrome.runtime
        .sendMessage({ action: "SCRAPE_ERROR", payload: message.payload })
        .catch(() => {});
    })();

    return false;
  }
});

// ── Handlers ───────────────────────────────────────────────────────────────

async function startSearchScrape(maxPages: number, sessionId: string): Promise<void> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab found");

    activeScrapeTabId = tab.id;

    const query = tab.url ? extractSearchQuery(tab.url) : "unknown";
    const date = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });

    await saveSession({
      sessionId,
      name: `Search: ${query} — ${date}`,
      type: "search",
      startedAt: nowIso(),
      endedAt: null,
      pageCount: 0,
      productCount: 0,
    });

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/content/search.js"],
    });

    const ack = await chrome.tabs.sendMessage(tab.id, {
      action: "START_SCRAPE",
      payload: { maxPages },
    });
    console.log("[SW] START_SCRAPE ack:", ack);
  } catch (err) {
    console.error("[SW] startSearchScrape error:", err);
    scrapeActive = false;
    activeSessionId = null;
    await persistSessionId(null);
    chrome.runtime
      .sendMessage({
        action: "SCRAPE_ERROR",
        payload: { error: String(err) },
      })
      .catch(() => {});
  }
}

async function finalizeSession(sessionId: string | null, pageCount: number): Promise<void> {
  if (!sessionId) return;
  await updateSession(sessionId, { endedAt: nowIso(), pageCount });
}

async function handleScrapeProduct(): Promise<{
  success: boolean;
  payload?: Product;
  error?: string;
}> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { success: false, error: "No active tab found" };

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/content/product.js"],
    });

    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tab.id!, { action: "SCRAPE_PRODUCT" }, async (response) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message });
          return;
        }
        if (!response?.success || !response?.payload) {
          resolve(response ?? { success: false, error: "No response from content script" });
          return;
        }

        const product: Product = response.payload;

        // Persist to IndexedDB as a single-product session
        const sessionId = crypto.randomUUID();
        const date = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
        await saveSession({
          sessionId,
          name: `Product: ${product.title ?? "unknown"} — ${date}`,
          type: "product",
          startedAt: nowIso(),
          endedAt: nowIso(),
          pageCount: 1,
          productCount: 1,
        });

        const card = productToCard(product);
        await saveProducts(sessionId, [card]);

        resolve({ success: true, payload: product });
      });
    });
  } catch (err) {
    return { success: false, error: String(err) };
  }
}

function productToCard(p: Product): ProductCard {
  return {
    productId: p.productId,
    title: p.title,
    price: p.price,
    originalPrice: p.originalPrice,
    discountPercent: p.discountPercent,
    thumbnail: p.images[0] ?? null,
    rating: p.rating,
    reviewCount: p.reviewCount,
    isSponsored: false,
    url: p.url,
    scrapedAt: p.scrapedAt,
  };
}

async function handleExport(payload: {
  format: "csv" | "json";
  content: string;
  filename: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const mimeType = payload.format === "csv" ? "text/csv" : "application/json";
    const dataUrl = `data:${mimeType};charset=utf-8,${encodeURIComponent(payload.content)}`;
    await chrome.downloads.download({ url: dataUrl, filename: payload.filename, saveAs: false });
    return { success: true };
  } catch (err) {
    return { success: false, error: String(err) };
  }
}
