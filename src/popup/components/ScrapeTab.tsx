import { useState, useEffect, useCallback, useRef } from "react";
import { toCSV, toJSON, toCSVCards, toJSONCards, downloadFile, getFilename } from "../../utils/exporter";
import type { Product, ProductCard, ProgressUpdate, BulkProgress, BulkResult } from "../../utils/types";

type PageType = "product" | "search" | "unsupported" | "loading";
type ExportFormat = "csv" | "json";

interface Props {
  pageType: PageType;
}

function isTEMUProductUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    if (!u.hostname.includes("temu.com")) return false;
    return (
      u.pathname.includes("goods.html") ||
      u.searchParams.has("goods_id") ||
      /\/[a-z0-9-]+-g-?\d+\.html/.test(u.pathname) ||
      /\/-w-\d+\.html/.test(u.pathname) ||
      /\/ul\/[^?]+\.html/.test(u.pathname)
    );
  } catch {
    return false;
  }
}

function parseUrlList(text: string): { valid: string[]; invalidCount: number } {
  const lines = text
    .split(/[\n,]/)
    .map((l) => l.trim())
    .filter(Boolean);
  const valid: string[] = [];
  let invalidCount = 0;
  for (const line of lines) {
    if (isTEMUProductUrl(line)) {
      valid.push(line);
    } else {
      invalidCount++;
    }
  }
  return { valid, invalidCount };
}

export default function ScrapeTab({ pageType }: Props) {
  const [scraping, setScraping] = useState(false);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("");
  const [maxPages, setMaxPages] = useState(10);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [selectorWarning, setSelectorWarning] = useState(false);

  const [scrapedProducts, setScrapedProducts] = useState<Product[]>([]);
  const [scrapedCards, setScrapedCards] = useState<ProductCard[]>([]);

  // ── Bulk scrape state ──────────────────────────────────────────────────
  const [bulkText, setBulkText] = useState("");
  const [bulkScraping, setBulkScraping] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<BulkProgress | null>(null);
  const [bulkDone, setBulkDone] = useState(false);
  const [bulkFailedUrls, setBulkFailedUrls] = useState<string[]>([]);
  const [bulkExpanded, setBulkExpanded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { valid: bulkValidUrls, invalidCount: bulkInvalidCount } = parseUrlList(bulkText);

  // ── Restore in-progress state ──────────────────────────────────────────

  useEffect(() => {
    chrome.runtime.sendMessage({ action: "GET_SCRAPE_STATE" }, (res) => {
      if (res?.active) {
        setScraping(true);
        setProgress({ page: res.page, totalPages: res.totalPages, count: res.count });
        if (res.cards?.length) setScrapedCards(res.cards);
      }
    });
  }, []);

  // ── Keep-alive ping while any scrape is active ─────────────────────────

  useEffect(() => {
    if (!scraping && !bulkScraping) return;
    const iv = setInterval(() => {
      chrome.runtime.sendMessage({ action: "KEEPALIVE" }).catch(() => {});
    }, 20000);
    return () => clearInterval(iv);
  }, [scraping, bulkScraping]);

  // ── Message listener ───────────────────────────────────────────────────

  const handleMessage = useCallback(
    (message: { action: string; payload?: unknown }) => {
      if (message.action === "PROGRESS") {
        const p = message.payload as ProgressUpdate;
        setProgress({ page: p.page, totalPages: p.totalPages, count: p.count });
        setStatus(`Page ${p.page} / ${p.totalPages} — ${p.count} products collected`);
        if (p.newCards && p.newCards.length > 0) {
          setScrapedCards((prev) => [...prev, ...p.newCards!]);
        }
      }

      if (message.action === "SCRAPE_COMPLETE") {
        const { totalCount } = message.payload as { totalCount: number };
        setScraping(false);
        setProgress(null);
        setStatus(`Done — ${totalCount} products collected`);
      }

      if (message.action === "SCRAPE_ERROR") {
        const { error: errMsg } = message.payload as { error: string };
        setScraping(false);
        setProgress(null);
        setError(errMsg);
        setStatus("");
      }

      if (message.action === "SELECTOR_WARNING") {
        setSelectorWarning(true);
      }

      if (message.action === "BULK_PROGRESS") {
        setBulkProgress(message.payload as BulkProgress);
      }

      if (message.action === "BULK_COMPLETE") {
        const result = message.payload as BulkResult;
        setBulkScraping(false);
        setBulkProgress(null);
        setBulkDone(true);
        setBulkFailedUrls(result.failedUrls ?? []);
        setStatus(
          `Bulk done — ${result.succeeded} scraped, ${result.failed} failed`
        );
      }
    },
    [],
  );

  useEffect(() => {
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [handleMessage]);

  // ── Actions ────────────────────────────────────────────────────────────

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
    setSelectorWarning(false);
  }

  // ── Bulk actions ───────────────────────────────────────────────────────

  function handleStartBulk() {
    if (bulkValidUrls.length === 0) return;
    setBulkScraping(true);
    setBulkDone(false);
    setBulkFailedUrls([]);
    setBulkProgress(null);
    setError(null);
    chrome.runtime.sendMessage({
      action: "BULK_SCRAPE",
      payload: { urls: bulkValidUrls },
    });
  }

  function handleStopBulk() {
    chrome.runtime.sendMessage({ action: "STOP_BULK_SCRAPE" });
    setBulkScraping(false);
    setBulkProgress(null);
    setStatus("Bulk scrape stopped");
  }

  function handleBulkFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setBulkText((ev.target?.result as string) ?? "");
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function handleDownloadFailedUrls() {
    const content = bulkFailedUrls.join("\n");
    downloadFile(content, "temu-bulk-failed.txt", "text/plain");
  }

  // ── Render ─────────────────────────────────────────────────────────────

  const hasProducts = scrapedProducts.length > 0;
  const hasCards = scrapedCards.length > 0;
  const hasResults = hasProducts || hasCards;

  return (
    <div className="space-y-4">
      {/* Selector warning banner */}
      {selectorWarning && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-3 py-2 text-xs text-yellow-800 flex items-start justify-between gap-2">
          <span>Selectors may be outdated — fewer fields captured than expected. Check for a Temu DOM update.</span>
          <button
            onClick={() => setSelectorWarning(false)}
            className="text-yellow-600 hover:text-yellow-800 shrink-0 font-medium"
          >
            ✕
          </button>
        </div>
      )}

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
            <span className="text-xs text-gray-400">
              ≈ {maxPages * 20}–{maxPages * 60} products
            </span>
          </div>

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

          {scraping && progress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-gray-500">
                <span>Page {progress.page} / {progress.totalPages}</span>
                <span>{progress.count} products</span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.round((progress.page / progress.totalPages) * 100)}%`,
                  }}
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
              {hasProducts &&
                ` ${scrapedProducts.length} product${scrapedProducts.length !== 1 ? "s" : ""}`}
              {hasProducts && hasCards && " · "}
              {hasCards &&
                ` ${scrapedCards.length} search result${scrapedCards.length !== 1 ? "s" : ""}`}
            </p>
          </div>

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

      {/* ── Bulk Scrape Section ─────────────────────────────────────────── */}
      <div className="border-t border-gray-100 pt-3">
        <button
          onClick={() => setBulkExpanded((v) => !v)}
          className="w-full flex items-center justify-between text-sm font-semibold text-gray-600 hover:text-gray-800 py-1"
        >
          <span>Bulk Scrape</span>
          <span className="text-gray-400 text-xs">{bulkExpanded ? "▲" : "▼"}</span>
        </button>

        {bulkExpanded && (
          <div className="mt-3 space-y-3">
            {!bulkScraping && !bulkDone && (
              <>
                <textarea
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={"Paste Temu product URLs, one per line\nhttps://www.temu.com/..."}
                  rows={4}
                  className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-orange-400 resize-none font-mono"
                />

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs text-gray-500 hover:text-gray-700 border border-gray-200 rounded-md px-3 py-1.5"
                  >
                    Import .txt / .csv
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.csv"
                    className="hidden"
                    onChange={handleBulkFileImport}
                  />
                  {bulkText && (
                    <span className="text-xs text-gray-500">
                      <span className="text-green-600 font-medium">{bulkValidUrls.length} valid</span>
                      {bulkInvalidCount > 0 && (
                        <span className="text-red-500"> · {bulkInvalidCount} skipped</span>
                      )}
                    </span>
                  )}
                </div>

                <button
                  onClick={handleStartBulk}
                  disabled={bulkValidUrls.length === 0}
                  className="w-full bg-purple-600 hover:bg-purple-700 disabled:bg-purple-300 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors text-sm"
                >
                  Start Bulk Scrape ({bulkValidUrls.length} URLs)
                </button>
              </>
            )}

            {bulkScraping && (
              <div className="space-y-3">
                {bulkProgress && (
                  <>
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>
                        {bulkProgress.current} / {bulkProgress.total}
                        {" · "}
                        <span className="text-green-600">{bulkProgress.succeeded} ✓</span>
                        {bulkProgress.failed > 0 && (
                          <span className="text-red-500"> · {bulkProgress.failed} ✗</span>
                        )}
                      </span>
                    </div>
                    <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-purple-500 h-2 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.round((bulkProgress.current / bulkProgress.total) * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="text-xs text-gray-400 truncate">{bulkProgress.currentUrl}</p>
                  </>
                )}

                <button
                  onClick={handleStopBulk}
                  className="w-full bg-red-500 hover:bg-red-600 text-white font-semibold py-2 px-4 rounded-lg transition-colors text-sm"
                >
                  Stop Bulk Scrape
                </button>
              </div>
            )}

            {bulkDone && (
              <div className="space-y-2">
                {bulkFailedUrls.length > 0 && (
                  <button
                    onClick={handleDownloadFailedUrls}
                    className="w-full text-sm text-red-600 border border-red-200 hover:border-red-300 rounded-lg py-2"
                  >
                    Download {bulkFailedUrls.length} failed URL{bulkFailedUrls.length !== 1 ? "s" : ""}
                  </button>
                )}
                <button
                  onClick={() => {
                    setBulkDone(false);
                    setBulkText("");
                    setBulkFailedUrls([]);
                  }}
                  className="w-full text-xs text-gray-500 hover:text-gray-700 py-1"
                >
                  Start another bulk scrape
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
