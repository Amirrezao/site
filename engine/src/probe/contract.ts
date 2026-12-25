import type {
  AssistantView, Box, ColourPair, Errand, ErrandName, NightView, OutfitName, Piece, Pull, SleeveCheck, StretchResult, Tear, TearKind, View,
} from '../types';

export type { ColourPair, Errand, ErrandName, Piece, Pull, SleeveCheck, StretchResult, Tear, TearKind };

/**
 * What the engine can ask the probe, and what it gets back. Everything here is plain JSON,
 * because it travels between the page under review and the engine.
 */
export interface RawNode {
  /** An exact address inside the page. */
  path: string;
  box: Box;
  text: string;
  value?: number;
  data?: Record<string, string | number>;
}

export interface RawIssue {
  rule: string;
  nodes: RawNode[];
}

export interface PictureWords extends RawNode {
  /** The contrast these words have to reach. */
  need: number;
}

export interface PhotoReading {
  value: number;
  /** How much shade the photo needs before these words can be read, from 0 to 0.8. */
  veil: number;
  /** A stronger shade of their own colour that can be read here. Empty when there is none, as for white words on a bright photo. */
  stronger: string;
}

export interface ImageFact {
  path: string;
  src: string;
  natural: [number, number];
  shown: [number, number];
  /** Has a width and a height, so the page knows how much room to keep. */
  sized: boolean;
  y: number;
  background: boolean;
}

export interface Reading {
  box: Box | null;
  value: number | null;
  /** The contrast this element has to reach. Large letters get away with less. */
  need: number;
}

/** One small change to the page, tied to the rule it answers. */
export type Change =
  | { kind: 'css'; rule: string; selector: string; decls: Record<string, string>; paths: string[] }
  | { kind: 'attr'; rule: string; path: string; selector: string; name: string; value: string; loose?: 'width' | 'height' }
  | { kind: 'text'; rule: string; path: string; selector: string; value: string }
  | { kind: 'label'; rule: string; path: string; selector: string; value: string }
  | { kind: 'phone'; rule: string; path: string; selector: string; text: string; tel: string }
  | { kind: 'head'; rule: string; html: string }
  | { kind: 'bar'; rule: string; items: BarItem[]; look: { ground: string; ink: string; round: string } };

/** One link on the bar at the bottom of the screen. */
export interface BarItem {
  /** The problem this link answers. */
  rule: string;
  text: string;
  href: string;
  /** The place on this page the link jumps to. */
  path?: string;
}

export interface OutlineItem {
  id: string;
  tag: string;
  text: string;
  box: Box;
  /** Font size and weight, colours and contrast, or the natural size of a picture. */
  look: string;
  path: string;
  selector: string;
}

export interface Outline {
  title: string;
  description: string;
  language: string;
  items: OutlineItem[];
}

export interface Vitals {
  /** Milliseconds until the largest thing on the first screen was painted. */
  main: number;
  mainPath: string;
  mainBox: Box | null;
  mainUrl: string;
  shift: number;
  /** Scripts and styles the browser had to wait for before painting anything. */
  blocking: { url: string; kind: string }[];
}

export interface Shrunk {
  type: string;
  width: number;
  height: number;
  natural: [number, number];
  bytes: number;
  /** The new file, as base64 without the data: prefix. */
  data: string;
}

/** Counts of things a repair must never make worse. */
export interface Health {
  sideways: number;
  clipped: number;
  collisions: number;
  text: number;
  rows: number;
}

/** What the page offers to an assistant that acts for a visitor, and what it could offer. */
export interface Sleeve {
  checks: SleeveCheck[];
  /** The page has no form, so there is nothing to describe. */
  formless: boolean;
  /** A first version of the file that tells assistants what this website is about. */
  guide: string;
}

/** What a page says about itself when somebody sends its link. */
export interface LabelNow {
  title: string;
  text: string;
  site: string;
  picture: string;
  /** The picture has a full address. Without it, an app can't find it. */
  whole: boolean;
  /** Width and height of the picture, or null when it never arrived. */
  size: [number, number] | null;
  /** Zero when the size of the file can't be read from the page. */
  bytes: number;
  address: string;
}

export interface LabelWords {
  title: string;
  text: string;
  site: string;
  /** The line on the picture. */
  line: string;
}

/** night: for people who set their phone to dark. mend: only what can't be read as the page is now. The rest are outfits. */
export type DyeName = 'night' | 'mend' | OutfitName;

export interface Dyed {
  css: string;
  /** The weakest contrast of any words that don't stand on a photo. */
  lowest: number;
  /** How many pieces of text are still below what they need. */
  weak: number;
  /** What got worse on the page, in words. Empty when everything held. */
  trouble: string;
  /** What the new letters broke, so that the page kept its own. Empty when they fitted. */
  letters: string;
  /** The colour of plain words, when the page has turned from light to dark or back. Empty when it hasn't. */
  ink: string;
}

export interface NightWord {
  path: string;
  box: Box;
  text: string;
  value: number;
}

export interface NightReading {
  /** What the page tells browsers about light and dark. */
  says: NightView['says'];
  /** Every colour in use, as one long text. When it is the same at night, nothing has changed. */
  look: string;
  lowest: number;
  weak: number;
  words: number;
  /** The part of these words that stands on something dark, from 0 to 1. */
  dusk: number;
  worst: NightWord[];
  /** What is written on html and body, such as html.dark. */
  marks: string[];
}

/** Threads under words. found: what was measured there is off. mended: it is fine now. shown: somebody asked for these words. */
export interface WordMark {
  kind: 'found' | 'mended' | 'shown';
  paths: string[];
}

/** A place where the page catches while it is being scrolled. */
export interface Catch {
  /** How far down the page, from 0 to 1. */
  at: number;
  /** How long the picture stood still. */
  ms: number;
  /** The script behind it. Empty when the browser doesn't tell. */
  script: string;
  /** Milliseconds in which the script made the browser lay out the page again. */
  layout: number;
  start?: number;
}

export interface PulledThrough {
  frames: number;
  /** The pixels between the top and the bottom. */
  far: number;
  caught: Catch[];
}

/** A few numbers that can be held against the same page in another year. */
export interface Glance {
  pictures: number;
  words: number;
  smallest: number;
  contrast: number;
}

type Later<T> = T | Promise<T>;

export interface Probe {
  askServer(): Later<void>;
  assistantView(): Later<AssistantView>;
  apply(changes: Change[], labels?: Record<string, string>): Later<string>;
  asLaptop(): Later<void>;
  boxes(paths: string[]): Later<(Box | null)[]>;
  colourPairs(): Later<ColourPair[]>;
  contrastOnPicture(
    items: { box: Box; fg: string; need: number }[],
    shot: string,
    origin: { x: number; y: number },
    scale: number,
  ): Later<PhotoReading[]>;
  /** `sheer` names words on pictures that need the ink of the page. */
  dip(sheer?: string[]): Later<Dyed>;
  dropLabel(): Later<void>;
  errands(): Later<Errand[]>;
  glance(): Later<Glance>;
  health(): Later<Health>;
  hideMarks(): Later<void>;
  hideWords(paths: string[]): Later<void>;
  images(): Later<ImageFact[]>;
  labelNow(): Later<LabelNow>;
  labelWords(text?: string): Later<LabelWords>;
  markWords(marks: WordMark[]): Later<number>;
  /** `atOnce` shows the night in broad daylight, for a look at it. `mark` is how the page itself writes down that it is dark. */
  mix(name: DyeName, letters?: string, atOnce?: boolean, mark?: string): Later<void>;
  nightReading(): Later<NightReading>;
  lightOf(shot: string): Later<number>;
  outline(max: number): Later<Outline>;
  pieces(): Later<Piece[]>;
  planFixes(issues: RawIssue[]): Later<Change[]>;
  planSleeve(): Later<Change[]>;
  pullPage(pull: Pull): Later<Tear[]>;
  pullThrough(ms: number): Later<PulledThrough>;
  readAgain(rule: string, paths: string[]): Later<Reading[]>;
  rinse(): Later<void>;
  runChecks(view: View): Later<RawIssue[]>;
  inkFor(path: string, color: string): Later<Change | null>;
  scrimFor(picturePath: string, ink: string, strength: number, words: string[], even?: boolean): Later<Change | null>;
  setAsideBanners(): Later<number>;
  sewLabel(text?: string): Later<LabelWords>;
  showLabelPicture(src: string): Later<boolean>;
  showMarks(items: { path: string; id: string }[]): Later<void>;
  showWords(): Later<void>;
  shrink(source: string, shown: [number, number]): Later<Shrunk | null>;
  size(): Later<{ width: number; height: number }>;
  sleeve(shift: number): Later<Sleeve>;
  stillPale(): Later<RawIssue | null>;
  stillSays(texts: string[]): Later<boolean[]>;
  stretch(again?: boolean): Later<StretchResult>;
  sizePictures(): Later<Change[]>;
  vitals(): Later<Vitals>;
  wake(limit: number): Later<number>;
  wordsOnPictures(limit: number, lowest: number): Later<PictureWords[]>;
  /** How far the phone shrinks the page, and how far it reaches to the left of the screen. */
  frame(): Later<{ zoom: number; left: number }>;
}

/** One thing people can break on the first page, and what was measured there. */
export interface LiveReading {
  path: string;
  box: Box;
  /** The contrast, the height in pixels, the weight in bytes or the screens to scroll. For a field, 1 when it has a name. */
  value: number;
  /** The name a screen reader finds for a field. Empty when there is none. */
  name?: string;
  /** For the phone number: the taps it takes to call once it is in view. 0 when it can't be pressed. */
  taps?: number;
}

export type LiveRule = 'contrast' | 'tap-small' | 'heavy-pictures' | 'label' | 'phone-far';

/** The light half of the probe. It leaves out the accessibility library, so our own first page can carry it. */
export interface LiveProbe {
  read(rule: LiveRule): Promise<LiveReading>;
  find(rule: LiveRule): Promise<RawIssue | null>;
  plan(issue: RawIssue): Promise<Change[]>;
  apply(changes: Change[]): string;
}

/** What the page looks like after a repair: where the thing is now, and how wide the page takes the screen to be. */
export interface Cut {
  box: Box | null;
  wide: number;
}
