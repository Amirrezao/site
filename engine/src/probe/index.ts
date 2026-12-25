/**
 * The probe: code that runs inside the page being reviewed.
 * It is bundled into one string (see build-probe.mjs) and reached through window.__site.
 */
import { askServer, assistantView } from './assistant';
import { contrastOnPicture, health, readAgain, runChecks, wordsOnPictures } from './checks';
import type { Probe } from './contract';
import { boxOf, find, forget, frame, zoom } from './dom';
import { dip, lightOf, mix, nightReading, rinse, stillPale } from './dye';
import { errands } from './errands';
import { glance, stillSays } from './glance';
import { colourPairs } from './eyes';
import { apply, inkFor, planFixes, scrimFor, sizePictures } from './fixes';
import { dropLabel, labelNow, labelWords, sewLabel, showLabelPicture } from './label';
import { markWords, pullThrough } from './live-marks';
import { hideMarks, showMarks } from './marks';
import { outline } from './outline';
import { images, shrink } from './pictures';
import { pieces } from './pieces';
import { asLaptop, hideWords, setAsideBanners, showWords, wake } from './quiet';
import { planSleeve, sleeve } from './sleeve';
import { pullPage, stretch } from './stretch';
import { vitals } from './vitals';

const probe: Probe = {
  apply,
  askServer,
  assistantView,
  asLaptop,
  boxes: (paths: string[]) => paths.map((p) => { const el = find(p); return el ? boxOf(el) : null; }),
  colourPairs,
  contrastOnPicture,
  dip,
  dropLabel,
  errands,
  frame,
  glance,
  health,
  hideMarks,
  hideWords,
  images,
  labelNow,
  labelWords,
  markWords,
  mix,
  nightReading,
  lightOf,
  outline,
  pieces,
  planFixes,
  planSleeve,
  pullPage,
  pullThrough,
  readAgain,
  rinse,
  runChecks,
  inkFor,
  scrimFor,
  setAsideBanners,
  sewLabel,
  showLabelPicture,
  showMarks,
  showWords,
  shrink,
  sizePictures,
  sleeve,
  stillPale,
  stillSays,
  stretch,
  size: () => {
    const { scrollWidth, scrollHeight } = document.documentElement;
    return { width: Math.round(scrollWidth * zoom()), height: Math.round(scrollHeight * zoom()) };
  },
  vitals,
  wake,
  wordsOnPictures,
};

declare global {
  interface Window {
    __site: Probe;
  }
}

// The page may have moved on since the last question, so what lies behind its words is looked up again.
window.__site = Object.fromEntries(Object.entries(probe).map(([name, answer]) => [name, (...args: never[]) => {
  forget();
  return (answer as (...args: never[]) => unknown)(...args);
}])) as unknown as Probe;
