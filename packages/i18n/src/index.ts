import en from "./en.json";
import ne from "./ne.json";
import hi from "./hi.json";

export const locales = ["en", "ne", "hi"] as const;
export type Locale = (typeof locales)[number];
export type TranslationKey = keyof typeof en;
export type Dictionary = Record<TranslationKey, string>;

export const dictionaries: Record<Locale, Dictionary> = {
  en: en as Dictionary,
  ne: ne as Dictionary,
  hi: hi as Dictionary,
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

export type Translator = (
  key: TranslationKey | string,
  params?: Record<string, string | number>,
) => string;

/** Create a t() helper with English fallback and {param} interpolation. */
export function createTranslator(locale: Locale): Translator {
  const dict = dictionaries[locale] ?? dictionaries.en;
  return (key, params) => {
    let text =
      (dict as Record<string, string>)[key] ??
      (dictionaries.en as Record<string, string>)[key] ??
      key;
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        text = text.replaceAll(`{${name}}`, String(value));
      }
    }
    return text;
  };
}

export default dictionaries;
