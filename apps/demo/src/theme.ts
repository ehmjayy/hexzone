export type ThemeMode = "dark" | "light";

export const THEME_STORAGE_KEY = "hexzone-theme";

export const THEME_BG: Record<ThemeMode, string> = {
  dark: "#0b1218",
  light: "#f2f6f8",
};

/**
 * Parses an unknown value into a valid {@link ThemeMode}, or `null` if invalid.
 */
export function parseTheme(raw: unknown): ThemeMode | null {
  if (raw === "dark" || raw === "light") {
    return raw;
  }
  return null;
}

/**
 * Reads the user's preferred color scheme from `prefers-color-scheme`,
 * falling back to `"dark"` when unavailable.
 */
export function getSystemTheme(): ThemeMode {
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: light)").matches
  ) {
    return "light";
  }
  return "dark";
}

/**
 * Reads the explicitly persisted theme from `localStorage`, if present and valid.
 */
export function getStoredTheme(): ThemeMode | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return parseTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

/**
 * Persists an explicit user theme choice to `localStorage`.
 */
export function saveThemePreference(theme: ThemeMode): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

/**
 * Resolves the initial theme from `localStorage`, the document root attribute,
 * or the system `prefers-color-scheme` preference.
 */
export function getInitialTheme(): ThemeMode {
  const fromStorage = getStoredTheme();
  if (fromStorage) return fromStorage;

  if (typeof document !== "undefined") {
    const fromAttr = parseTheme(document.documentElement.dataset.theme);
    if (fromAttr) return fromAttr;
  }

  return getSystemTheme();
}

/**
 * Applies the selected theme to `document.documentElement` and `<meta>` tags.
 */
export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === "undefined") {
    return;
  }

  const bg = THEME_BG[theme];
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  root.style.background = bg;

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", bg);
  }

  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute("content", theme);
  }
}
