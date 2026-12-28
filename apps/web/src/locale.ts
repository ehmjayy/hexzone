export const SUPPORTED_LOCALES = [
  "en",
  "es",
  "fr",
  "de",
  "pt-BR",
  "zh-Hans",
  "ja",
  "ar",
] as const;

export type LocaleCode = (typeof SUPPORTED_LOCALES)[number];
export type TextDirection = "ltr" | "rtl";

export const DEFAULT_LOCALE: LocaleCode = "en";
export const LOCALE_STORAGE_KEY = "hexzone-locale";

export interface LocaleMeta {
  code: LocaleCode;
  nativeLabel: string;
  shortLabel: string;
  dir: TextDirection;
  intlLocale: string;
}

export const LOCALE_META: Record<LocaleCode, LocaleMeta> = {
  en: {
    code: "en",
    nativeLabel: "English",
    shortLabel: "EN",
    dir: "ltr",
    intlLocale: "en-US",
  },
  es: {
    code: "es",
    nativeLabel: "Español",
    shortLabel: "ES",
    dir: "ltr",
    intlLocale: "es",
  },
  fr: {
    code: "fr",
    nativeLabel: "Français",
    shortLabel: "FR",
    dir: "ltr",
    intlLocale: "fr",
  },
  de: {
    code: "de",
    nativeLabel: "Deutsch",
    shortLabel: "DE",
    dir: "ltr",
    intlLocale: "de",
  },
  "pt-BR": {
    code: "pt-BR",
    nativeLabel: "Português (Brasil)",
    shortLabel: "PT",
    dir: "ltr",
    intlLocale: "pt-BR",
  },
  "zh-Hans": {
    code: "zh-Hans",
    nativeLabel: "简体中文",
    shortLabel: "ZH",
    dir: "ltr",
    intlLocale: "zh-Hans",
  },
  ja: {
    code: "ja",
    nativeLabel: "日本語",
    shortLabel: "JA",
    dir: "ltr",
    intlLocale: "ja",
  },
  ar: {
    code: "ar",
    nativeLabel: "العربية",
    shortLabel: "AR",
    dir: "rtl",
    intlLocale: "ar",
  },
};

const LOWER_TO_LOCALE: Record<string, LocaleCode> = {};
for (const code of SUPPORTED_LOCALES) {
  LOWER_TO_LOCALE[code.toLowerCase()] = code;
}

/**
 * Parses an unknown value or BCP 47 tag into a supported {@link LocaleCode},
 * or `null` if unsupported.
 */
export function parseLocale(raw: unknown): LocaleCode | null {
  if (typeof raw !== "string") {
    return null;
  }
  const normalized = raw.trim().toLowerCase().replace(/_/g, "-");
  if (!normalized) {
    return null;
  }
  const exact = LOWER_TO_LOCALE[normalized];
  if (exact) {
    return exact;
  }

  const parts = normalized.split("-");
  const base = parts[0];

  if (base === "zh") {
    const isTraditional =
      parts.includes("hant") ||
      parts.includes("tw") ||
      parts.includes("hk") ||
      parts.includes("mo");
    return isTraditional ? null : "zh-Hans";
  }

  if (base === "pt") {
    return "pt-BR";
  }

  return LOWER_TO_LOCALE[base] ?? null;
}

/**
 * Returns text direction (`"ltr"` or `"rtl"`) for a supported locale.
 */
export function getLocaleDir(locale: LocaleCode): TextDirection {
  return LOCALE_META[locale].dir;
}

/**
 * Detects the best supported locale from browser language preferences,
 * falling back to {@link DEFAULT_LOCALE}.
 */
export function getBrowserLocale(): LocaleCode {
  if (typeof navigator === "undefined") {
    return DEFAULT_LOCALE;
  }
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : navigator.language
        ? [navigator.language]
        : [];

  for (const candidate of candidates) {
    const matched = parseLocale(candidate);
    if (matched) {
      return matched;
    }
  }
  return DEFAULT_LOCALE;
}

/**
 * Reads the explicitly persisted locale from `localStorage`, if present and valid.
 */
export function getStoredLocale(): LocaleCode | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return parseLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return null;
  }
}

/**
 * Persists an explicit user locale choice to `localStorage`.
 */
export function saveLocalePreference(locale: LocaleCode): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

/**
 * Resolves the initial locale from `localStorage`, the `<html lang>` attribute,
 * or browser language preferences.
 */
export function getInitialLocale(): LocaleCode {
  const fromStorage = getStoredLocale();
  if (fromStorage) return fromStorage;

  if (typeof document !== "undefined") {
    const fromAttr = parseLocale(document.documentElement.lang);
    if (fromAttr && fromAttr !== DEFAULT_LOCALE) {
      return fromAttr;
    }
  }

  return getBrowserLocale();
}

/**
 * Applies language and text direction attributes to `document.documentElement`.
 */
export function applyLocaleToDocument(locale: LocaleCode): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  root.lang = locale;
  root.dir = getLocaleDir(locale);
}
