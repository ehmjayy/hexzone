import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  applyLocaleToDocument,
  type LocaleCode,
} from "./locale.ts";
import { SPEC_VERSION_TAG } from "./version.ts";

type LocaleBundle = { default: Record<string, unknown> };

const localeLoaders: Record<Exclude<LocaleCode, "en">, () => Promise<LocaleBundle>> = {
  es: () => import("./locales/es.json"),
  fr: () => import("./locales/fr.json"),
  de: () => import("./locales/de.json"),
  "pt-BR": () => import("./locales/pt-BR.json"),
  "zh-Hans": () => import("./locales/zh-Hans.json"),
  ja: () => import("./locales/ja.json"),
  ar: () => import("./locales/ar.json"),
};

async function ensureLocaleBundle(locale: LocaleCode): Promise<void> {
  if (locale === "en" || i18n.hasResourceBundle(locale, "translation")) {
    return;
  }
  const mod = await localeLoaders[locale]();
  i18n.addResourceBundle(locale, "translation", mod.default, true, true);
}

let initPromise: Promise<void> | null = null;

export function initI18n(initialLocale: LocaleCode): Promise<void> {
  if (initPromise) {
    return initPromise;
  }

  applyLocaleToDocument(initialLocale);

  initPromise = (async () => {
    await i18n.use(initReactI18next).init({
      resources: {
        en: { translation: en },
      },
      lng: DEFAULT_LOCALE,
      fallbackLng: DEFAULT_LOCALE,
      supportedLngs: [...SUPPORTED_LOCALES],
      interpolation: {
        escapeValue: false,
        defaultVariables: {
          specVersion: SPEC_VERSION_TAG,
        },
      },
      returnNull: false,
    });

    if (initialLocale !== DEFAULT_LOCALE) {
      await ensureLocaleBundle(initialLocale);
      await i18n.changeLanguage(initialLocale);
    }
  })();

  return initPromise;
}

export async function loadAndSetLanguage(locale: LocaleCode): Promise<void> {
  await ensureLocaleBundle(locale);
  applyLocaleToDocument(locale);
  await i18n.changeLanguage(locale);
}

export { i18n };
