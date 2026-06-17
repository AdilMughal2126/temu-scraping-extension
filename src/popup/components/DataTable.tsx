import { useState, useEffect, useCallback } from "react";
import { getProducts, getSessions, deleteSession, clearAll } from "../../utils/storage";
import { toCSVCards, toJSONCards, downloadFile, getFilename } from "../../utils/exporter";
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

export default function DataTable() {
  const [products, setProducts] = useState<StoredProduct[]>([]);
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [keyword, setKeyword] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minRating, setMinRating] = useState<"" | "4" | "4.5">("");
  const [filterSession, setFilterSession] = useState<string>("");

  // Sort
  const [sortCol, setSortCol] = useState<SortCol>("scrapedAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // Pagination
  const [page, setPage] = useState(1);

  // Selection
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Confirm clear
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
      setSelected(new Set());
    } finally {
      setLoading(false);
    }
  }, [keyword, minPrice, maxPrice, minRating, filterSession]);

  useEffect(() => {
    load();
  }, [load]);

  // Auto-refresh when a scrape completes
  useEffect(() => {
    const handler = (msg: { action: string }) => {
      if (msg.action === "SCRAPE_COMPLETE") load();
    };
    chrome.runtime.onMessage.addListener(handler);
    return () => chrome.runtime.onMessage.removeListener(handler);
  }, [load]);

  // ── Sorting ─────────────────────────────────────────────────────────────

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

  // ── Pagination ───────────────────────────────────────────────────────────

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageItems = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // ── Selection ────────────────────────────────────────────────────────────

  const allPageSelected =
    pageItems.length > 0 && pageItems.every((p) => selected.has(p.storeKey));

  function toggleSelectAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageItems.forEach((p) => next.delete(p.storeKey));
      } else {
        pageItems.forEach((p) => next.add(p.storeKey));
      }
      return next;
    });
  }

  function toggleRow(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  // ── Export ───────────────────────────────────────────────────────────────

  function handleExport(format: "csv" | "json") {
    const exportItems =
      selected.size > 0
        ? products.filter((p) => selected.has(p.storeKey))
        : products;

    const { storeKey: _a, sessionId: _b, ..._ } = exportItems[0] ?? {};
    void _;
    const cards = exportItems.map(({ storeKey: _sk, sessionId: _sid, ...card }) => card);
    const content = format === "csv" ? toCSVCards(cards) : toJSONCards(cards);
    const mime = format === "csv" ? "text/csv" : "application/json";
    downloadFile(content, getFilename(format, "temu-data"), mime);
  }

  // ── Clear / Delete ───────────────────────────────────────────────────────

  async function handleClearAll() {
    await clearAll();
    setConfirmClear(false);
    await load();
  }

  async function handleDeleteSession() {
    if (!filterSession) return;
    await deleteSession(filterSession);
    setFilterSession("");
    setConfirmDeleteSession(false);
    await load();
  }

  // ── Sort header ──────────────────────────────────────────────────────────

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
        className={`px-2 py-2 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide cursor-pointer select-none whitespace-nowrap hover:text-gray-700 ${className}`}
        onClick={() => handleSort(col)}
      >
        {label}
        <span className="ml-0.5 text-gray-300">
          {active ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}
        </span>
      </th>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-gray-400 text-sm">
        Loading data...
      </div>
    );
  }

  const exportCount = selected.size > 0 ? selected.size : products.length;

  return (
    <div className="flex flex-col gap-3">
      {/* Session + Clear */}
      <div className="flex items-center gap-2">
        <select
          value={filterSession}
          onChange={(e) => setFilterSession(e.target.value)}
          className="flex-1 text-xs border border-gray-200 rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-400 bg-white"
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
            className="text-xs text-red-500 hover:text-red-700 border border-red-200 rounded-md px-2 py-1.5 whitespace-nowrap"
          >
            Delete
          </button>
        )}

        <button
          onClick={() => setConfirmClear(true)}
          className="text-xs text-gray-500 hover:text-red-600 border border-gray-200 rounded-md px-2 py-1.5 whitespace-nowrap"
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
          className="flex-1 text-xs border border-gray-200 rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-400"
        />
        <input
          type="number"
          placeholder="$min"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
          className="w-14 text-xs border border-gray-200 rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-400"
        />
        <input
          type="number"
          placeholder="$max"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="w-14 text-xs border border-gray-200 rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-400"
        />
        <select
          value={minRating}
          onChange={(e) => setMinRating(e.target.value as "" | "4" | "4.5")}
          className="text-xs border border-gray-200 rounded-md px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-orange-400 bg-white"
        >
          <option value="">⭐ Any</option>
          <option value="4">4+</option>
          <option value="4.5">4.5+</option>
        </select>
      </div>

      {/* Result count */}
      <div className="text-xs text-gray-400">
        {products.length === 0 ? (
          "No products found"
        ) : (
          <>
            {products.length} product{products.length !== 1 ? "s" : ""}
            {selected.size > 0 && ` · ${selected.size} selected`}
          </>
        )}
      </div>

      {/* Table */}
      {products.length === 0 ? (
        <div className="text-center py-10 text-sm text-gray-400 bg-gray-50 rounded-lg">
          <p className="font-medium text-gray-500 mb-1">No data yet</p>
          <p>Scrape a Temu page to see results here.</p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto border border-gray-100 rounded-lg">
            <table className="min-w-[560px] w-full text-xs border-collapse">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-2 py-2 w-8">
                    <input
                      type="checkbox"
                      checked={allPageSelected}
                      onChange={toggleSelectAll}
                      className="accent-orange-500"
                    />
                  </th>
                  <SortHeader col="title" label="Title" className="min-w-[130px]" />
                  <SortHeader col="price" label="Price" />
                  <SortHeader col="originalPrice" label="Orig" />
                  <SortHeader col="discountPercent" label="Disc%" />
                  <SortHeader col="rating" label="Rating" />
                  <SortHeader col="reviewCount" label="Rev" />
                  <SortHeader col="scrapedAt" label="Date" />
                  <th className="px-2 py-2 w-6" />
                </tr>
              </thead>
              <tbody>
                {pageItems.map((p) => (
                  <tr
                    key={p.storeKey}
                    className={`border-b border-gray-50 hover:bg-orange-50 transition-colors ${selected.has(p.storeKey) ? "bg-orange-50" : ""}`}
                  >
                    <td className="px-2 py-1.5">
                      <input
                        type="checkbox"
                        checked={selected.has(p.storeKey)}
                        onChange={() => toggleRow(p.storeKey)}
                        className="accent-orange-500"
                      />
                    </td>
                    <td className="px-2 py-1.5 max-w-[130px]">
                      <span className="block truncate" title={p.title ?? ""}>
                        {p.title ?? "—"}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-green-700 font-medium">
                      {p.price != null ? `$${p.price.toFixed(2)}` : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-gray-400 line-through">
                      {p.originalPrice != null ? `$${p.originalPrice.toFixed(2)}` : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-orange-600">
                      {p.discountPercent != null ? `${p.discountPercent}%` : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      {p.rating != null ? `${p.rating}⭐` : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-gray-500">
                      {p.reviewCount != null ? p.reviewCount.toLocaleString() : "—"}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap text-gray-400">
                      {p.scrapedAt ? p.scrapedAt.slice(0, 10) : "—"}
                    </td>
                    <td className="px-2 py-1.5">
                      <a
                        href={p.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-400 hover:text-blue-600"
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

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 text-xs">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-2 py-1 rounded border border-gray-200 disabled:opacity-40"
              >
                ‹
              </button>
              <span className="text-gray-500">
                {page} / {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-2 py-1 rounded border border-gray-200 disabled:opacity-40"
              >
                ›
              </button>
            </div>
          )}

          {/* Export bar */}
          <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
            <span className="text-xs text-gray-400 flex-1">
              {selected.size > 0
                ? `Export ${selected.size} selected`
                : `Export all ${exportCount}`}
            </span>
            <button
              onClick={() => handleExport("csv")}
              className="text-xs bg-gray-700 hover:bg-gray-800 text-white px-3 py-1.5 rounded-md font-medium"
            >
              CSV
            </button>
            <button
              onClick={() => handleExport("json")}
              className="text-xs bg-gray-700 hover:bg-gray-800 text-white px-3 py-1.5 rounded-md font-medium"
            >
              JSON
            </button>
          </div>
        </>
      )}

      {/* Confirm: Delete session */}
      {confirmDeleteSession && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-lg p-5 mx-4 max-w-xs w-full">
            <p className="text-sm font-medium text-gray-800 mb-1">Delete this session?</p>
            <p className="text-xs text-gray-500 mb-4">
              All products in this session will be permanently removed.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmDeleteSession(false)}
                className="flex-1 text-sm border border-gray-200 rounded-lg py-2 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteSession}
                className="flex-1 text-sm bg-red-500 hover:bg-red-600 text-white rounded-lg py-2 font-medium"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm: Clear all */}
      {confirmClear && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl shadow-lg p-5 mx-4 max-w-xs w-full">
            <p className="text-sm font-medium text-gray-800 mb-1">Clear all data?</p>
            <p className="text-xs text-gray-500 mb-4">
              All products and sessions will be permanently deleted.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmClear(false)}
                className="flex-1 text-sm border border-gray-200 rounded-lg py-2 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleClearAll}
                className="flex-1 text-sm bg-red-500 hover:bg-red-600 text-white rounded-lg py-2 font-medium"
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
