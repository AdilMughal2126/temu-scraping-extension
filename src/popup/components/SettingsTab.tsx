import { useState, useEffect } from "react";
import { DEFAULT_SETTINGS, type AppSettings } from "../../utils/types";
import { clearAll } from "../../utils/storage";

export default function SettingsTab() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    chrome.storage.sync.get("appSettings", (result) => {
      if (result.appSettings) {
        setSettings({ ...DEFAULT_SETTINGS, ...result.appSettings });
      }
    });
  }, []);

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  }

  function handleSave() {
    chrome.storage.sync.set({ appSettings: settings }, () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    });
  }

  function handleReset() {
    setSettings(DEFAULT_SETTINGS);
    chrome.storage.sync.set({ appSettings: DEFAULT_SETTINGS });
    setSaved(false);
  }

  const sectionLabel = "text-[10px] font-semibold text-muted uppercase tracking-widest";

  return (
    <div className="space-y-5">
      {/* Delay */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className={sectionLabel}>Delay between requests</label>
          <span className="text-sm font-mono text-text font-medium">{settings.delayMs}ms</span>
        </div>
        <input
          type="range"
          min={500}
          max={5000}
          step={100}
          value={settings.delayMs}
          onChange={(e) => update("delayMs", parseInt(e.target.value))}
          className="w-full accent-accent"
        />
        <div className="flex justify-between text-[10px] text-muted mt-1 font-mono">
          <span>500ms</span>
          <span>5000ms</span>
        </div>
      </div>

      {/* Jitter */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-text">Delay jitter</p>
          <p className="text-xs text-muted mt-0.5">±20% randomization to avoid patterns</p>
        </div>
        <button
          onClick={() => update("jitterEnabled", !settings.jitterEnabled)}
          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
            settings.jitterEnabled ? "bg-accent" : "bg-raised border border-border"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full shadow-sm transition-transform ${
              settings.jitterEnabled ? "translate-x-5 bg-white" : "bg-muted"
            }`}
          />
        </button>
      </div>

      {/* Max pages */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-sm font-medium text-text">Max pages per search scrape</label>
        </div>
        <input
          type="number"
          min={1}
          max={100}
          value={settings.maxPages}
          onChange={(e) => update("maxPages", Math.max(1, parseInt(e.target.value) || 1))}
          className="w-24 bg-raised border border-border text-text rounded-lg px-3 py-1.5 text-sm font-mono focus:outline-none focus:border-accent"
        />
      </div>

      {/* Auto-dedup */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-text">Auto-deduplicate</p>
          <p className="text-xs text-muted mt-0.5">Skip products already in the current session</p>
        </div>
        <button
          onClick={() => update("autoDeduplication", !settings.autoDeduplication)}
          className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
            settings.autoDeduplication ? "bg-accent" : "bg-raised border border-border"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full shadow-sm transition-transform ${
              settings.autoDeduplication ? "translate-x-5 bg-white" : "bg-muted"
            }`}
          />
        </button>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          onClick={handleSave}
          className={`flex-1 font-semibold py-2 rounded-lg transition-colors text-sm ${
            saved
              ? "bg-success/15 text-success border border-success/30"
              : "bg-accent hover:bg-accent/90 text-white"
          }`}
        >
          {saved ? "✓ Saved" : "Save Settings"}
        </button>
        <button
          onClick={handleReset}
          className="px-4 py-2 text-sm text-muted hover:text-text border border-border hover:bg-raised rounded-lg transition-colors"
        >
          Reset
        </button>
      </div>

      <div className="border-t border-border pt-4">
        <button
          onClick={() => setConfirmClear(true)}
          className="w-full py-2 text-sm text-danger/70 hover:text-danger border border-danger/20 hover:border-danger/40 rounded-lg transition-colors"
        >
          Clear all stored data
        </button>
      </div>

      {confirmClear && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-surface border border-border rounded-xl shadow-xl p-5 mx-4 max-w-xs w-full">
            <p className="text-sm font-semibold text-text mb-1">Clear all data?</p>
            <p className="text-xs text-muted mb-4">
              All scraped products and sessions will be permanently deleted from IndexedDB.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setConfirmClear(false)}
                className="flex-1 text-sm border border-border text-muted hover:text-text rounded-lg py-2 hover:bg-raised transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await clearAll();
                  setConfirmClear(false);
                }}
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
