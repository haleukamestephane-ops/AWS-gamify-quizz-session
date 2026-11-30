export const SESSION_STATES = Object.freeze({
  DRAFT: 'DRAFT',
  LOBBY_OPEN: 'LOBBY_OPEN',
  LOBBY_FROZEN: 'LOBBY_FROZEN',
  QUESTION_PREVIEW: 'QUESTION_PREVIEW',
  QUESTION_ACTIVE: 'QUESTION_ACTIVE',
  QUESTION_REVEAL: 'QUESTION_REVEAL',
  PODIUM_FINAL: 'PODIUM_FINAL',
});

export const TRANSITION_ACTIONS = Object.freeze({
  OPEN_LOBBY: 'OPEN_LOBBY',
  FREEZE_LOBBY: 'FREEZE_LOBBY',
  START_QUESTION: 'START_QUESTION',
  REVEAL_ANSWER: 'REVEAL_ANSWER',
  NEXT_QUESTION: 'NEXT_QUESTION',
  FINISH_GAME: 'FINISH_GAME',
});

export const SYMBOLS = Object.freeze([
  {
    id: 'TRIANGLE',
    glyph: '▲',
    label: 'Triangle',
    color: '#E11D48',
    hoverColor: '#BE123C',
  },
  {
    id: 'DIAMOND',
    glyph: '◆',
    label: 'Diamond',
    color: '#2563EB',
    hoverColor: '#1D4ED8',
  },
  {
    id: 'CIRCLE',
    glyph: '●',
    label: 'Circle',
    color: '#D97706',
    hoverColor: '#B45309',
  },
  {
    id: 'SQUARE',
    glyph: '■',
    label: 'Square',
    color: '#059669',
    hoverColor: '#047857',
  },
]);

export const SYMBOL_IDS = SYMBOLS.map((s) => s.id);
export const SYMBOL_MAP = Object.fromEntries(SYMBOLS.map((s) => [s.id, s]));

export const TIMING = Object.freeze({
  PREVIEW_DURATION_MS: 3000,
  DEFAULT_QUESTION_DURATION_MS: 8000,
  MIN_QUESTION_DURATION_MS: 4000,
  MAX_QUESTION_DURATION_MS: 30000,
  MIN_HUMAN_REACTION_MS: 100,
  NETWORK_GRACE_MS: 1500,
  LOBBY_POLL_INTERVAL_MS: 5000,
});

export const SAMPLE_AWS_QUESTIONS = [
  {
    text: 'Which planet in our solar system has the most confirmed moons?',
    durationMs: 8000,
    correctSymbol: 'TRIANGLE',
    options: [
      { symbol: 'TRIANGLE', text: 'Saturn' },
      { symbol: 'DIAMOND', text: 'Jupiter' },
      { symbol: 'CIRCLE', text: 'Uranus' },
      { symbol: 'SQUARE', text: 'Neptune' },
    ],
  },
  {
    text: 'What does HTTP status code 404 mean when you visit a web page?',
    durationMs: 8000,
    correctSymbol: 'DIAMOND',
    options: [
      { symbol: 'TRIANGLE', text: 'Server Overloaded' },
      { symbol: 'DIAMOND', text: 'Page Not Found' },
      { symbol: 'CIRCLE', text: 'Access Forbidden' },
      { symbol: 'SQUARE', text: 'Request Timed Out' },
    ],
  },
  {
    text: 'Which city hosted the first modern Olympic Games in 1896?',
    durationMs: 8000,
    correctSymbol: 'CIRCLE',
    options: [
      { symbol: 'TRIANGLE', text: 'Paris' },
      { symbol: 'DIAMOND', text: 'Rome' },
      { symbol: 'CIRCLE', text: 'Athens' },
      { symbol: 'SQUARE', text: 'London' },
    ],
  },
];

export const SAMPLE_QUESTIONS = SAMPLE_AWS_QUESTIONS;
