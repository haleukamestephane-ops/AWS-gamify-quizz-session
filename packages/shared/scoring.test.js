import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAnswerScore, validateAnswerTiming } from './scoring.js';
import { sanitizeNickname, normalizeNicknameKey } from './sanitize.js';
import { normalizeBilingualField, pickLocalizedText, hasBothLanguages } from './i18n.js';

test('scoring verification example: 6000ms duration, 5000ms remaining -> 916 pts', () => {
  const res = calculateAnswerScore({
    isCorrect: true,
    timeElapsedMs: 1000,
    totalDurationMs: 6000,
    previousStreak: 0,
  });
  assert.equal(res.timeRemainingMs, 5000);
  assert.equal(res.basePoints, 500);
  assert.equal(res.speedBonus, 416);
  assert.equal(res.streakBonus, 0);
  assert.equal(res.pointsAwarded, 916);
  assert.equal(res.newStreak, 1);
});

test('scoring verification example: 6000ms duration, 2000ms remaining -> 666 pts', () => {
  const res = calculateAnswerScore({
    isCorrect: true,
    timeElapsedMs: 4000,
    totalDurationMs: 6000,
    previousStreak: 0,
  });
  assert.equal(res.timeRemainingMs, 2000);
  assert.equal(res.pointsAwarded, 666);
});

test('streak bonus escalates +100, +200, +300 and caps at +300', () => {
  const s2 = calculateAnswerScore({
    isCorrect: true,
    timeElapsedMs: 3000,
    totalDurationMs: 6000,
    previousStreak: 1,
  });
  assert.equal(s2.newStreak, 2);
  assert.equal(s2.streakBonus, 100);
  assert.equal(s2.pointsAwarded, 500 + 250 + 100);

  const s5 = calculateAnswerScore({
    isCorrect: true,
    timeElapsedMs: 3000,
    totalDurationMs: 6000,
    previousStreak: 4,
  });
  assert.equal(s5.newStreak, 5);
  assert.equal(s5.streakBonus, 300);
});

test('incorrect or timed-out answers award 0 points and reset streak', () => {
  const wrong = calculateAnswerScore({
    isCorrect: false,
    timeElapsedMs: 1000,
    totalDurationMs: 6000,
    previousStreak: 3,
  });
  assert.equal(wrong.pointsAwarded, 0);
  assert.equal(wrong.newStreak, 0);

  const timeout = calculateAnswerScore({
    isCorrect: true,
    timeElapsedMs: 6500,
    totalDurationMs: 6000,
    previousStreak: 3,
  });
  assert.equal(timeout.pointsAwarded, 0);
  assert.equal(timeout.newStreak, 0);
});

test('validateAnswerTiming rejects <100ms clicks and expired submissions beyond 1.5s grace', () => {
  assert.equal(
    validateAnswerTiming({
      timeElapsedMs: 50,
      totalDurationMs: 6000,
      questionStartedAt: 1000,
      serverReceiveTime: 1050,
    }).reason,
    'REACTION_TOO_FAST',
  );

  assert.equal(
    validateAnswerTiming({
      timeElapsedMs: 5000,
      totalDurationMs: 6000,
      questionStartedAt: 1000,
      serverReceiveTime: 8600,
    }).reason,
    'QUESTION_EXPIRED',
  );

  assert.equal(
    validateAnswerTiming({
      timeElapsedMs: 5800,
      totalDurationMs: 6000,
      questionStartedAt: 1000,
      serverReceiveTime: 8200,
    }).valid,
    true,
  );
});

test('nickname sanitizer and uniqueness key normalization', () => {
  assert.deepEqual(sanitizeNickname('  Cloud@Ninja!! '), {
    ok: true,
    nickname: 'CloudNinja',
  });
  assert.deepEqual(sanitizeNickname('  Élodie  '), {
    ok: true,
    nickname: 'Élodie',
  });
  assert.equal(sanitizeNickname('badfuckname').code, 'NICKNAME_PROFANE');
  assert.equal(normalizeNicknameKey('  Alice  '), 'alice');
});

test('bilingual field normalization and localization resolution', () => {
  const fromObject = normalizeBilingualField({ en: 'Hello', fr: 'Bonjour' });
  assert.equal(fromObject.text, 'Hello');
  assert.equal(pickLocalizedText(fromObject, 'en'), 'Hello');
  assert.equal(pickLocalizedText(fromObject, 'fr'), 'Bonjour');
  assert.equal(hasBothLanguages(fromObject), true);

  const enOnly = normalizeBilingualField('Question only in English');
  assert.equal(pickLocalizedText(enOnly, 'fr'), 'Question only in English');
  assert.equal(hasBothLanguages(enOnly), false);
});
