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
    text: 'Which AWS service provides serverless compute without provisioning servers?',
    durationMs: 8000,
    correctSymbol: 'TRIANGLE',
    options: [
      { symbol: 'TRIANGLE', text: 'AWS Lambda' },
      { symbol: 'DIAMOND', text: 'Amazon EC2' },
      { symbol: 'CIRCLE', text: 'Amazon RDS' },
      { symbol: 'SQUARE', text: 'Amazon EBS' },
    ],
  },
  {
    text: 'In Amazon DynamoDB, which billing mode automatically scales capacity with zero upfront planning?',
    durationMs: 8000,
    correctSymbol: 'DIAMOND',
    options: [
      { symbol: 'TRIANGLE', text: 'Reserved Capacity' },
      { symbol: 'DIAMOND', text: 'On-Demand (Pay-Per-Request)' },
      { symbol: 'CIRCLE', text: 'Dedicated Host' },
      { symbol: 'SQUARE', text: 'Spot Instance' },
    ],
  },
  {
    text: 'Which AWS service distributes static web assets globally with low-latency edge caching?',
    durationMs: 8000,
    correctSymbol: 'CIRCLE',
    options: [
      { symbol: 'TRIANGLE', text: 'AWS Direct Connect' },
      { symbol: 'DIAMOND', text: 'Amazon VPC' },
      { symbol: 'CIRCLE', text: 'Amazon CloudFront' },
      { symbol: 'SQUARE', text: 'AWS Glue' },
    ],
  },
  {
    text: 'What HTTP status code does API Gateway WebSocket return when a client connection is stale or closed?',
    durationMs: 9000,
    correctSymbol: 'SQUARE',
    options: [
      { symbol: 'TRIANGLE', text: '401 Unauthorized' },
      { symbol: 'DIAMOND', text: '404 Not Found' },
      { symbol: 'CIRCLE', text: '429 Too Many Requests' },
      { symbol: 'SQUARE', text: '410 Gone' },
    ],
  },
  {
    text: 'Under the AWS Shared Responsibility Model, who is responsible for securing customer data inside Amazon S3?',
    durationMs: 8000,
    correctSymbol: 'TRIANGLE',
    options: [
      { symbol: 'TRIANGLE', text: 'The Customer' },
      { symbol: 'DIAMOND', text: 'AWS Support Only' },
      { symbol: 'CIRCLE', text: 'Internet Service Provider' },
      { symbol: 'SQUARE', text: 'Hardware Vendor' },
    ],
  },
];
