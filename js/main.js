/**
 * Entry point: builds the map, then runs the frame loop.
 */
import { $ } from './core/util.js';
import { game } from './core/state.js';
import { applyQuality, renderFrame, renderer, useRoomLight } from './render/renderer.js';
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
function frame(now) {
  if (!running) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.07, Math.max(0.001, (now - last) / 1000));
  last = now;
  const hurt = update(dt);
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
