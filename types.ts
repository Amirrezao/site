/**
 * The shapes shared by the engine, the server and the web app.
 * A report is plain JSON: the web app can draw one without knowing how it was made.
 */

/** The part of the visitor's experience a finding belongs to. */
export type Area = 'reading' | 'speed' | 'touch' | 'clarity' | 'design' | 'access' | 'sharing';

/** How much a finding hurts: 3 stops people, 2 slows them down, 1 is polish. */
export type Weight = 1 | 2 | 3;

export type View = 'phone' | 'desktop';

/** A rectangle in CSS pixels, measured from the top left corner of the whole page. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Unit = 'ratio' | 'times' | 'px' | 's' | 'bytes' | 'count' | 'chars' | 'shift' | 'screens' | 'percent' | 'number';

/** One number, read from the page before the fix and read again after it. */
export interface Measure {
  label: string;
  unit: Unit;
  before: number;
  after?: number;
  /** The value to reach. */
  target: number;
  better: 'higher' | 'lower';
}

export interface Fix {
  kind: 'css' | 'html' | 'picture' | 'advice';
  /** What to do, in one plain sentence. */
  note: string;
  /** Ready to paste, when there is something to paste. */
  code?: string;
}

export interface Mark {
  view: View;
  /** Where it was found. */
  before: Box;
  /** The same element after the fix. The page may have moved. */
  after?: Box;
}

/** fixed: tried on the page and measured again. advice: needs the owner. */
export type FindingState = 'fixed' | 'better' | 'advice';

export interface Finding {
  id: string;
  rule: string;
  area: Area;
  weight: Weight;
  title: string;
  why: string;
  /** How many elements share the problem. */
  count: number;
  marks: Mark[];
  measure?: Measure;
  fix: Fix;
  state: FindingState;
  /** check: found by measuring. eye: found by looking at the page. */
  by: 'check' | 'eye';
  /** The first words of the elements this is about. A later visit uses them to find the same places again. */
  about?: string[];
  /** Words on the page that show what an opinion is about. */
  quote?: string;
  /** What a blind comparison of both versions said about a repair that can't be measured. */
  second?: 'agrees' | 'doubts';
}

export interface Shot {
  /** A path or URL the web app can load. */
  src: string;
  /** The size of the picture in CSS pixels of the page. */
  width: number;
  height: number;
}

export interface Pair {
  before: Shot;
  after: Shot;
  /** Heights that show the same element, before and after. They keep both pictures in step. */
  anchors: [number, number][];
}

/** One stop on the way through the page, the way a screen reader or an assistant comes across it. */
export interface AssistantLine {
  kind: 'heading' | 'text' | 'link' | 'button' | 'field' | 'picture';
  level?: number;
  text: string;
  /** What is left to guess from: a grey hint, or the name of a file. */
  hint?: string;
  box: Box;
  /** True when nobody can tell what this is. */
  lost?: boolean;
}

export interface AssistantFact {
  label: string;
  text: string;
  /** data: written down for machines. page: only in the text. */
  source: 'data' | 'page' | 'missing';
}

/** The page as it is for everybody who can't look at it. */
export interface AssistantView {
  /** Share of the words that are there before any script has run. Null when the site would not say. */
  ready: number | null;
  readers: { name: string; welcome: boolean }[];
  facts: AssistantFact[];
  lines: AssistantLine[];
}

export type ErrandName = 'call' | 'hours' | 'address';

/** What a customer has to do for one of the things people come for. */
export interface Errand {
  name: ErrandName;
  /** here: on this page. elsewhere: a link may lead there. nowhere: the page doesn’t say. */
  found: 'here' | 'elsewhere' | 'nowhere';
  /** The words that were found, or the words on the link that may lead there. */
  text: string;
  /** Screens to scroll before it is in view. */
  screens: number;
  /** Taps once it is in view. */
  taps: number;
  /** True when it can only be read, and has to be typed again somewhere else. */
  byHand: boolean;
  box: Box | null;
}

/** cut: hidden by its box. spill: sticks out of its box. out: leaves the screen. over: lies on other words. */
export type TearKind = 'cut' | 'spill' | 'out' | 'over';

export interface Tear {
  kind: TearKind;
  path: string;
  box: Box;
  text: string;
}

/** One way to pull at a page: words longer by a percentage, letters at a percentage of their size, or turned round. */
export interface Pull {
  words?: number;
  size?: number;
  turned?: boolean;
}

export interface Stretched {
  steps: { at: number; tears: number }[];
  /** The last step at which everything held. */
  holds: number;
  /** What tore first. */
  tears: Tear[];
}

export interface StretchResult {
  words: Stretched;
  size: Stretched;
  /** Places that tear when the page is laid out from right to left. */
  turned: number;
  /** Percentage of the words that grow with the text size people choose in their browser. */
  follow: number;
  /** The page has told phones that its text may grow. */
  opted: boolean;
}

/** One thing an assistant needs before it can do something for a visitor on this page. */
export interface SleeveCheck {
  id: 'names' | 'steady' | 'words' | 'door' | 'form' | 'guide';
  ok: boolean;
}

/** A piece of the page the way a tailor would cut it out. */
export interface Piece {
  name: string;
  box: Box;
  parts: { kind: 'picture' | 'words' | 'button' | 'field'; box: Box; text?: string; under?: string }[];
}

/** Two colours that look alike to somebody who mixes up red and green. */
export interface ColourPair {
  a: string;
  b: string;
  /** The same two, the way they are seen then. */
  seen: [string, string];
  /** What they are used for. */
  use: [string, string];
}

export interface Speed {
  /** Seconds until the main picture or heading was on the screen. */
  main: number;
  /** Everything the page downloaded, in bytes. */
  bytes: number;
  requests: number;
  /** How much the page jumped while loading. */
  shift: number;
}

/** The page while somebody pulls at it. */
export interface StretchView {
  before: StretchResult;
  after: StretchResult;
  /** The pull that tore something first, and the same spot before and after the repairs. */
  torn?: {
    pull: Pull;
    before: Shot;
    after: Shot;
    /** Where it tore, in pixels of the first picture. */
    boxes: Box[];
    kind: TearKind;
    text: string;
  };
}

export interface SleeveView {
  before: SleeveCheck[];
  after: SleeveCheck[];
  /** The form with the words an assistant needs. Empty when the page has no form. */
  form: string;
  /** The first version of an llms.txt. */
  guide: string;
}

/** A picture that did not arrive, and what the page says in its place. */
export interface Blank {
  box: Box;
  alt: string;
  /** For a photo behind words: the plain colour that is left without it. */
  under?: string;
}

export interface EyesView {
  pairs: ColourPair[];
  blanks: Record<View, { before: Blank[]; after: Blank[] }>;
}

/** The links at the bottom of the screen, drawn over the repaired page because they stay where they are. */
export interface BarView {
  items: { text: string; href: string }[];
  ground: string;
  ink: string;
  round: string;
}

/** The same page for people who have set their phone to dark. */
export interface NightView {
  /**
   * day: as bright as by day. own: it has a version for the night. torn: it changes at night, and then
   * parts of it can't be read. dark: it is dark at any hour, so there is nothing to change.
   */
  state: 'day' | 'own' | 'torn' | 'dark';
  /** What the page tells browsers about light and dark. */
  says: 'both' | 'light' | 'dark' | 'only light' | 'nothing';
  /** The weakest contrast of any words, and how many pieces of text are below what they need. */
  before: { lowest: number; weak: number };
  after: { lowest: number; weak: number };
  shots: { before: Shot; after: Shot };
  /** The words that suffer most, and where they stand on the first picture. */
  worst?: { box: Box; text: string; value: number };
  css: string;
}

export type OutfitName = 'linen' | 'denim' | 'velvet';

/** The repaired page in other colours and letters. */
export interface Outfit {
  name: OutfitName;
  shot: Shot;
  lowest: number;
  /** Nothing was cut off, pushed out or covered. */
  held: boolean;
  /** The page kept its own typefaces, because it had no room for the new ones. */
  ownLetters?: boolean;
  css: string;
}

/** ads: adverts. counting: statistics. letters: typefaces. tags: a box that brings more scripts. code: ready-made parts. */
export type CompanyRole = 'ads' | 'counting' | 'social' | 'video' | 'chat' | 'letters' | 'map' | 'consent' | 'tags' | 'code' | 'other';

export interface Company {
  name: string;
  roles: CompanyRole[];
  bytes: number;
  requests: number;
  /** The page shows nothing until one of its files has arrived. */
  holds: boolean;
  cookies: number;
}

/** Everybody the page talks to before the visitor has pressed anything. */
export interface CompanyView {
  list: Company[];
  /** What the website sent itself. */
  own: { bytes: number; requests: number; cookies: number };
  /** The page asks for permission first. Whatever is in the list came before anybody could answer. */
  asks: boolean;
  /** Seconds until the first screen with all of them, and with all of them kept outside. */
  alone?: { together: number; main: number; bytes: number };
}

/** What may go wrong with the preview of a link. */
export type LabelFault = 'no-picture' | 'lost-picture' | 'small-picture' | 'heavy-picture' | 'cut-picture' | 'short-address' | 'no-text' | 'empty-title' | 'long-title';

export interface LabelSide {
  title: string;
  text: string;
  site: string;
  /** The picture the way most apps cut it. */
  shot: Shot | null;
}

/** What people see when somebody sends them the link. */
export interface LabelView {
  before: LabelSide;
  after: LabelSide;
  faults: LabelFault[];
  address: string;
  /** The lines for the head of the page. */
  code: string;
}

/** One number from real visits: the value three out of four of them stay under, and how the visits are spread. */
export interface VisitorMetric {
  value: number;
  /** Shares of the visits, from 0 to 1. */
  good: number;
  fair: number;
  poor: number;
}

/** What Google knows about the visits of real people, and the result of its own test. */
export interface VisitorsView {
  /** off: this server has no key for it. none: too few people visit the page. */
  state: 'off' | 'none' | 'found';
  /** page: this address alone. website: all pages together, because this one has too few visitors. */
  scope?: 'page' | 'website';
  from?: string;
  to?: string;
  /** Seconds until the largest thing was painted. */
  main?: VisitorMetric;
  /** Milliseconds between a tap and an answer. */
  answer?: VisitorMetric;
  shift?: VisitorMetric;
  /** The second opinion, from 0 to 100, measured on a slow phone in a lab. */
  lab?: { speed: number | null; access: number | null; main: number | null };
}

/** out: found then, gone now. in: still there. lost: the place it was about is gone. new: was not there before. */
export type PinState = 'out' | 'in' | 'lost' | 'new';

export interface FittingPin {
  rule: string;
  title: string;
  state: PinState;
  weight: Weight;
  /** In how many places it was found on each visit. */
  places: { then: number; now: number };
  /** The same measurement on both visits. */
  measure?: { label: string; unit: Unit; better: 'higher' | 'lower'; then?: number; now?: number };
}

/** The second fitting: the same page, some time later, held against the first report. */
export interface FittingView {
  then: { id: string; createdAt: string };
  pins: FittingPin[];
  score: { then: number; now: number };
  bytes: { then: number; now: number };
  main: { then: number; now: number };
}

/** What the same address looked like in another year. Only measured, never repaired. */
export interface EarlierView {
  /** The day the copy was made. */
  date: string;
  /** Where the copy is kept. Empty for the made-up shops. */
  source: string;
  shot: Shot;
  bytes: number;
  pictures: number;
  words: number;
  /** The smallest text on the page, in pixels as people see them. */
  smallest: number;
  /** The weakest contrast of any words. */
  contrast: number;
  errands: Errand[];
}

export interface PictureSaving {
  name: string;
  before: number;
  after: number;
  /** The size of the file in pixels, and the size it is shown at. */
  natural: [number, number];
  shown: [number, number];
}

export type StepKind = 'open' | 'measure' | 'pin' | 'think' | 'fix' | 'check' | 'done';

/** What the agent did, in order. The web app replays it, live or later. */
export interface Step {
  /** Milliseconds since the review began. */
  at: number;
  kind: StepKind;
  text: string;
  /** The finding this step is about. */
  finding?: string;
  value?: { before: number; after?: number; unit: Unit };
}

export interface Score {
  before: number;
  after: number;
  areas: Record<Area, { before: number; after: number }>;
}

/** The page itself while the repairs go on. One second of it belongs to each repair. */
export interface FilmView {
  src: string;
  /** Which findings the repairs belong to, in the order they were made. */
  ids: string[];
  /** Where each repair is, on the page as it was at that moment. */
  boxes: (Box | null)[];
  /** How wide the page took the phone to be, before the first repair and after each one. Missing when it always knew. */
  wide?: number[];
}

export interface Report {
  /** The edition of the checks behind this report. */
  version: number;
  id: string;
  url: string;
  host: string;
  title: string;
  createdAt: string;
  tookMs: number;
  summary: string;
  score: Score;
  speed: {
    before: Speed;
    after: Speed;
    pictures: PictureSaving[];
    /** Seconds until the first screen on a phone that is `times` slower. */
    old?: { times: number; before: number; after: number };
  };
  shots: { phone: Pair; desktop: Pair };
  /** Everything below is missing in reports that were made before it could be measured. */
  assistant?: { before: AssistantView; after: AssistantView };
  errands?: { before: Errand[]; after: Errand[] };
  bar?: BarView;
  stretch?: StretchView;
  sleeve?: SleeveView;
  eyes?: EyesView;
  /** The repaired page, cut into its pieces. */
  pattern?: Record<View, Piece[]>;
  film?: FilmView;
  night?: NightView;
  outfits?: Outfit[];
  company?: CompanyView;
  label?: LabelView;
  /** How often the page asked for the graphics chip. The browser in the cloud has none, so that part is missing in the pictures. */
  chip?: number;
  /** Only when the same page was reviewed before. */
  fitting?: FittingView;
  /** A few numbers of the page as it was found, to hold against another year. */
  glance?: Pick<EarlierView, 'pictures' | 'words' | 'smallest' | 'contrast'>;
  /** The same page in another year. */
  earlier?: EarlierView;
  findings: Finding[];
  good: string[];
  /** Every CSS change that held, ready to paste at the end of the stylesheet. */
  css: string;
  steps: Step[];
  /** The model that wrote the design notes, or null when only the measurements spoke. */
  model: string | null;
  /** Notes from the model that did not hold up against the page. */
  turnedDown?: { title: string; reason: string }[];
  /** A made-up business, reviewed to show how a report looks. Its design notes were prepared, and do not come from the model. */
  sample?: boolean;
}

/** Messages the server sends while a review is running. */
export type LiveEvent =
  | { type: 'queued'; ahead: number }
  | { type: 'step'; step: Step }
  | { type: 'shot'; view: View; when: 'before' | 'after'; shot: Shot }
  | { type: 'pins'; findings: Pick<Finding, 'id' | 'title' | 'marks' | 'area' | 'weight'>[] }
  | { type: 'done'; id: string }
  | { type: 'failed'; reason: FailReason };

export type FailReason =
  | 'bad-link'
  | 'private-link'
  | 'not-found'
  | 'bad-certificate'
  | 'blocked'
  | 'not-a-page'
  | 'too-slow'
  | 'empty'
  | 'visitor-limit'
  | 'day-limit'
  | 'busy'
  | 'server';
