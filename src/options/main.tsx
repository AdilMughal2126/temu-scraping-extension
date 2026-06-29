import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import SettingsTab from "../popup/components/SettingsTab";

function OptionsPage() {
  return (
    <div className="max-w-lg mx-auto px-6 py-8 font-sans">
      <div className="flex items-center gap-3 mb-8">
        <div className="w-9 h-9 bg-accent rounded-[7px] flex items-center justify-center shrink-0">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
            <rect x="1" y="1" width="6" height="6" rx="1" fill="white" fillOpacity="0.95" />
            <rect x="9" y="1" width="6" height="6" rx="1" fill="white" fillOpacity="0.55" />
            <rect x="1" y="9" width="6" height="6" rx="1" fill="white" fillOpacity="0.55" />
            <rect x="9" y="9" width="6" height="6" rx="1" fill="white" fillOpacity="0.2" />
          </svg>
        </div>
        <div>
          <h1 className="text-base font-bold text-text tracking-[0.15em] uppercase">
            Temu Scraper
          </h1>
          <p className="text-xs text-muted tracking-wide">Settings</p>
        </div>
      </div>

      <div className="bg-surface rounded-xl border border-border p-6">
        <SettingsTab />
      </div>

      <p className="mt-6 text-center text-xs text-muted">
        Settings sync across your Chrome profile via chrome.storage.sync
      </p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <OptionsPage />
  </StrictMode>
);
