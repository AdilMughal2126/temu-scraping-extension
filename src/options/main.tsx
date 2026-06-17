import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import SettingsTab from "../popup/components/SettingsTab";

function OptionsPage() {
  return (
    <div className="max-w-lg mx-auto px-6 py-8 font-sans">
      <div className="flex items-center gap-3 mb-8">
        <div className="w-8 h-8 bg-orange-500 rounded-lg flex items-center justify-center">
          <span className="text-white text-sm font-bold">T</span>
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Temu Scraper</h1>
          <p className="text-sm text-gray-500">Settings</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <SettingsTab />
      </div>

      <p className="mt-6 text-center text-xs text-gray-400">
        Settings are synced across your Chrome profile via chrome.storage.sync
      </p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <OptionsPage />
  </StrictMode>
);
