import type { Product, ProductCard } from "../utils/types";

// In-memory scrape state (cleared on service worker restart)
let activeScrapeTabId: number | null = null;
let scrapeCards: ProductCard[] = [];
let scrapeActive = false;
let scrapePage = 0;
let scrapeTotalPages = 0;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  // ── Popup → SW (async, respond with return true) ────────────────────────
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

  // ── SCRAPE_SEARCH: respond immediately, do async work in background ──────
  // Returning true + async sendResponse is unreliable in MV3 (SW can be
  // terminated before sendResponse fires). Respond sync, surface errors via
  // SCRAPE_ERROR broadcast instead.
  if (message.action === "SCRAPE_SEARCH") {
    const maxPages: number = message.payload?.maxPages ?? 10;
    scrapeCards = [];
    scrapeActive = true;
    scrapePage = 0;
    scrapeTotalPages = maxPages;
    sendResponse({ success: true }); // immediate ack to popup

    startSearchScrape(maxPages); // fire-and-forget
    return false;
  }

  // ── STOP_SCRAPE: respond immediately ────────────────────────────────────
  if (message.action === "STOP_SCRAPE") {
    scrapeActive = false;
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

  // ── Content script → SW ─────────────────────────────────────────────────
  // Content script fires these without a response callback — no sendResponse needed.

  if (message.action === "SCRAPE_BATCH") {
    const { cards, page, totalPages } = message.payload as {
      cards: ProductCard[];
      page: number;
      totalPages: number;
    };
    console.log(`[SW] SCRAPE_BATCH page=${page}/${totalPages} cards=${cards.length}`);
    scrapeCards.push(...cards);
    scrapePage = page;
    scrapeTotalPages = totalPages;

    // Pass the new batch cards to popup so it accumulates them locally.
    // This avoids the MV3 problem where scrapeCards resets if SW is restarted
    // between batches — popup now owns the accumulated state.
    console.log("[SW] broadcasting PROGRESS, total so far:", scrapeCards.length);
    chrome.runtime
      .sendMessage({
        action: "PROGRESS",
        payload: { page, totalPages, count: scrapeCards.length, newCards: cards },
      })
      .catch((e) => console.warn("[SW] PROGRESS broadcast failed (popup closed?):", e));
    return false;
  }

  if (message.action === "SCRAPE_COMPLETE") {
    console.log("[SW] SCRAPE_COMPLETE, total cards:", scrapeCards.length);
    scrapeActive = false;
    // Don't send scrapeCards here — popup has accumulated them from PROGRESS.
    // Only send the final count as confirmation.
    chrome.runtime
      .sendMessage({
        action: "SCRAPE_COMPLETE",
        payload: { totalCount: scrapeCards.length },
      })
      .catch(() => {});
    return false;
  }

  if (message.action === "SCRAPE_ERROR") {
    console.error("[SW] SCRAPE_ERROR from content script:", message.payload);
    scrapeActive = false;
    chrome.runtime
      .sendMessage({ action: "SCRAPE_ERROR", payload: message.payload })
      .catch(() => {});
    return false;
  }
});

// ── Handlers ───────────────────────────────────────────────────────────────

async function startSearchScrape(maxPages: number): Promise<void> {
  try {
    console.log("[SW] startSearchScrape — querying active tab");
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    console.log("[SW] active tab:", tab?.id, tab?.url);
    if (!tab?.id) throw new Error("No active tab found");

    activeScrapeTabId = tab.id;

    console.log("[SW] injecting search.js into tab", tab.id);
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/content/search.js"],
    });
    console.log("[SW] search.js injected");

    console.log("[SW] sending START_SCRAPE to content script");
    const ack = await chrome.tabs.sendMessage(tab.id, {
      action: "START_SCRAPE",
      payload: { maxPages },
    });
    console.log("[SW] START_SCRAPE ack from content script:", ack);
  } catch (err) {
    console.error("[SW] startSearchScrape error:", err);
    scrapeActive = false;
    chrome.runtime
      .sendMessage({
        action: "SCRAPE_ERROR",
        payload: { error: String(err) },
      })
      .catch(() => {});
  }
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
      chrome.tabs.sendMessage(tab.id!, { action: "SCRAPE_PRODUCT" }, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message });
        } else {
          resolve(response ?? { success: false, error: "No response from content script" });
        }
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
