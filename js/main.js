/**
 * Entry point: builds the map, then runs the frame loop.
 */
import { $ } from './core/util.js';
import { game, persist, save } from './core/state.js';
import { QUALITY, applyQuality, renderFrame, renderer, useRoomLight } from './render/renderer.js';
import { updateAtmosphere } from './render/atmosphere.js';
import { bakeShade } from './render/materials.js';
import { bedroom } from './world/maps/bedroom.js';
import { buildNav } from './world/nav.js';
import { setMap, stepMatch } from './game/match.js';
import { updateSoldiers } from './render/soldiers.js';
import { updateViewmodel } from './render/viewmodel.js';
import { updateFx } from './render/fx.js';
import { updateView } from './render/view.js';
import { drawBaseMap } from './ui/minimap.js';
import { updateHud } from './ui/hud.js';
import { readInput } from './ui/input.js';
import { openMenu, updateMenus } from './ui/menu.js';
import { footsteps } from './audio/sfx.js';
import { updateFlags } from './render/flags.js';
import { online, updateNet } from './net/net.js';

function update(dt) {
  updateNet(dt);
  // pausing doesn't stop an online match
  const live = game.match && (game.screen === 'playing' || (online() && game.screen === 'paused'));
  if (live) {
    readInput(dt);
    // the last moments of a match run in slow motion
    const speed = game.match.over ? 0.35 : 1;
    const n = Math.max(1, Math.ceil(dt / 0.018));
    for (let i = 0; i < n; i++) stepMatch((dt * speed) / n);
    footsteps(game.fighters);
  }
  const still = !live && game.screen !== 'menu' ? 0 : dt;
  const self = updateView(dt);
  updateSoldiers(still, self);
  updateViewmodel(self, still, true);
  updateFx(still);
  updateFlags();
  updateAtmosphere(dt, renderer.domElement.height);
  const hurt = live ? updateHud(dt) : 0;
  updateMenus();
  return hurt;
}

let last = performance.now();
let running = true;
/**
 * If High or Ultra can't keep up (under about 35 frames a second for a few seconds of play), step the
 * graphics down once and say so. Picking a setting yourself turns this off.
 */
let slowFor = 0, avg = 1 / 60;
const autoQuality = { off: false };
addEventListener('click', (e) => e.target.closest?.('[data-do=quality]') && (autoQuality.off = true));
function watchFrames(real) {
  if (game.screen !== 'playing' || autoQuality.off || document.hidden) return (slowFor = 0);
  avg += (real - avg) * Math.min(1, real * 4); // a running average over about a quarter of a second
  slowFor = avg > 1 / 35 ? slowFor + real : 0;
  const down = { ultra: 'high', high: 'medium', medium: 'low', low: 'potato' }[save.quality];
  if (slowFor > 2.5 && down) {
    save.quality = down;
    persist();
    applyQuality();
    slowFor = 0;
    avg = 1 / 60;
    toast(`Graphics: ${QUALITY[down].label}`);
  }
}
/** Frames a second, in the corner, when it's switched on in Settings. */
let fpsEl = null, fpsT = 0, fpsN = 0;
function showFps(raw) {
  if (!save.fps) return fpsEl && (fpsEl.remove(), (fpsEl = null));
  if (!fpsEl) {
    fpsEl = document.createElement('div');
    fpsEl.style.cssText = 'position:fixed;right:8px;top:6px;z-index:30;color:#fff6df;font:600 14px/1 system-ui,sans-serif;text-shadow:0 1px 2px #000;pointer-events:none';
    document.body.append(fpsEl);
  }
  fpsT += raw;
  fpsN++;
  if (fpsT > 0.5) {
    fpsEl.textContent = `${Math.round(fpsN / fpsT)} FPS`;
    fpsT = fpsN = 0;
  }
}

function toast(text) {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:20;padding:10px 16px;border-radius:8px;background:rgba(18,24,13,.85);color:#fff6df;font:600 18px/1.2 system-ui,sans-serif;pointer-events:none;transition:opacity .6s';
  document.body.append(el);
  setTimeout(() => (el.style.opacity = '0'), 4000);
  setTimeout(() => el.remove(), 4800);
}

function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000;
  const real = Math.min(0.25, Math.max(0.001, raw));
  last = now;
  // on a slow frame, step the game in pieces so running and jumping keep real speed
  const steps = Math.ceil(real / (1 / 30));
  let hurt = 0;
  for (let i = 0; i < steps; i++) hurt = update(real / steps);
  watchFrames(Math.min(raw, 2));
  showFps(raw);
  renderFrame(hurt, game.me && !game.me.alive && game.screen === 'playing' ? 0.6 : 0);
}

/**
 * Browsers pause hidden tabs. If you host a match and switch tabs it would freeze for everyone, so a small
 * worker keeps time while the page is hidden. It skips the drawing.
 */
function keepTimeWhenHidden() {
  const worker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33)'], { type: 'text/javascript' })));
  worker.onmessage = () => {
    if (!document.hidden || !online() || !running) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (dt > 0.001) update(dt);
  };
}

async function boot() {
  // posters, blocks and labels are painted with this font
  await Promise.race([document.fonts.load('40px "Black Ops One"'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  bedroom.build();
  bakeShade();
  buildNav();
  drawBaseMap();
  setMap(bedroom);
  applyQuality();
  useRoomLight(true);
  openMenu();
  $('loading').remove();
  requestAnimationFrame(frame);
  try { keepTimeWhenHidden(); } catch { /* not allowed here */ }
}

// handy in the browser console, and used by the automated tests
window.SAB = { game, update, renderFrame, stop: () => (running = false) };
boot().catch((err) => {
  console.error(err);
  window.showLoadError('Something went wrong while starting. Reload the page to try again.');
});
