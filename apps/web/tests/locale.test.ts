import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  SUPPORTED_LOCALES,
  getBrowserLocale,
  getInitialLocale,
  getLocaleDir,
  getStoredLocale,
  parseLocale,
  saveLocalePreference,
} from "../src/locale.ts";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOCALES_DIR = path.resolve(TESTS_DIR, "../src/locales");

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys;
}

function getNormalizedKeySet(obj: Record<string, unknown>): Set<string> {
  const set = new Set<string>();
  for (const key of flattenKeys(obj)) {
    set.add(key.replace(/_(zero|one|two|few|many|other)$/, "_<plural>"));
  }
  return set;
}

function getStringValues(obj: Record<string, unknown>): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string") {
      out.push([k, v]);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [subK, subV] of getStringValues(v as Record<string, unknown>)) {
        out.push([`${k}.${subK}`, subV]);
      }
    }
  }
  return out;
}

describe("locale helpers", () => {
  it("parses exact and regional BCP 47 tags and rejects unsupported values", () => {
    assert.equal(parseLocale("en"), "en");
    assert.equal(parseLocale("en-US"), "en");
    assert.equal(parseLocale("es_MX"), "es");
    assert.equal(parseLocale("fr-CA"), "fr");
    assert.equal(parseLocale("de-AT"), "de");
    assert.equal(parseLocale("pt"), "pt-BR");
    assert.equal(parseLocale("pt_BR"), "pt-BR");
    assert.equal(parseLocale("pt-PT"), "pt-BR");
    assert.equal(parseLocale("zh"), "zh-Hans");
    assert.equal(parseLocale("zh-CN"), "zh-Hans");
    assert.equal(parseLocale("zh-SG"), "zh-Hans");
    assert.equal(parseLocale("zh-Hans-CN"), "zh-Hans");
    assert.equal(parseLocale("zh-Hant"), null);
    assert.equal(parseLocale("zh-TW"), null);
    assert.equal(parseLocale("zh-HK"), null);
    assert.equal(parseLocale("ja-JP"), "ja");
    assert.equal(parseLocale("AR-eg"), "ar");
    assert.equal(parseLocale("ko"), null);
    assert.equal(parseLocale(""), null);
    assert.equal(parseLocale(null), null);
    assert.equal(parseLocale(undefined), null);
  });

  it("reports directionality accurately", () => {
    assert.equal(getLocaleDir("en"), "ltr");
    assert.equal(getLocaleDir("es"), "ltr");
    assert.equal(getLocaleDir("fr"), "ltr");
    assert.equal(getLocaleDir("de"), "ltr");
    assert.equal(getLocaleDir("pt-BR"), "ltr");
    assert.equal(getLocaleDir("zh-Hans"), "ltr");
    assert.equal(getLocaleDir("ja"), "ltr");
    assert.equal(getLocaleDir("ar"), "rtl");
  });

  it("falls back cleanly when window or navigator is unavailable", () => {
    assert.equal(DEFAULT_LOCALE, "en");
    assert.equal(LOCALE_STORAGE_KEY, "hexzone-locale");
    assert.equal(getBrowserLocale(), "en");
    assert.equal(getStoredLocale(), null);
    assert.equal(getInitialLocale(), "en");
  });

  it("prefers stored locale over browser languages", () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevNavigator = (globalThis as { navigator?: unknown }).navigator;

    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => {
          store.set(key, val);
        },
      },
    };
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { languages: ["ko-KR", "es-ES", "en-US"], language: "ko-KR" },
    });

    try {
      assert.equal(getBrowserLocale(), "es");
      assert.equal(getInitialLocale(), "es");

      saveLocalePreference("ar");
      assert.equal(getStoredLocale(), "ar");
      assert.equal(getInitialLocale(), "ar");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
      if (prevNavigator === undefined) {
        delete (globalThis as { navigator?: unknown }).navigator;
      } else {
        Object.defineProperty(globalThis, "navigator", {
          configurable: true,
          value: prevNavigator,
        });
      }
    }
  });
});

describe("locale bundles", () => {
  it("keeps key parity with en.json and avoids em dashes and semicolons", () => {
    const enJson = JSON.parse(
      fs.readFileSync(path.join(LOCALES_DIR, "en.json"), "utf-8"),
    ) as Record<string, unknown>;
    const enKeys = getNormalizedKeySet(enJson);

    for (const locale of SUPPORTED_LOCALES) {
      const json = JSON.parse(
        fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), "utf-8"),
      ) as Record<string, unknown>;
      const keys = getNormalizedKeySet(json);

      for (const expectedKey of enKeys) {
        assert.ok(keys.has(expectedKey), `${locale}.json is missing key "${expectedKey}"`);
      }
      for (const actualKey of keys) {
        assert.ok(enKeys.has(actualKey), `${locale}.json has extra key "${actualKey}"`);
      }

      for (const [k, value] of getStringValues(json)) {
        assert.ok(!value.includes("—"), `${locale}.json key "${k}" contains an em dash`);
        assert.ok(!value.includes(";"), `${locale}.json key "${k}" contains a semicolon`);
      }
    }
  });

  it("keeps translated Markdown docs free of em dashes and semicolons in prose", () => {
    const i18nDocsDir = path.resolve(TESTS_DIR, "../../../docs/i18n");
    const expectedByLocale: Record<Exclude<(typeof SUPPORTED_LOCALES)[number], "en">, string[]> = {
      es: ["concepts.md", "comparisons.md", "ts.md", "python.md", "test-vectors.md"],
      ar: ["concepts.md", "comparisons.md", "ts.md", "python.md", "test-vectors.md"],
      fr: ["concepts.md", "comparisons.md"],
      de: ["concepts.md", "comparisons.md"],
      "pt-BR": ["concepts.md", "comparisons.md"],
      "zh-Hans": ["concepts.md", "comparisons.md"],
      ja: ["concepts.md", "comparisons.md"],
    };

    for (const [locale, expectedDocs] of Object.entries(expectedByLocale)) {
      for (const fileName of expectedDocs) {
        const filePath = path.join(i18nDocsDir, locale, fileName);
        assert.ok(fs.existsSync(filePath), `Missing translated doc: ${locale}/${fileName}`);
        const content = fs.readFileSync(filePath, "utf-8");
        assert.ok(content.trim().length > 100, `Translated doc seems empty: ${locale}/${fileName}`);

        const lines = content.split(/\r?\n/);
        let inCodeFence = false;
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          if (/^```/.test(line.trim())) {
            inCodeFence = !inCodeFence;
            continue;
          }
          if (inCodeFence) continue;
          const prose = line.replace(/`[^`]*`/g, "");
          assert.ok(!prose.includes("—"), `${locale}/${fileName}:${i + 1} contains an em dash`);
          assert.ok(!prose.includes(";"), `${locale}/${fileName}:${i + 1} contains a semicolon`);
        }
      }
    }
  });
});
