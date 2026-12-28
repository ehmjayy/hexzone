import type { LocaleCode } from "./locale.ts";
import type { DocId, ResourceSectionId } from "./routes.ts";

export type LocalizableDocKey = DocId | Exclude<ResourceSectionId, "overview">;

const localizedDocLoaders = import.meta.glob<string>("../../../docs/i18n/*/*.md", {
  query: "?raw",
  import: "default",
});

const loadedCache = new Map<string, string>();

function loaderPath(locale: LocaleCode, docKey: LocalizableDocKey): string {
  return `../../../docs/i18n/${locale}/${docKey}.md`;
}

/**
 * Returns `true` when a localized Markdown file exists for the given locale and document key.
 */
export function hasLocalizedDoc(locale: LocaleCode, docKey: LocalizableDocKey): boolean {
  if (locale === "en") return false;
  return loaderPath(locale, docKey) in localizedDocLoaders;
}

/**
 * Synchronously returns a cached localized Markdown document if it has already been loaded.
 */
export function getCachedLocalizedDoc(
  locale: LocaleCode,
  docKey: LocalizableDocKey,
): string | null {
  if (locale === "en") return null;
  return loadedCache.get(loaderPath(locale, docKey)) ?? null;
}

/**
 * Lazily loads a localized Markdown document, returning `null` if unavailable.
 */
export async function loadLocalizedDoc(
  locale: LocaleCode,
  docKey: LocalizableDocKey,
): Promise<string | null> {
  if (locale === "en") return null;
  const key = loaderPath(locale, docKey);
  const cached = loadedCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const loader = localizedDocLoaders[key];
  if (!loader) {
    return null;
  }
  const content = await loader();
  loadedCache.set(key, content);
  return content;
}
