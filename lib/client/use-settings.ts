"use client";
// Keeps the control panel settings in this browser, so they survive a refresh.
import { useEffect, useState } from "react";
import { DEFAULT_SETTINGS, settingsSchema, type Settings } from "@/lib/settings";

const KEY = "aria-settings";

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    try {
      const saved = settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") });
      if (saved.success) setSettings(saved.data);
    } catch {
      // Damaged or blocked storage: carry on with the defaults.
    }
  }, []);

  const save = (next: Settings) => {
    setSettings(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Storage is blocked. The settings still work until the page is closed.
    }
  };
  return { settings, save };
}
