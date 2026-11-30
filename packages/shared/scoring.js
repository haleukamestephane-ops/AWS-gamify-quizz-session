import { TIMING } from './constants.js';

/**
 * Validates and computes score for an answer submission.
 *
 * Formula:
 * - Incorrect or timeout (timeRemainingMs <= 0): 0 points, streak = 0
 * - Correct:
 *     basePoints = 500
 *     speedBonus = Math.floor(500 * (timeRemainingMs / totalDurationMs))
 *     streakBonus = Math.min(newStreak - 1, 3) * 100
 *     totalPoints = basePoints + speedBonus + streakBonus
 */
export function calculateAnswerScore({
  isCorrect,
  timeElapsedMs,
  totalDurationMs,
  previousStreak = 0,
}) {
  if (!totalDurationMs || totalDurationMs <= 0) {
    throw new Error('totalDurationMs must be positive');
  }

  const clampedElapsed = Math.max(0, Number(timeElapsedMs) || 0);
  const timeRemainingMs = Math.max(0, totalDurationMs - clampedElapsed);

  if (!isCorrect || timeRemainingMs <= 0) {
    return {
      isCorrect: Boolean(isCorrect),
      timeRemainingMs,
      basePoints: 0,
      speedBonus: 0,
      streakBonus: 0,
      pointsAwarded: 0,
      newStreak: 0,
    };
  }

  const newStreak = Math.max(0, Number(previousStreak) || 0) + 1;
  const basePoints = 500;
  const speedBonus = Math.floor(500 * (timeRemainingMs / totalDurationMs));
  const streakBonus = Math.min(newStreak - 1, 3) * 100;
  const pointsAwarded = basePoints + speedBonus + streakBonus;

  return {
    isCorrect: true,
    timeRemainingMs,
    basePoints,
    speedBonus,
    streakBonus,
    pointsAwarded,
    newStreak,
  };
}

/**
 * Anti-cheat & network latency validation for SUBMIT_ANSWER.
 */
export function validateAnswerTiming({
  timeElapsedMs,
  totalDurationMs,
  questionStartedAt,
  serverReceiveTime = Date.now(),
}) {
  if (typeof timeElapsedMs !== 'number' || Number.isNaN(timeElapsedMs)) {
    return { valid: false, reason: 'INVALID_TIME_ELAPSED' };
  }

  if (timeElapsedMs < TIMING.MIN_HUMAN_REACTION_MS) {
    return { valid: false, reason: 'REACTION_TOO_FAST' };
  }

  if (
    typeof questionStartedAt === 'number' &&
    serverReceiveTime - questionStartedAt > totalDurationMs + TIMING.NETWORK_GRACE_MS
  ) {
    return { valid: false, reason: 'QUESTION_EXPIRED' };
  }

  return { valid: true };
}
