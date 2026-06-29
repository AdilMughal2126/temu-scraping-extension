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
    return () => {
      cancelled = true;
    };
  }, [scope, filterSession, selectedKeys]);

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

  const scopeOptions: { value: Scope; label: string; disabled?: boolean }[] = [
    { value: "all", label: "All products" },
    {
      value: "selected",
      label: `Selected rows (${selectedKeys.size})`,
      disabled: selectedKeys.size === 0,
    },
    { value: "session", label: "Specific session" },
  ];

  const sectionLabel = "text-[10px] font-semibold text-muted uppercase tracking-widest mb-2";
  const inputCls =
    "w-full text-sm bg-raised border border-border text-text rounded-lg px-3 py-2 focus:outline-none focus:border-accent placeholder:text-muted";

  return (
    <div className="space-y-5">
      {/* Format */}
      <div>
        <p className={sectionLabel}>Format</p>
        <div className="flex gap-2">
          {(["csv", "json"] as Format[]).map((f) => (
            <button
              key={f}
              onClick={() => setFormat(f)}
              className={`px-4 py-1.5 rounded-md text-xs font-bold tracking-wider uppercase transition-colors ${
                format === f
                  ? "bg-accent text-white"
                  : "bg-raised text-muted hover:text-text border border-border"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Scope */}
      <div>
        <p className={sectionLabel}>Scope</p>
        <div className="space-y-2.5">
          {scopeOptions.map((opt) => (
            <label
              key={opt.value}
              className={`flex items-center gap-2.5 cursor-pointer ${opt.disabled ? "opacity-40 cursor-not-allowed" : ""}`}
            >
              <input
                type="radio"
                name="export-scope"
                value={opt.value}
                checked={scope === opt.value}
                onChange={() => !opt.disabled && setScope(opt.value)}
                disabled={opt.disabled}
                className="accent-accent w-3.5 h-3.5 shrink-0"
              />
              <span className="text-sm text-text">{opt.label}</span>
            </label>
          ))}
        </div>

        {scope === "selected" && selectedKeys.size === 0 && (
          <p className="mt-2 text-xs text-warn bg-warn/10 border border-warn/20 rounded-md px-2.5 py-1.5">
            Select rows in the Data tab first
          </p>
        )}

        {scope === "session" && (
          <select
            value={filterSession}
            onChange={(e) => setFilterSession(e.target.value)}
            className={`mt-2 ${inputCls}`}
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
        <p className={sectionLabel}>Filename</p>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            className={`flex-1 ${inputCls} font-mono text-xs`}
          />
          <span className="text-xs text-muted whitespace-nowrap font-mono">.{format}</span>
        </div>
      </div>

      {/* Count preview */}
      <div className="bg-raised border border-border rounded-lg px-4 py-3 flex items-baseline gap-2">
        <span className="text-2xl font-bold font-mono text-text leading-none">{count}</span>
        <span className="text-xs text-muted">
          product{count !== 1 ? "s" : ""} will be exported
        </span>
      </div>

      <button
        onClick={handleExport}
        disabled={count === 0 || loading || (scope === "selected" && selectedKeys.size === 0)}
        className="w-full bg-accent hover:bg-accent/90 disabled:bg-accent/30 disabled:cursor-not-allowed text-white font-semibold py-2.5 px-4 rounded-lg transition-colors text-sm tracking-wide"
      >
        {loading ? "Preparing..." : `Download ${format.toUpperCase()}`}
      </button>
    </div>
  );
}
