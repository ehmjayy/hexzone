import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  THEME_BG,
  THEME_STORAGE_KEY,
  getInitialTheme,
  getStoredTheme,
  getSystemTheme,
  parseTheme,
  saveThemePreference,
} from "../src/theme.ts";

describe("theme helpers", () => {
  it("parses valid theme modes and rejects invalid values", () => {
    assert.equal(parseTheme("dark"), "dark");
    assert.equal(parseTheme("light"), "light");
    assert.equal(parseTheme("system"), null);
    assert.equal(parseTheme(""), null);
    assert.equal(parseTheme(null), null);
    assert.equal(parseTheme(undefined), null);
  });

  it("defaults to dark theme when no DOM or window is present", () => {
    assert.equal(getSystemTheme(), "dark");
    assert.equal(getStoredTheme(), null);
    assert.equal(getInitialTheme(), "dark");
    assert.equal(THEME_STORAGE_KEY, "hexzone-theme");
    assert.equal(THEME_BG.dark, "#0b1218");
    assert.equal(THEME_BG.light, "#f2f6f8");
  });

  it("follows system prefers-color-scheme unless a preference is stored", () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    let prefersLight = true;

    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => {
          store.set(key, val);
        },
      },
      matchMedia: (query: string) => ({
        matches: query === "(prefers-color-scheme: light)" ? prefersLight : false,
      }),
    };

    try {
      assert.equal(getSystemTheme(), "light");
      assert.equal(getInitialTheme(), "light");

      prefersLight = false;
      assert.equal(getSystemTheme(), "dark");
      assert.equal(getInitialTheme(), "dark");

      saveThemePreference("light");
      assert.equal(getStoredTheme(), "light");
      assert.equal(getInitialTheme(), "light");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });
});
