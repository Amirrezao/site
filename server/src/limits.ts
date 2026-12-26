/**
 * What the free plan allows, and how it is shared out.
 * A review keeps a browser open for about 27 seconds, so ten minutes make roughly 22 reviews.
 */
export const LIMITS = {
  /** Reviews one visitor can start in a day. */
  perVisitor: 2,
  /** Reviews all visitors together can start in a day. */
  visitors: 17,
  /** The share of those that people can start from a chat. Everybody in there comes from the same few addresses. */
  chat: 5,
  /** Reviews kept aside for the owner of the site. */
  owner: 5,
  /** Browser time after which no new review starts, in milliseconds. */
  browserMs: 9.2 * 60_000,
  /** How long a finished report answers for the same link. */
  freshMs: 7 * 24 * 3_600_000,
  /** How soon a link can be reviewed again on request, to check a repair. */
  againMs: 10 * 60_000,
  /** How long a report is kept. */
  keepMs: 45 * 24 * 3_600_000,
  /** The free plan opens one new browser every 20 seconds. */
  launchGapMs: 20_500,
  /** The longest the model may work on one answer. */
  answerMs: 40_000,
  /** The longest a single review may take. */
  reviewMs: 150_000,
  /** The longest an old copy from the archive may take. */
  earlierMs: 70_000,
  /** How often one visitor can sit down at a table for two in a day, and how long a table stays open. */
  tables: 40,
  tableMs: 30 * 60_000,
} as const;

/** Neurons per million tokens for Gemma 4 26B on Workers AI. */
export const NEURONS = { input: 9091, output: 27273 } as const;

export const MODEL = '@cf/google/gemma-4-26b-a4b-it';
