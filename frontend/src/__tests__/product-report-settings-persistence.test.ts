import { describe, it, expect, beforeEach } from "vitest";
import { loadSettings, saveSettings, clearSettings } from "../lib/product-report/settings-persistence";
import { DEFAULT_EXPORT_SETTINGS } from "../lib/product-report/types";

describe("settings-persistence", () => {
  beforeEach(() => localStorage.clear());

  it("returns defaults when nothing saved", () => {
    expect(loadSettings("p1")).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("round-trips saved settings", () => {
    const custom = { ...DEFAULT_EXPORT_SETTINGS, threats: false };
    saveSettings("p1", custom);
    expect(loadSettings("p1")).toEqual(custom);
  });

  it("isolates settings between products", () => {
    saveSettings("p1", { ...DEFAULT_EXPORT_SETTINGS, threats: false });
    saveSettings("p2", { ...DEFAULT_EXPORT_SETTINGS, controls: false });
    expect(loadSettings("p1").threats).toBe(false);
    expect(loadSettings("p1").controls).toBe(true);
    expect(loadSettings("p2").controls).toBe(false);
  });

  it("clearSettings removes the entry and loadSettings returns defaults again", () => {
    saveSettings("p1", { ...DEFAULT_EXPORT_SETTINGS, threats: false });
    clearSettings("p1");
    expect(loadSettings("p1")).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("returns defaults when stored value is corrupt JSON", () => {
    localStorage.setItem("predixor.exportSettings.p1", "{not json");
    expect(loadSettings("p1")).toEqual(DEFAULT_EXPORT_SETTINGS);
  });
});
