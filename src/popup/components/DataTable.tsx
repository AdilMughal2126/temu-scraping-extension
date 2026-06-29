import { useState, useEffect, useCallback } from "react";
import { getProducts, getSessions, deleteSession, clearAll } from "../../utils/storage";
import { exportStoredProducts, downloadFile, getFilename } from "../../utils/exporter";
import type { StoredProduct, StoredSession } from "../../utils/types";

type SortCol =
  | "title"
  | "price"
  | "originalPrice"
  | "discountPercent"
  | "rating"
  | "reviewCount"
  | "scrapedAt";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 50;

interface Props {
  selectedKeys: Set<string>;
  onSelectionChange: (keys: Set<string>) => void;
}

export default function DataTable({ selectedKeys, onSelectionChange }: Props) {
  const [products, setProducts] = useState<StoredProduct[]>([]);
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [loading, setLoading] = useState(true);

  const [keyword, setKeyword] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minRating, setMinRating] = useState<"" | "4" | "4.5">("");
  const [filterSession, setFilterSession] = useState<string>("");

  const [sortCol, setSortCol] = useState<SortCol>("scrapedAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const [page, setPage] = useState(1);

  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [prods, sess] = await Promise.all([
        getProducts({
          keyword: keyword || undefined,
          minPrice: minPrice !== "" ? parseFloat(minPrice) : null,
          maxPrice: maxPrice !== "" ? parseFloat(maxPrice) : null,
          minRating: minRating !== "" ? parseFloat(minRating) : null,
          sessionId: filterSession || null,
        }),
        getSessions(),
      ]);
      setProducts(prods);
      setSessions(sess);
      setPage(1);
    } finally {
      setLoading(false);
    }
  }, [keyword, minPrice, maxPrice, minRating, filterSession]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handler = (msg: { action: string }) => {
      if (msg.action === "SCRAPE_COMPLETE" || msg.action === "BULK_COMPLETE") load();
    };
    chrome.runtime.onMessage.addListener(handler);
    return () => chrome.runtime.onMessage.removeListener(handler);
  }, [load]);

  function handleSort(col: SortCol) {
    if (col === sortCol) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  }

  const sorted = [...products].sort((a, b) => {
    const mul = sortDir === "asc" ? 1 : -1;
    const av = a[sortCol] ?? "";
    const bv = b[sortCol] ?? "";
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * mul;
    return String(av).localeCompare(String(bv)) * mul;
  });

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageItems = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const allPageSelected =
    pageItems.length > 0 && pageItems.every((p) => selectedKeys.has(p.storeKey));

  function toggleSelectAll() {
    const next = new Set(selectedKeys);
    if (allPageSelected) {
      pageItems.forEach((p) => next.delete(p.storeKey));
    } else {
      pageItems.forEach((p) => next.add(p.storeKey));
    }
    onSelectionChange(next);
  }

  function toggleRow(key: string) {
    const next = new Set(selectedKeys);
    next.has(key) ? next.delete(key) : next.add(key);
    onSelectionChange(next);
  }

  function handleExport(format: "csv" | "json") {
    const exportItems =
      selectedKeys.size > 0
        ? products.filter((p) => selectedKeys.has(p.storeKey))
        : products;
    const content = exportStoredProducts(exportItems, format);
    downloadFile(
      content,
      getFilename(format, "temu-data"),
      format === "csv" ? "text/csv" : "application/json",
    );
  }

  async function handleClearAll() {
    await clearAll();
    setConfirmClear(false);
    onSelectionChange(new Set());
    await load();
  }

  async function handleDeleteSession() {
    if (!filterSession) return;
    await deleteSession(filterSession);
    setFilterSession("");
    setConfirmDeleteSession(false);
    onSelectionChange(new Set());
    await load();
  }

  function SortHeader({
    col,
    label,
    className = "",
  }: {
    col: SortCol;
    label: string;
    className?: string;
  }) {
    const active = sortCol === col;
    return (
      <th
        className={`px-2 py-2 text-left text-[10px] font-semibold text-muted uppercase tracking-widest cursor-pointer select-none whitespace-nowrap hover:text-text transition-colors ${className}`}
        onClick={() => handleSort(col)}
      >
        {label}
        <span className={`ml-0.5 text-[8px] ${active ? "text-accent" : "text-muted/40"}`}>
          {active ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}
        </span>
      </th>
    );
  }

  const exportCount = selectedKeys.size > 0 ? selectedKeys.size : products.length;

  const inputCls =
    "bg-raised border border-border text-text placeholder:text-muted text-xs rounded-md px-2 py-1.5 focus:outline-none focus:border-accent";

  return (
    <div className="flex flex-col gap-3">
      {/* Session + clear row */}
      <div className="flex items-center gap-2">
        <select
          value={filterSession}
          onChange={(e) => setFilterSession(e.target.value)}
          className={`flex-1 ${inputCls}`}
        >
          <option value="">All sessions ({sessions.length})</option>
          {sessions.map((s) => (
            <option key={s.sessionId} value={s.sessionId}>
              {s.name} ({s.productCount})
            </option>
          ))}
        </select>

        {filterSession && (
          <button
            onClick={() => setConfirmDeleteSession(true)}
            className="text-xs text-danger/70 hover:text-danger border border-danger/20 hover:border-danger/40 rounded-md px-2 py-1.5 whitespace-nowrap transition-colors"
          >
            Delete
          </button>
        )}

        <button
          onClick={() => setConfirmClear(true)}
          className="text-xs text-muted hover:text-danger border border-border hover:border-danger/30 rounded-md px-2 py-1.5 whitespace-nowrap transition-colors"
        >
          Clear All
        </button>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          placeholder="Search titles..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className={`flex-1 ${inputCls}`}
        />
        <input
          type="number"
          placeholder="$min"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
          className={`w-14 ${inputCls} font-mono`}
        />
        <input
          type="number"
          placeholder="$max"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className={`w-14 ${inputCls} font-mono`}
        />
        <select
          value={minRating}
          onChange={(e) => setMinRating(e.target.value as "" | "4" | "4.5")}
          className={inputCls}
        >
          <option value="">★ Any</option>
          <option value="4">4+</option>
          <option value="4.5">4.5+</option>
        </select>
      </div>

      {/* Count / selection */}
      <div className="text-xs text-muted font-mono">
        {products.length === 0 ? (
          "No products found"
        ) : (
          <>
            <span className="text-text">{products.length}</span>{" "}
            product{products.length !== 1 ? "s" : ""}
            {selectedKeys.size > 0 && (
              <span>
                {" · "}
                <span className="text-accent">{selectedKeys.size} selected</span>{" "}
                <button
                  onClick={() => onSelectionChange(new Set())}
                  className="underline text-muted hover:text-text"
                >
                  clear
                </button>
              </span>
            )}
          </>
        )}
      </div>

      {loading && products.length === 0 ? (
        <div className="flex items-center justify-center py-12 text-muted text-xs">
          Loading...
        </div>
      ) : products.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-raised border border-border flex items-center justify-center mb-3">
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              stroke="var(--color-muted)"
              strokeWidth="1.5"
              strokeLinecap="round"
            >
              <rect x="2" y="2" width="16" height="16" rx="2" />
              <line x1="2" y1="7" x2="18" y2="7" />
              <line x1="7" y1="7" x2="7" y2="18" />
            </svg>
          </div>
          <p className="text-sm font-medium text-text mb-1">No data yet</p>
          <p className="text-xs text-muted">Scrape a Temu page to see results here.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto border border-border rounded-lg">
            <table className="min-w-[560px] w-full text-xs border-collapse">
              <thead className="bg-raised border-b border-border">
                <tr>
                  <th className="px-2 py-2 w-8">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={toggleSelectAll}
                      className="accent-accent w-3.5 h-3.5"
                    />
                  </th>
                  <SortHeader col="title" label="Title" className="min-w-[130px]" />
                  <SortHeader col="price" label="Price" />
                  <SortHeader col="originalPrice" label="Orig" />
                  <SortHeader col="discountPercent" label="Disc%" />
                  <SortHeader col="rating" label="★" />
                  <SortHeader col="reviewCount" label="Rev" />
                  <SortHeader col="scrapedAt" label="Date" />
                  <th className="px-2 py-2 w-6" />
                </tr>
              </thead>
              <tbody>
                {pageItems.map((p) => (
                  <tr
                    key={p.storeKey}
                    className={`border-b border-border/50 transition-colors ${
                      selectedKeys.has(p.storeKey)
                        ? "bg-accent/5 hover:bg-accent/10"
                        : "hover:bg-raised"
                    }`}
                  >
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={selectedKeys.has(p.storeKey)}
                        onChange={() => toggleRow(p.storeKey)}
                        className="accent-accent w-3.5 h-3.5"
                      />
                    </td>
                    <td className="px-2 py-1.5 max-w-[130px]">
                      <span className="block truncate text-text" title={p.title ?? ""}>
                        {p.title ?? "—"}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-success font-mono font-medium">
                      {p.price != null ? `$${p.price.toFixed(2)}` : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-muted font-mono line-through">
                      {p.originalPrice != null ? `$${p.originalPrice.toFixed(2)}` : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-accent font-mono">
                      {p.discountPercent != null ? `${p.discountPercent}%` : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-warn font-mono">
                      {p.rating != null ? p.rating : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-muted font-mono">
                      {p.reviewCount != null ? p.reviewCount.toLocaleString() : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-muted font-mono text-[10px]">
                      {p.scrapedAt ? p.scrapedAt.slice(0, 10) : "—"}
                    </td>
                    <td className="px-2 py-1.5">
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-indigo/60 hover:text-indigo transition-colors"
                        title="Open product"
                      >
                        ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 text-xs">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-2 py-1 rounded border border-border text-muted hover:text-text disabled:opacity-30 transition-colors"
              >
                ‹
              </button>
              <span className="text-muted font-mono">
                {page} / {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-2 py-1 rounded border border-border text-muted hover:text-text disabled:opacity-30 transition-colors"
              >
                ›
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1 border-t border-border">
            <span className="text-xs text-muted flex-1 font-mono">
              {selectedKeys.size > 0
                ? `Export ${selectedKeys.size} selected`
                : `Export all ${exportCount}`}
            </span>
            <button
              onClick={() => handleExport("csv")}
              className="text-xs bg-raised hover:bg-border text-text border border-border px-3 py-1.5 rounded-md font-bold tracking-wider uppercase transition-colors"
            >
              CSV
            </button>
            <button
              onClick={() => handleExport("json")}
              className="text-xs bg-raised hover:bg-border text-text border border-border px-3 py-1.5 rounded-md font-bold tracking-wider uppercase transition-colors"
            >
              JSON
            </button>
          </div>
        </>
      )}

      {/* Modals */}
      {confirmDeleteSession && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-surface border border-border rounded-xl shadow-xl p-5 mx-4 max-w-xs w-full">
            <p className="text-sm font-semibold text-text mb-1">Delete this session?</p>
            <p className="text-xs text-muted mb-4">
              All products in this session will be permanently removed.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDeleteSession(false)}
                className="flex-1 text-sm border border-border text-muted hover:text-text rounded-lg py-2 hover:bg-raised transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteSession}
                className="flex-1 text-sm bg-danger/20 hover:bg-danger/30 text-danger border border-danger/30 rounded-lg py-2 font-medium transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmClear && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-surface border border-border rounded-xl shadow-xl p-5 mx-4 max-w-xs w-full">
            <p className="text-sm font-semibold text-text mb-1">Clear all data?</p>
            <p className="text-xs text-muted mb-4">
              All products and sessions will be permanently deleted.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmClear(false)}
                className="flex-1 text-sm border border-border text-muted hover:text-text rounded-lg py-2 hover:bg-raised transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleClearAll}
                className="flex-1 text-sm bg-danger/20 hover:bg-danger/30 text-danger border border-danger/30 rounded-lg py-2 font-medium transition-colors"
              >
                Clear All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
