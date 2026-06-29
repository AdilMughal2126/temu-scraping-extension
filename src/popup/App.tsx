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
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, ([activeTab]) => {
      setPageType(activeTab?.url ? detectPageType(activeTab.url) : "unsupported");
    });
  }, []);

  return (
    <div className="w-[400px] min-h-[420px] bg-bg text-text font-sans flex flex-col">
      <header className="bg-surface border-b border-border px-4 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-[6px] bg-accent flex items-center justify-center shrink-0">
            <LogoMark />
          </div>
          <span className="font-bold text-xs tracking-[0.18em] uppercase text-text">
            Temu Scraper
          </span>
        </div>
        <PageBadge type={pageType} />
      </header>

      <nav className="flex bg-surface border-b border-border shrink-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 text-[11px] font-semibold tracking-wide transition-colors border-b-2 ${
              tab === t.id
                ? "border-accent text-accent"
                : "border-transparent text-muted hover:text-text"
            }`}
          >
            <TabIcon id={t.id} />
            {t.label}
          </button>
        ))}
      </nav>

      <main className="flex-1 p-4 overflow-y-auto">
        {tab === "scrape" && <ScrapeTab pageType={pageType} />}
        {tab === "data" && (
          <DataTable selectedKeys={selectedKeys} onSelectionChange={setSelectedKeys} />
        )}
        {tab === "export" && <ExportTab selectedKeys={selectedKeys} />}
        {tab === "settings" && <SettingsTab />}
      </main>

      <footer className="shrink-0 border-t border-border bg-surface px-4 py-2 flex justify-end">
        <button
          onClick={() => chrome.runtime.openOptionsPage()}
          className="text-[11px] text-muted hover:text-accent transition-colors"
        >
          Full settings ↗
        </button>
      </footer>
    </div>
  );
}

function PageBadge({ type }: { type: PageType }) {
  const cfg: Record<PageType, { cls: string; label: string }> = {
    product: { cls: "text-success border-success/30 bg-success/10", label: "Product" },
    search: { cls: "text-indigo border-indigo/30 bg-indigo/10", label: "Search" },
    unsupported: { cls: "text-muted border-border bg-raised", label: "Not Temu" },
    loading: { cls: "text-muted border-border bg-raised", label: "···" },
  };
  const { cls, label } = cfg[type];
  return (
    <span
      className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border tracking-widest uppercase ${cls}`}
    >
      {label}
    </span>
  );
}

function LogoMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect x="1" y="1" width="6" height="6" rx="1" fill="white" fillOpacity="0.95" />
      <rect x="9" y="1" width="6" height="6" rx="1" fill="white" fillOpacity="0.55" />
      <rect x="1" y="9" width="6" height="6" rx="1" fill="white" fillOpacity="0.55" />
      <rect x="9" y="9" width="6" height="6" rx="1" fill="white" fillOpacity="0.2" />
    </svg>
  );
}

function TabIcon({ id }: { id: Tab }) {
  const base = {
    width: "12",
    height: "12",
    viewBox: "0 0 12 12",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.5",
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  if (id === "scrape")
    return (
      <svg {...base}>
        <circle cx="5.5" cy="5.5" r="4" />
        <line x1="8.6" y1="8.6" x2="11" y2="11" />
        <line x1="5.5" y1="3.5" x2="5.5" y2="7.5" />
        <line x1="3.5" y1="5.5" x2="7.5" y2="5.5" />
      </svg>
    );

  if (id === "data")
    return (
      <svg {...base}>
        <rect x="1" y="1" width="10" height="10" rx="1.5" />
        <line x1="1" y1="4.5" x2="11" y2="4.5" />
        <line x1="4.5" y1="4.5" x2="4.5" y2="11" />
      </svg>
    );

  if (id === "export")
    return (
      <svg {...base}>
        <path d="M6 7.5V1.5" />
        <path d="M3.5 4L6 1.5L8.5 4" />
        <path d="M1.5 8.5V10.5H10.5V8.5" />
      </svg>
    );

  return (
    <svg {...base}>
      <line x1="1" y1="3" x2="11" y2="3" />
      <line x1="1" y1="9" x2="11" y2="9" />
      <circle cx="3.5" cy="3" r="1.5" fill="var(--color-surface)" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="8.5" cy="9" r="1.5" fill="var(--color-surface)" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
