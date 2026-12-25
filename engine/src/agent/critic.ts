import type { Area, AssistantFact, Weight } from '../types';
import type { OutlineItem } from '../probe/contract';

/** What the model gets to see. */
export interface Look {
  host: string;
  title: string;
  description: string;
  language: string;
  items: OutlineItem[];
  /** What the measurements already found, so the model does not repeat it. */
  found: string[];
  /** What can be found out about the business: phone number, opening hours, address. */
  facts: AssistantFact[];
  loadSeconds: number;
  /** JPEG screenshots as base64. */
  phone: string;
  /** The phone picture again, with the ids of the list written on it. */
  marked: string;
  laptop: string;
}

export interface Note {
  title: string;
  why: string;
  /** Words copied from the page that show the problem. Empty when something is missing. */
  quote: string;
  /** What to do, in one sentence. */
  advice: string;
  area: Extract<Area, 'clarity' | 'reading' | 'touch'>;
  weight: Weight;
  /** Outline ids, such as "r12". */
  elements: string[];
  /** CSS that uses [data-r="r12"] selectors only. Empty when CSS cannot help. */
  css: string;
}

export interface Notes {
  summary: string;
  good: string[];
  problems: Note[];
  /** Better words for headlines and buttons, made only from facts that are on the page. */
  words: { id: string; text: string }[];
  /** One or two sentences for search results. */
  description: string;
  pictures: { id: string; text: string }[];
}

/** The one with an eye for design: a model on the server, a script in the tests. */
export interface Critic {
  name: string;
  look(page: Look): Promise<Notes>;
  /** A second try at a repair that did not hold, with the reason it failed. */
  repair(note: Note, css: string, reason: string, page: Look): Promise<string | null>;
  /** Compares two versions without being told which one is new. One answer for each note. */
  judge?(first: string, second: string, notes: Note[]): Promise<Verdict[]>;
}

export type Verdict = 'first' | 'second' | 'same';
