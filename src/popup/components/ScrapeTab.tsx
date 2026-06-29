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

  const [bulkText, setBulkText] = useState("");
  const [bulkScraping, setBulkScraping] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<BulkProgress | null>(null);
  const [bulkDone, setBulkDone] = useState(false);
  const [bulkFailedUrls, setBulkFailedUrls] = useState<string[]>([]);
  const [bulkExpanded, setBulkExpanded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { valid: bulkValidUrls, invalidCount: bulkInvalidCount } = parseUrlList(bulkText);

  useEffect(() => {
    chrome.runtime.sendMessage({ action: "GET_SCRAPE_STATE" }, (res) => {
      if (res?.active) {
        setScraping(true);
        setProgress({ page: res.page, totalPages: res.totalPages, count: res.count });
        if (res.cards?.length) setScrapedCards(res.cards);
      }
    });
  }, []);

  useEffect(() => {
    if (!scraping && !bulkScraping) return;
    const iv = setInterval(() => {
      chrome.runtime.sendMessage({ action: "KEEPALIVE" }).catch(() => {});
    }, 20000);
    return () => clearInterval(iv);
  }, [scraping, bulkScraping]);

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
        setStatus(`Bulk done — ${result.succeeded} scraped, ${result.failed} failed`);
      }
    },
    [],
  );

  useEffect(() => {
    chrome.runtime.onMessage.addListener(handleMessage);
    return () => chrome.runtime.onMessage.removeListener(handleMessage);
  }, [handleMessage]);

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

  const hasProducts = scrapedProducts.length > 0;
  const hasCards = scrapedCards.length > 0;
  const hasResults = hasProducts || hasCards;

  return (
    <div className="space-y-4">
      {/* Selector warning */}
      {selectorWarning && (
        <div className="bg-warn/10 border border-warn/20 rounded-lg px-3 py-2 text-xs text-warn flex items-start justify-between gap-2">
          <span>⚠ Selectors may be outdated — fewer fields captured. Check for a Temu DOM update.</span>
          <button
            onClick={() => setSelectorWarning(false)}
            className="text-warn/60 hover:text-warn shrink-0 font-medium leading-none mt-0.5"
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
          className="w-full bg-accent hover:bg-accent/90 disabled:bg-accent/40 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 rounded-lg transition-colors text-sm tracking-wide"
        >
          {scraping ? "Scraping..." : "Scrape This Product"}
        </button>
      )}

      {/* Search page */}
      {pageType === "search" && (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <label className="text-xs text-muted whitespace-nowrap">Max pages</label>
            <input
              type="number"
              min={1}
              max={50}
              value={maxPages}
              onChange={(e) => setMaxPages(Math.max(1, parseInt(e.target.value) || 1))}
              disabled={scraping}
              className="w-20 bg-raised border border-border rounded-md px-2 py-1 text-sm text-center text-text focus:outline-none focus:border-accent disabled:opacity-50 font-mono"
            />
            <span className="text-xs text-muted font-mono">
              ≈ {maxPages * 20}–{maxPages * 60} products
            </span>
          </div>

          {scraping ? (
            <button
              onClick={handleStop}
              className="w-full bg-danger/15 hover:bg-danger/25 text-danger border border-danger/30 font-semibold py-2.5 px-4 rounded-lg transition-colors text-sm"
            >
              Stop Scraping
            </button>
          ) : (
            <button
              onClick={handleScrapeSearch}
              className="w-full bg-indigo hover:bg-indigo/90 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors text-sm tracking-wide"
            >
              Scrape Search Results
            </button>
          )}

          {scraping && progress && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-muted">
                  Page{" "}
                  <span className="font-mono text-text">{progress.page}</span>
                  {" / "}
                  <span className="font-mono text-text">{progress.totalPages}</span>
                </span>
                <span className="font-mono text-text">
                  {progress.count.toLocaleString()} products
                </span>
              </div>
              <div className="w-full bg-raised rounded-full h-1.5 overflow-hidden">
                <div
                  className="h-1.5 rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.round((progress.page / progress.totalPages) * 100)}%`,
                    background:
                      "linear-gradient(90deg, var(--color-indigo), var(--color-accent))",
                  }}
                />
              </div>
            </div>
          )}

          {scraping && !progress && (
            <div className="flex items-center gap-2 text-xs text-muted">
              <span className="animate-spin inline-block">◌</span>
              <span>Initializing scraper...</span>
            </div>
          )}
        </div>
      )}

      {pageType === "unsupported" && (
        <div className="flex items-center justify-center text-sm text-muted bg-raised rounded-lg p-4 border border-border text-center">
          Navigate to a Temu product or search page to start scraping.
        </div>
      )}

      {pageType === "loading" && (
        <div className="text-center text-xs text-muted p-4">Detecting page...</div>
      )}

      {/* Status */}
      {status && !error && (
        <div className="flex items-center gap-2 text-xs text-success bg-success/10 border border-success/20 rounded-lg px-3 py-2">
          <span className="shrink-0">✓</span>
          <span>{status}</span>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 text-xs text-danger bg-danger/10 border border-danger/20 rounded-lg px-3 py-2">
          <span className="shrink-0">✕</span>
          <span>{error}</span>
        </div>
      )}

      {/* Quick export section */}
      {hasResults && (
        <div className="border-t border-border pt-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold text-muted uppercase tracking-widest">
              Quick Export
            </p>
            <p className="text-xs text-muted font-mono">
              {hasProducts &&
                `${scrapedProducts.length} product${scrapedProducts.length !== 1 ? "s" : ""}`}
              {hasProducts && hasCards && " · "}
              {hasCards &&
                `${scrapedCards.length} result${scrapedCards.length !== 1 ? "s" : ""}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(["csv", "json"] as ExportFormat[]).map((f) => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`px-3 py-1 rounded-md text-xs font-bold tracking-wider uppercase transition-colors ${
                  format === f
                    ? "bg-accent text-white"
                    : "bg-raised text-muted hover:text-text border border-border"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            {hasProducts && (
              <button
                onClick={handleExportProducts}
                className="w-full bg-raised hover:bg-border text-text border border-border font-semibold py-2 px-4 rounded-lg transition-colors text-xs tracking-wide"
              >
                Download Products {format.toUpperCase()}
              </button>
            )}
            {hasCards && (
              <button
                onClick={handleExportCards}
                className="w-full bg-raised hover:bg-border text-text border border-border font-semibold py-2 px-4 rounded-lg transition-colors text-xs tracking-wide"
              >
                Download Search Results {format.toUpperCase()}
              </button>
            )}
            <button
              onClick={handleClear}
              className="px-3 py-2 text-xs text-muted hover:text-danger border border-border hover:border-danger/30 rounded-lg transition-colors"
            >
              Clear session data
            </button>
          </div>
        </div>
      )}

      {/* Bulk Scrape */}
      <div className="border-t border-border pt-3">
        <button
          onClick={() => setBulkExpanded((v) => !v)}
          className="w-full flex items-center justify-between text-[10px] font-semibold text-muted hover:text-text py-1 transition-colors tracking-widest uppercase"
        >
          <span>Bulk Scrape</span>
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            className={`transition-transform duration-200 ${bulkExpanded ? "rotate-180" : ""}`}
          >
            <path d="M2 3.5L5 6.5L8 3.5" />
          </svg>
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
                  className="w-full text-xs bg-raised border border-border rounded-lg px-3 py-2 text-text placeholder:text-muted focus:outline-none focus:border-accent resize-none font-mono"
                />

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs text-muted hover:text-text bg-raised border border-border rounded-md px-3 py-1.5 transition-colors"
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
                    <span className="text-xs font-mono">
                      <span className="text-success">{bulkValidUrls.length} valid</span>
                      {bulkInvalidCount > 0 && (
                        <span className="text-danger"> · {bulkInvalidCount} skipped</span>
                      )}
                    </span>
                  )}
                </div>

                <button
                  onClick={handleStartBulk}
                  disabled={bulkValidUrls.length === 0}
                  className="w-full bg-violet hover:bg-violet/90 disabled:bg-violet/30 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 rounded-lg transition-colors text-xs tracking-wide"
                >
                  Start Bulk Scrape ({bulkValidUrls.length} URLs)
                </button>
              </>
            )}

            {bulkScraping && (
              <div className="space-y-3">
                {bulkProgress && (
                  <>
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-muted">
                        <span className="text-text">{bulkProgress.current}</span>
                        {" / "}
                        <span className="text-text">{bulkProgress.total}</span>
                        {" · "}
                        <span className="text-success">{bulkProgress.succeeded} ✓</span>
                        {bulkProgress.failed > 0 && (
                          <span className="text-danger"> · {bulkProgress.failed} ✕</span>
                        )}
                      </span>
                    </div>
                    <div className="w-full bg-raised rounded-full h-1.5 overflow-hidden">
                      <div
                        className="h-1.5 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.round((bulkProgress.current / bulkProgress.total) * 100)}%`,
                          background:
                            "linear-gradient(90deg, var(--color-violet), var(--color-indigo))",
                        }}
                      />
                    </div>
                    <p className="text-[10px] text-muted truncate font-mono">
                      {bulkProgress.currentUrl}
                    </p>
                  </>
                )}

                <button
                  onClick={handleStopBulk}
                  className="w-full bg-danger/15 hover:bg-danger/25 text-danger border border-danger/30 font-semibold py-2 px-4 rounded-lg transition-colors text-xs"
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
                    className="w-full text-xs text-danger bg-danger/10 border border-danger/20 hover:border-danger/40 rounded-lg py-2 transition-colors"
                  >
                    Download {bulkFailedUrls.length} failed URL
                    {bulkFailedUrls.length !== 1 ? "s" : ""}
                  </button>
                )}
                <button
                  onClick={() => {
                    setBulkDone(false);
                    setBulkText("");
                    setBulkFailedUrls([]);
                  }}
                  className="w-full text-xs text-muted hover:text-text py-1.5 transition-colors"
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
