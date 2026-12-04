import { SUPPORTED_LANGS } from '@aws-gamify/shared';

const MAX_CACHE_ENTRIES = 2000;
const translationCache = new Map();

function cacheKey(sourceLang, targetLang, text) {
  return `${sourceLang}:${targetLang}:${text}`;
}

function rememberCache(key, value) {
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    if (oldestKey) translationCache.delete(oldestKey);
  }
  translationCache.set(key, value);
}

async function translateViaDeepL(text, sourceLang, targetLang, fetchImpl) {
  const apiKey = process.env.DEEPL_API_KEY?.trim();
  if (!apiKey) return null;

  const host = apiKey.endsWith(':fx')
    ? 'https://api-free.deepl.com'
    : 'https://api.deepl.com';

  const res = await fetchImpl(`${host}/v2/translate`, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: [text],
      source_lang: sourceLang.toUpperCase(),
      target_lang: targetLang.toUpperCase(),
    }),
    signal: AbortSignal.timeout(4500),
  });

  if (!res.ok) return null;
  const data = await res.json();
  const out = data?.translations?.[0]?.text;
  return typeof out === 'string' && out.trim() ? out.trim() : null;
}

async function translateViaGoogleGtx(text, sourceLang, targetLang, fetchImpl) {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx` +
    `&sl=${encodeURIComponent(sourceLang)}` +
    `&tl=${encodeURIComponent(targetLang)}` +
    `&dt=t&q=${encodeURIComponent(text)}`;

  const res = await fetchImpl(url, {
    method: 'GET',
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data?.[0])) return null;
  const joined = data[0].map((part) => part?.[0] || '').join('').trim();
  return joined || null;
}

async function translateViaMyMemory(text, sourceLang, targetLang, fetchImpl) {
  const url =
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}` +
    `&langpair=${encodeURIComponent(`${sourceLang}|${targetLang}`)}`;

  const res = await fetchImpl(url, {
    method: 'GET',
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const out = data?.responseData?.translatedText;
  if (data?.responseStatus !== 200 || typeof out !== 'string') return null;
  return out.trim() || null;
}

export async function translateText({
  text,
  sourceLang,
  targetLang,
  fetchImpl = fetch,
}) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  if (sourceLang === targetLang) return clean;

  const key = cacheKey(sourceLang, targetLang, clean);
  if (translationCache.has(key)) {
    return translationCache.get(key);
  }

  const providers = [
    () => translateViaDeepL(clean, sourceLang, targetLang, fetchImpl),
    () => translateViaGoogleGtx(clean, sourceLang, targetLang, fetchImpl),
    () => translateViaMyMemory(clean, sourceLang, targetLang, fetchImpl),
  ];

  for (const runProvider of providers) {
    try {
      const translated = await runProvider();
      if (translated) {
        rememberCache(key, translated);
        return translated;
      }
    } catch {
      // try next provider
    }
  }

  throw new Error('TRANSLATION_UNAVAILABLE');
}

export async function translateBatch({
  texts,
  sourceLang,
  targetLang,
  fetchImpl = fetch,
}) {
  if (!SUPPORTED_LANGS.includes(sourceLang) || !SUPPORTED_LANGS.includes(targetLang)) {
    throw new Error('UNSUPPORTED_LANGUAGE');
  }
  if (!Array.isArray(texts)) {
    throw new Error('INVALID_TEXTS_ARRAY');
  }
  if (texts.length > 60) {
    throw new Error('TOO_MANY_ITEMS');
  }

  const results = await Promise.all(
    texts.map((item) =>
      translateText({
        text: item,
        sourceLang,
        targetLang,
        fetchImpl,
      }),
    ),
  );

  return results;
}
