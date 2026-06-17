import { useState, useEffect } from "react";
import { getProducts, getProductsByKeys, getSessions } from "../../utils/storage";
import { exportStoredProducts, downloadFile } from "../../utils/exporter";
import type { StoredSession } from "../../utils/types";

type Format = "csv" | "json";
type Scope = "all" | "selected" | "session";

function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

interface Props {
  selectedKeys: Set<string>;
}

export default function ExportTab({ selectedKeys }: Props) {
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [scope, setScope] = useState<Scope>("all");
  const [filterSession, setFilterSession] = useState<string>("");
  const [format, setFormat] = useState<Format>("csv");
  const [filename, setFilename] = useState(`temu-products-${todayString()}`);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getSessions().then(setSessions);
  }, []);

  // Update count preview reactively
  useEffect(() => {
    let cancelled = false;

    async function updateCount() {
      let n = 0;
      if (scope === "selected") {
        n = selectedKeys.size;
      } else if (scope === "session") {
        const prods = await getProducts({ sessionId: filterSession || null });
        n = prods.length;
      } else {
        const prods = await getProducts();
        n = prods.length;
      }
      if (!cancelled) setCount(n);
    }

    updateCount();
    return () => { cancelled = true; };
  }, [scope, filterSession, selectedKeys]);

  // Update filename extension suggestion when format changes
  useEffect(() => {
    setFilename((prev) => {
      const base = prev.replace(/\.(csv|json)$/, "");
      return base;
    });
  }, [format]);

  async function handleExport() {
    setLoading(true);
    try {
      let products;

      if (scope === "selected") {
        products = await getProductsByKeys(Array.from(selectedKeys));
      } else if (scope === "session") {
        products = await getProducts({ sessionId: filterSession || null });
      } else {
        products = await getProducts();
      }

      const content = exportStoredProducts(products, format);
      const mime = format === "csv" ? "text/csv" : "application/json";
      const safeFilename = (filename.trim() || `temu-products-${todayString()}`) + `.${format}`;
      downloadFile(content, safeFilename, mime);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Format */}
      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
          Format
        </p>
        <div className="flex gap-4">
          {(["csv", "json"] as Format[]).map((f) => (
            <label key={f} className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="export-format"
                value={f}
                checked={format === f}
                onChange={() => setFormat(f)}
                className="accent-orange-500"
              />
              <span className="text-sm font-medium text-gray-700 uppercase">{f}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Scope */}
      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
          Scope
        </p>
        <div className="space-y-2">
          {(
            [
              { value: "all", label: "All products" },
              {
                value: "selected",
                label: `Selected rows (${selectedKeys.size})`,
                disabled: selectedKeys.size === 0,
              },
              { value: "session", label: "Specific session" },
            ] as { value: Scope; label: string; disabled?: boolean }[]
          ).map((opt) => (
            <label
              key={opt.value}
              className={`flex items-center gap-2 cursor-pointer ${opt.disabled ? "opacity-40 cursor-not-allowed" : ""}`}
            >
              <input
                type="radio"
                name="export-scope"
                value={opt.value}
                checked={scope === opt.value}
                onChange={() => !opt.disabled && setScope(opt.value)}
                disabled={opt.disabled}
                className="accent-orange-500"
              />
              <span className="text-sm text-gray-700">{opt.label}</span>
            </label>
          ))}
        </div>

        {scope === "selected" && selectedKeys.size === 0 && (
          <p className="mt-2 text-xs text-amber-600 bg-amber-50 rounded-md px-2 py-1.5">
            Select rows in the Data tab first
          </p>
        )}

        {scope === "session" && (
          <select
            value={filterSession}
            onChange={(e) => setFilterSession(e.target.value)}
            className="mt-2 w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-orange-400 bg-white"
          >
            <option value="">All sessions</option>
            {sessions.map((s) => (
              <option key={s.sessionId} value={s.sessionId}>
                {s.name} ({s.productCount})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Filename */}
      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
          Filename
        </p>
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-orange-400"
          />
          <span className="text-sm text-gray-400 whitespace-nowrap">.{format}</span>
        </div>
      </div>

      {/* Count preview */}
      <div className="bg-gray-50 rounded-lg px-4 py-3 text-sm text-gray-600">
        <span className="font-semibold text-gray-800">{count}</span> product
        {count !== 1 ? "s" : ""} will be exported
      </div>

      <button
        onClick={handleExport}
        disabled={count === 0 || loading || (scope === "selected" && selectedKeys.size === 0)}
        className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
      >
        {loading ? "Preparing..." : `Download ${format.toUpperCase()}`}
      </button>
    </div>
  );
}
