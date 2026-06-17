import type { Product, ProductCard, AppSettings } from "../utils/types"; // ProductCard still used for SCRAPE_BATCH payload typing
import { DEFAULT_SETTINGS } from "../utils/types";
import { saveSession, saveProducts, saveFullProduct, updateSession } from "../utils/storage";

// ── In-memory scrape state ─────────────────────────────────────────────────
let activeScrapeTabId: number | null = null;
let scrapeCards: ProductCard[] = [];
let scrapeActive = false;
let scrapePage = 0;
let scrapeTotalPages = 0;
let activeSessionId: string | null = null;

// ── Bulk scrape state ──────────────────────────────────────────────────────
let bulkActive = false;
let bulkFailedUrls: string[] = [];

// ── Helpers ────────────────────────────────────────────────────────────────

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

async function getSettings(): Promise<AppSettings> {
  const result = await chrome.storage.sync.get("appSettings");
  return { ...DEFAULT_SETTINGS, ...(result.appSettings ?? {}) };
}

function applyJitter(ms: number): number {
  const jitter = ms * 0.2;
  return ms + (Math.random() * 2 - 1) * jitter;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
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
  if (message.action === "KEEPALIVE") {
    sendResponse({ alive: true });
    return false;
  }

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

  // ── Bulk scrape ────────────────────────────────────────────────────────────

  if (message.action === "BULK_SCRAPE") {
    const { urls } = message.payload as { urls: string[] };
    bulkActive = true;
    bulkFailedUrls = [];

    const sessionId = crypto.randomUUID();
    const date = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });

    sendResponse({ success: true });

    (async () => {
      await saveSession({
        sessionId,
        name: `Bulk: ${urls.length} URLs — ${date}`,
        type: "bulk",
        startedAt: nowIso(),
        endedAt: null,
        pageCount: 1,
        productCount: 0,
      });
      await runBulkScrape(urls, sessionId);
    })();

    return false;
  }

  if (message.action === "STOP_BULK_SCRAPE") {
    bulkActive = false;
    sendResponse({ success: true });
    return false;
  }

  if (message.action === "SELECTOR_WARNING") {
    chrome.runtime
      .sendMessage({ action: "SELECTOR_WARNING", payload: message.payload })
      .catch(() => {});
    return false;
  }
});

// ── Search scrape ──────────────────────────────────────────────────────────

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

    await chrome.tabs.sendMessage(tab.id, {
      action: "START_SCRAPE",
      payload: { maxPages },
    });
  } catch (err) {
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

// ── Bulk scrape loop ───────────────────────────────────────────────────────

async function waitForTabLoad(tabId: number, timeout = 15000): Promise<void> {
  const tab = await chrome.tabs.get(tabId);
  if (tab.status === "complete") return;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error("Tab load timeout"));
    }, timeout);

    function listener(id: number, info: chrome.tabs.TabChangeInfo) {
      if (id === tabId && info.status === "complete") {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }

    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function scrapeProductFromTab(tabId: number): Promise<Product | null> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["src/content/product.js"],
    });

    return new Promise((resolve) => {
      chrome.tabs.sendMessage(tabId, { action: "SCRAPE_PRODUCT" }, (response) => {
        if (chrome.runtime.lastError || !response?.success) {
          resolve(null);
        } else {
          resolve(response.payload ?? null);
        }
      });
    });
  } catch {
    return null;
  }
}

async function runBulkScrape(urls: string[], sessionId: string): Promise<void> {
  const settings = await getSettings();
  let succeeded = 0;

  for (let i = 0; i < urls.length && bulkActive; i++) {
    const url = urls[i];
    let tab: chrome.tabs.Tab | null = null;

    try {
      tab = await chrome.tabs.create({ url, active: false });
      await waitForTabLoad(tab.id!, 15000);

      const product = await scrapeProductFromTab(tab.id!);

      if (product) {
        await saveFullProduct(sessionId, product);
        succeeded++;
      } else {
        bulkFailedUrls.push(url);
      }
    } catch {
      bulkFailedUrls.push(url);
    } finally {
      if (tab?.id) await chrome.tabs.remove(tab.id).catch(() => {});
    }

    await updateSession(sessionId, { productCount: succeeded });

    chrome.runtime
      .sendMessage({
        action: "BULK_PROGRESS",
        payload: {
          current: i + 1,
          total: urls.length,
          succeeded,
          failed: bulkFailedUrls.length,
          currentUrl: url,
        },
      })
      .catch(() => {});

    if (i < urls.length - 1 && bulkActive) {
      const delay = settings.jitterEnabled
        ? applyJitter(settings.delayMs)
        : settings.delayMs;
      await sleep(delay);
    }
  }

  await updateSession(sessionId, { endedAt: nowIso(), productCount: succeeded });

  chrome.runtime
    .sendMessage({
      action: "BULK_COMPLETE",
      payload: {
        total: urls.length,
        succeeded,
        failed: bulkFailedUrls.length,
        failedUrls: [...bulkFailedUrls],
      },
    })
    .catch(() => {});

  bulkActive = false;
}

// ── Product page handler ───────────────────────────────────────────────────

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
        await saveFullProduct(sessionId, product);

        resolve({ success: true, payload: product });
      });
    });
  } catch (err) {
    return { success: false, error: String(err) };
  }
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
