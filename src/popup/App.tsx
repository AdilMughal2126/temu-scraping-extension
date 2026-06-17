import { useState, useEffect } from "react";
import ScrapeTab from "./components/ScrapeTab";
import DataTable from "./components/DataTable";
import ExportTab from "./components/ExportTab";
import SettingsTab from "./components/SettingsTab";

type Tab = "scrape" | "data" | "export" | "settings";
type PageType = "product" | "search" | "unsupported" | "loading";

const TABS: { id: Tab; label: string }[] = [
  { id: "scrape", label: "Scrape" },
  { id: "data", label: "Data" },
  { id: "export", label: "Export" },
  { id: "settings", label: "Settings" },
];

function detectPageType(url: string): PageType {
  if (!url.includes("temu.com")) return "unsupported";
  if (
    url.includes("goods.html") ||
    url.includes("goods_id=") ||
    url.match(/\/[a-z0-9-]+-g-?\d+\.html/) ||
    url.match(/\/-w-\d+\.html/) ||
    url.match(/\/ul\/[^?]+\.html/)
  )
    return "product";
  if (
    url.includes("search_result") ||
    url.includes("search_key=") ||
    url.includes("/search?")
  )
    return "search";
  return "unsupported";
}

export default function App() {
  const [tab, setTab] = useState<Tab>("scrape");
  const [pageType, setPageType] = useState<PageType>("loading");
  // Lifted selection state — shared between DataTable and ExportTab
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, ([activeTab]) => {
      setPageType(activeTab?.url ? detectPageType(activeTab.url) : "unsupported");
    });
  }, []);

  return (
    <div className="w-[400px] min-h-[420px] bg-white font-sans flex flex-col">
      {/* Header */}
      <div className="bg-orange-500 px-4 py-3 flex items-center justify-between shrink-0">
        <h1 className="text-white font-bold text-lg">Temu Scraper</h1>
        <PageBadge type={pageType} />
      </div>

      {/* Tab nav */}
      <div className="flex border-b border-gray-100 shrink-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-2.5 text-xs font-semibold transition-colors ${
              tab === t.id
                ? "border-b-2 border-orange-500 text-orange-600"
                : "text-gray-400 hover:text-gray-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 p-4 overflow-y-auto">
        {tab === "scrape" && <ScrapeTab pageType={pageType} />}
        {tab === "data" && (
          <DataTable selectedKeys={selectedKeys} onSelectionChange={setSelectedKeys} />
        )}
        {tab === "export" && <ExportTab selectedKeys={selectedKeys} />}
        {tab === "settings" && <SettingsTab />}
      </div>

      {/* Footer */}
      <div className="shrink-0 border-t border-gray-100 px-4 py-2 flex justify-end">
        <button
          onClick={() => chrome.runtime.openOptionsPage()}
          className="text-xs text-gray-400 hover:text-orange-500 transition-colors"
        >
          Open full settings ↗
        </button>
      </div>
    </div>
  );
}

function PageBadge({ type }: { type: PageType }) {
  const styles: Record<PageType, string> = {
    product: "bg-green-100 text-green-700",
    search: "bg-blue-100 text-blue-700",
    unsupported: "bg-gray-100 text-gray-500",
    loading: "bg-gray-100 text-gray-400",
  };
  const labels: Record<PageType, string> = {
    product: "Product Page",
    search: "Search Page",
    unsupported: "Not Temu",
    loading: "Detecting...",
  };
  return (
    <span className={`text-xs font-medium px-2 py-1 rounded-full ${styles[type]}`}>
      {labels[type]}
    </span>
  );
}
