import { DEFAULT_EXPORT_SETTINGS, type ExportSettings } from "./types";

const KEY_PREFIX = "predixor.exportSettings.";
const key = (productId: string) => `${KEY_PREFIX}${productId}`;

export function loadSettings(productId: string): ExportSettings {
  try {
    const raw = localStorage.getItem(key(productId));
    if (!raw) return DEFAULT_EXPORT_SETTINGS;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_EXPORT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_EXPORT_SETTINGS;
  }
}

export function saveSettings(productId: string, settings: ExportSettings): void {
  localStorage.setItem(key(productId), JSON.stringify(settings));
}

export function clearSettings(productId: string): void {
  localStorage.removeItem(key(productId));
}
