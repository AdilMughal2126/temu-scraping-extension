import { useState, useEffect, useCallback } from "react";
import { toCSV, toJSON, toCSVCards, toJSONCards, downloadFile, getFilename } from "../../utils/exporter";
import type { Product, ProductCard, ProgressUpdate } from "../../utils/types";

type PageType = "product" | "search" | "unsupported" | "loading";
type ExportFormat = "csv" | "json";

interface Props {
  pageType: PageType;
}

export default function ScrapeTab({ pageType }: Props) {
  const [scraping, setScraping] = useState(false);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const [maxPages, setMaxPages] = useState(10);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);

  // Products from product-page scrapes
  const [scrapedProducts, setScrapedProducts] = useState<Product[]>([]);
  // Cards from search-page scrapes
  const [scrapedCards, setScrapedCards] = useState<ProductCard[]>([]);

  // Restore in-progress state if popup was closed during a scrape
  useEffect(() => {
    chrome.runtime.sendMessage({ action: "GET_SCRAPE_STATE" }, (res) => {
      if (res?.active) {
        setScraping(true);
        setProgress({ page: res.page, totalPages: res.totalPages, count: res.count });
        if (res.cards?.length) setScrapedCards(res.cards);
      }
    });
  }, []);

  // Listen for async progress / completion from service worker
  const handleMessage = useCallback(
    (message: { action: string; payload?: unknown }) => {
      console.log("[Popup] message received:", message.action, message.payload);

      if (message.action === "PROGRESS") {
        const p = message.payload as ProgressUpdate;
        setProgress({ page: p.page, totalPages: p.totalPages, count: p.count });
        setStatus(`Page ${p.page} / ${p.totalPages} — ${p.count} products collected`);
        // Accumulate cards in popup state — SW may restart between batches
        // so we can't rely on it to hold all cards until SCRAPE_COMPLETE.
        if (p.newCards && p.newCards.length > 0) {
          setScrapedCards((prev) => [...prev, ...p.newCards!]);
        }
      }

      if (message.action === "SCRAPE_COMPLETE") {
        const { totalCount } = message.payload as { totalCount: number };
        setScraping(false);
        setProgress(null);
        setStatus(`Done — ${totalCount} products collected`);
        // scrapedCards already built up from PROGRESS messages
      }

      if (message.action === "SCRAPE_ERROR") {
        const { error: errMsg } = message.payload as { error: string };
        setScraping(false);
        setProgress(null);
        setError(errMsg);
        setStatus("");
      }
    },
    [],
  );

  useEffect(() => {
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [handleMessage]);

  // ── Actions ────────────────────────────────────────────────────────────────

  async function handleScrapeProduct() {
    setScraping(true);
    setError(null);
    setStatus("Scraping product...");

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab.id) throw new Error("No active tab");

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["src/content/product.js"],
      });

      const response = await new Promise<{ success: boolean; payload?: Product; error?: string }>(
        (resolve) => {
          chrome.tabs.sendMessage(tab.id!, { action: "SCRAPE_PRODUCT" }, (res) => {
            if (chrome.runtime.lastError) {
              resolve({ success: false, error: chrome.runtime.lastError.message });
            } else {
              resolve(res ?? { success: false, error: "No response" });
            }
          });
        },
      );

      if (!response.success || !response.payload) throw new Error(response.error ?? "Scrape failed");

      setScrapedProducts((prev) => [...prev, response.payload!]);
      setStatus(`Scraped: ${response.payload.title ?? "product"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus("");
    } finally {
      setScraping(false);
    }
  }

  function handleScrapeSearch() {
    setScraping(true);
    setError(null);
    setScrapedCards([]);
    setProgress(null);
    setStatus("Starting search scrape...");
    // SW responds immediately with { success: true } then does async work.
    // Errors are delivered via SCRAPE_ERROR broadcast, handled by onMessage listener.
    chrome.runtime.sendMessage({ action: "SCRAPE_SEARCH", payload: { maxPages } });
  }

  async function handleStop() {
    chrome.runtime.sendMessage({ action: "STOP_SCRAPE" });
    setScraping(false);
    setProgress(null);
    setStatus("Stopped");
  }

  function handleExportProducts() {
    if (scrapedProducts.length === 0) return;
    const content = format === "csv" ? toCSV(scrapedProducts) : toJSON(scrapedProducts);
    downloadFile(content, getFilename(format), format === "csv" ? "text/csv" : "application/json");
  }

  function handleExportCards() {
    if (scrapedCards.length === 0) return;
    const content = format === "csv" ? toCSVCards(scrapedCards) : toJSONCards(scrapedCards);
    downloadFile(
      content,
      getFilename(format, "temu-search"),
      format === "csv" ? "text/csv" : "application/json",
    );
  }

  function handleClear() {
    setScrapedProducts([]);
    setScrapedCards([]);
    setStatus("");
    setError(null);
    setProgress(null);
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const hasProducts = scrapedProducts.length > 0;
  const hasCards = scrapedCards.length > 0;
  const hasResults = hasProducts || hasCards;

  return (
    <div className="space-y-4">
      {/* Product page */}
      {pageType === "product" && (
        <button
          onClick={handleScrapeProduct}
          disabled={scraping}
          className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
        >
          {scraping ? "Scraping..." : "Scrape This Product"}
        </button>
      )}

      {/* Search page */}
      {pageType === "search" && (
        <div className="space-y-3">
          {/* Page limit */}
          <div className="flex items-center gap-3">
            <label className="text-sm text-gray-600 whitespace-nowrap">Max pages</label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxPages}
              onChange={(e) => setMaxPages(Math.max(1, parseInt(e.target.value) || 1))}
              disabled={scraping}
              className="w-20 border border-gray-200 rounded-md px-2 py-1 text-sm text-center focus:outline-none focus:ring-1 focus:ring-orange-400 disabled:bg-gray-50"
            />
            <span className="text-xs text-gray-400">≈ {maxPages * 20}–{maxPages * 60} products</span>
          </div>

          {/* Scrape / Stop button */}
          {scraping ? (
            <button
              onClick={handleStop}
              className="w-full bg-red-500 hover:bg-red-600 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
            >
              Stop Scraping
            </button>
          ) : (
            <button
              onClick={handleScrapeSearch}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
            >
              Scrape Search Results
            </button>
          )}

          {/* Progress bar */}
          {scraping && progress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-gray-500">
                <span>Page {progress.page} / {progress.totalPages}</span>
                <span>{progress.count} products</span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${Math.round((progress.page / progress.totalPages) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {scraping && !progress && (
            <div className="flex items-center gap-2 text-sm text-blue-600">
              <span className="animate-spin inline-block">⏳</span>
              <span>Initializing scraper...</span>
            </div>
          )}
        </div>
      )}

      {pageType === "unsupported" && (
        <div className="text-center text-sm text-gray-500 bg-gray-50 rounded-lg p-3">
          Navigate to a Temu product or search page to start scraping.
        </div>
      )}

      {pageType === "loading" && (
        <div className="text-center text-sm text-gray-400 p-3">Detecting page...</div>
      )}

      {/* Status */}
      {status && !error && (
        <div className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">{status}</div>
      )}

      {/* Error */}
      {error && (
        <div className="text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2">Error: {error}</div>
      )}

      {/* Export section */}
      {hasResults && (
        <div className="border-t border-gray-100 pt-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-gray-700">
              Export
              {hasProducts && ` ${scrapedProducts.length} product${scrapedProducts.length !== 1 ? "s" : ""}`}
              {hasProducts && hasCards && " · "}
              {hasCards && ` ${scrapedCards.length} search result${scrapedCards.length !== 1 ? "s" : ""}`}
            </p>
          </div>

          {/* Format selector */}
          <div className="flex gap-3">
            {(["csv", "json"] as ExportFormat[]).map((f) => (
              <label key={f} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="format"
                  value={f}
                  checked={format === f}
                  onChange={() => setFormat(f)}
                  className="accent-orange-500"
                />
                <span className="text-sm text-gray-700 uppercase font-medium">{f}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            {hasProducts && (
              <button
                onClick={handleExportProducts}
                className="flex-1 bg-gray-800 hover:bg-gray-900 text-white font-semibold py-2 px-4 rounded-lg transition-colors text-sm"
              >
                Download Products {format.toUpperCase()}
              </button>
            )}
            {hasCards && (
              <button
                onClick={handleExportCards}
                className="flex-1 bg-blue-700 hover:bg-blue-800 text-white font-semibold py-2 px-4 rounded-lg transition-colors text-sm"
              >
                Download Search Results {format.toUpperCase()}
              </button>
            )}
            <button
              onClick={handleClear}
              className="px-3 py-2 text-sm text-gray-500 hover:text-red-600 border border-gray-200 rounded-lg transition-colors"
            >
              Clear all
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
