const PROFANITY_BLOCKLIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'cunt',
  'dick',
  'pussy',
  'slut',
  'whore',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'hitler',
  'nazi',
];

/**
 * Sanitizes a player nickname:
 * - Keeps alphanumeric characters, spaces, underscores, and hyphens (trimmed/collapsed)
 * - Caps base length to 18 characters (leaves room for #N suffix if needed)
 * - Rejects empty or profane nicknames
 */
export function sanitizeNickname(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'NICKNAME_INVALID', error: 'Nickname must be text' };
  }

  const cleaned = raw
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18)
    .trim();

  if (cleaned.length < 2) {
    return {
      ok: false,
      code: 'NICKNAME_TOO_SHORT',
      error: 'Nickname must be at least 2 valid characters',
    };
  }

  const collapsedLower = cleaned.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const term of PROFANITY_BLOCKLIST) {
    if (collapsedLower.includes(term)) {
      return {
        ok: false,
        code: 'NICKNAME_PROFANE',
        error: 'Please choose an event-appropriate nickname',
      };
    }
  }

  return { ok: true, nickname: cleaned };
}

/**
 * Normalizes a nickname for case-insensitive uniqueness comparisons.
 */
export function normalizeNicknameKey(nickname) {
  return String(nickname || '').trim().toLowerCase();
}
