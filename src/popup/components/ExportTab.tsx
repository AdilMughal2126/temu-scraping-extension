import { useState, useEffect } from "react";
import { getProducts, getSessions } from "../../utils/storage";
import { toCSVCards, toJSONCards, downloadFile, getFilename } from "../../utils/exporter";
import type { StoredSession } from "../../utils/types";

type Format = "csv" | "json";

export default function ExportTab() {
  const [sessions, setSessions] = useState<StoredSession[]>([]);
  const [filterSession, setFilterSession] = useState<string>("");
  const [format, setFormat] = useState<Format>("csv");
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getSessions().then(setSessions);
  }, []);

  useEffect(() => {
    getProducts({ sessionId: filterSession || null }).then((p) => setCount(p.length));
  }, [filterSession]);

  async function handleExport() {
    setLoading(true);
    try {
      const products = await getProducts({ sessionId: filterSession || null });
      const cards = products.map(({ storeKey: _sk, sessionId: _sid, ...card }) => card);
      const content = format === "csv" ? toCSVCards(cards) : toJSONCards(cards);
      const mime = format === "csv" ? "text/csv" : "application/json";
      const prefix = filterSession
        ? `temu-session`
        : "temu-all";
      downloadFile(content, getFilename(format, prefix), mime);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
          Session
        </p>
        <select
          value={filterSession}
          onChange={(e) => setFilterSession(e.target.value)}
          className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-orange-400 bg-white"
        >
          <option value="">All sessions</option>
          {sessions.map((s) => (
            <option key={s.sessionId} value={s.sessionId}>
              {s.name} ({s.productCount})
            </option>
          ))}
        </select>
      </div>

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

      <div className="bg-gray-50 rounded-lg px-4 py-3 text-sm text-gray-600">
        <span className="font-semibold text-gray-800">{count}</span> product
        {count !== 1 ? "s" : ""} will be exported
      </div>

      <button
        onClick={handleExport}
        disabled={count === 0 || loading}
        className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white font-semibold py-2.5 px-4 rounded-lg transition-colors"
      >
        {loading ? "Preparing..." : `Download ${format.toUpperCase()}`}
      </button>

      <p className="text-xs text-gray-400 text-center">
        Per-row selection available in the Data tab
      </p>
    </div>
  );
}
