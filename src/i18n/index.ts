import { useLocales } from 'expo-localization';

import { en } from './en';

export type TranslationKey = keyof typeof en;

type Dictionary = Record<TranslationKey, string>;
export type LanguageCode = 'en';
export type TranslationParams = Record<string, string | number>;

const dictionaries: Record<LanguageCode, Dictionary> = {
  en,
};

const DEFAULT_LANGUAGE: LanguageCode = 'en';

export function resolveLanguage(languageCode: string | null | undefined): LanguageCode {
  if (languageCode && languageCode in dictionaries) {
    return languageCode as LanguageCode;
  }
  return DEFAULT_LANGUAGE;
}

export function translate(
  language: LanguageCode,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const template = dictionaries[language][key] ?? dictionaries[DEFAULT_LANGUAGE][key];
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export function useTranslation() {
  const [primaryLocale] = useLocales();
  const language = resolveLanguage(primaryLocale?.languageCode);

  const t = (key: TranslationKey, params?: TranslationParams) => translate(language, key, params);

  return { t, language };
}
