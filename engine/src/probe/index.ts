/**
 * The probe: code that runs inside the page being reviewed.
 * It is bundled into one string (see build-probe.mjs) and reached through window.__site.
 */
import { askServer, assistantView } from './assistant';
import { contrastOnPicture, health, readAgain, runChecks, wordsOnPictures } from './checks';
import type { Probe } from './contract';
import { boxOf, find, frame, zoom } from './dom';
import { dip, mix, nightReading, rinse, stillPale } from './dye';
import { errands } from './errands';
import { glance, stillSays } from './glance';
import { colourPairs } from './eyes';
import { apply, planFixes, scrimFor, sizePictures } from './fixes';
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
  outline,
  pieces,
  planFixes,
  planSleeve,
  pullPage,
  pullThrough,
  readAgain,
  rinse,
  runChecks,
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

window.__site = probe;
