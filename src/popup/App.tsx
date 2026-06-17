import { useState, useEffect } from "react";
import ScrapeTab from "./components/ScrapeTab";

type PageType = "product" | "search" | "unsupported" | "loading";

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
  const [pageType, setPageType] = useState<PageType>("loading");

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      setPageType(tab?.url ? detectPageType(tab.url) : "unsupported");
    });
  }, []);

  return (
    <div className="w-[400px] min-h-[300px] bg-white font-sans">
      <div className="bg-orange-500 px-4 py-3 flex items-center justify-between">
        <h1 className="text-white font-bold text-lg">Temu Scraper</h1>
        <PageBadge type={pageType} />
      </div>

      <div className="p-4">
        <ScrapeTab pageType={pageType} />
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
