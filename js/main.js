/**
 * Entry point: builds the map, then runs the frame loop.
 */
import { $ } from './core/util.js';
import { game } from './core/state.js';
import { applyQuality, renderFrame } from './render/renderer.js';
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

function update(dt) {
  if (game.screen === 'playing' && game.match) {
    readInput(dt);
    // the last moments of a match run in slow motion
    const speed = game.match.over ? 0.35 : 1;
    const n = Math.max(1, Math.ceil(dt / 0.018));
    for (let i = 0; i < n; i++) stepMatch((dt * speed) / n);
    footsteps(game.fighters);
  }
  const still = game.screen === 'paused' || game.screen === 'results' ? 0 : dt;
  const self = updateView(dt);
  updateSoldiers(still, self);
  updateViewmodel(self, still, true);
  updateFx(still);
  const hurt = game.screen === 'playing' ? updateHud(dt) : 0;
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

async function boot() {
  // posters, blocks and labels are painted with this font
  await Promise.race([document.fonts.load('40px "Black Ops One"'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  bedroom.build();
  bakeShade();
  buildNav();
  drawBaseMap();
  setMap(bedroom);
  applyQuality();
  openMenu();
  $('loading').remove();
  requestAnimationFrame(frame);
}

// handy in the browser console, and used by the automated tests
window.SAB = { game, update, renderFrame, stop: () => (running = false) };
boot().catch((err) => {
  console.error(err);
  $('loading').innerHTML = '<b>That didn\'t load</b><span>This game needs WebGL 2. Try a recent version of Chrome, Edge or Firefox with hardware acceleration on.</span>';
});
