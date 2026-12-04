export const SUPPORTED_LANGS = Object.freeze(['en', 'fr']);

/**
 * Normalizes a text field that may be either a plain string or `{ en, fr }`,
 * paired with an optional `translations` object.
 */
export function normalizeBilingualField(rawText, rawTranslations = null) {
  const enFromObj = typeof rawText === 'object' && rawText !== null ? rawText.en : undefined;
  const frFromObj = typeof rawText === 'object' && rawText !== null ? rawText.fr : undefined;

  const en = String(rawTranslations?.en ?? enFromObj ?? (typeof rawText === 'string' ? rawText : '')).trim();
  const fr = String(rawTranslations?.fr ?? frFromObj ?? '').trim();

  const canonical = en || fr;
  return {
    text: canonical,
    translations: {
      en: en || canonical,
      fr: fr || '',
    },
  };
}

/**
 * Resolves localized text for 'en' or 'fr', falling back safely if one language is empty.
 */
export function pickLocalizedText(item, lang = 'en') {
  if (!item) return '';
  const target = lang === 'fr' ? 'fr' : 'en';
  const fallback = target === 'fr' ? 'en' : 'fr';
  const trans = item.translations;
  if (trans) {
    if (typeof trans[target] === 'string' && trans[target].trim()) {
      return trans[target].trim();
    }
    if (typeof trans[fallback] === 'string' && trans[fallback].trim()) {
      return trans[fallback].trim();
    }
  }
  if (typeof item.text === 'object' && item.text !== null) {
    return String(item.text[target] || item.text[fallback] || '').trim();
  }
  return String(item.text || '').trim();
}

/**
 * Returns true if the item has explicit non-empty translations in both EN and FR.
 */
export function hasBothLanguages(item) {
  if (!item?.translations) return false;
  return Boolean(item.translations.en?.trim() && item.translations.fr?.trim());
}
