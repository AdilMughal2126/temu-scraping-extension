import { useState, useEffect } from "react";
import { DEFAULT_SETTINGS, type AppSettings } from "../../utils/types";

export default function SettingsTab() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);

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

  return (
    <div className="space-y-5">
      {/* Delay */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
            Delay between requests
          </label>
          <span className="text-sm font-medium text-gray-700">{settings.delayMs}ms</span>
        </div>
        <input
          type="range"
          min={500}
          max={5000}
          step={100}
          value={settings.delayMs}
          onChange={(e) => update("delayMs", parseInt(e.target.value))}
          className="w-full accent-orange-500"
        />
        <div className="flex justify-between text-xs text-gray-400 mt-1">
          <span>500ms</span>
          <span>5000ms</span>
        </div>
      </div>

      {/* Jitter */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-700">Delay jitter</p>
          <p className="text-xs text-gray-400">±20% randomization to avoid patterns</p>
        </div>
        <button
          onClick={() => update("jitterEnabled", !settings.jitterEnabled)}
          className={`relative w-11 h-6 rounded-full transition-colors ${settings.jitterEnabled ? "bg-orange-500" : "bg-gray-200"}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${settings.jitterEnabled ? "translate-x-5" : ""}`}
          />
        </button>
      </div>

      {/* Max pages */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-sm font-medium text-gray-700">Max pages per search scrape</label>
        </div>
        <input
          type="number"
          min={1}
          max={100}
          value={settings.maxPages}
          onChange={(e) => update("maxPages", Math.max(1, parseInt(e.target.value) || 1))}
          className="w-24 border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-orange-400"
        />
      </div>

      {/* Auto-dedup */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-700">Auto-deduplicate</p>
          <p className="text-xs text-gray-400">Skip products already in the current session</p>
        </div>
        <button
          onClick={() => update("autoDeduplication", !settings.autoDeduplication)}
          className={`relative w-11 h-6 rounded-full transition-colors ${settings.autoDeduplication ? "bg-orange-500" : "bg-gray-200"}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${settings.autoDeduplication ? "translate-x-5" : ""}`}
          />
        </button>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          onClick={handleSave}
          className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-semibold py-2 rounded-lg transition-colors text-sm"
        >
          {saved ? "Saved!" : "Save Settings"}
        </button>
        <button
          onClick={handleReset}
          className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700 border border-gray-200 rounded-lg"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
