/**
 * Menus: main, loadout, custom game, settings, how to play, pause and results.
 */
import { $, emit, escapeHtml, on } from '../core/util.js';
import { game, levelInfo, persist, rankName, save } from '../core/state.js';
import { GUN_COLORS, PRIMARIES, WEAPONS } from '../game/weapons.js';
import { MODES, TEAMS, endMatch, startMatch } from '../game/match.js';
import { SKILLS } from '../game/bots.js';
import { applyQuality } from '../render/renderer.js';
import { showModel, watchNext } from '../render/view.js';
import { setVolume, uiClick, uiHover, unlockAudio } from '../audio/sfx.js';
import { freeMouse, lockMouse } from './input.js';
import { boardHtml } from './hud.js';

const custom = { mode: 'tdm', skill: 1, size: 6, limit: 75, minutes: 10 };
let page = 'main',
  last = null; // options for "Play again"

const PAGES = {
  main: () => `
    <nav>
      <button class="big" data-do="quick" data-arg="tdm">Team Deathmatch<small>6v6, first to 75</small></button>
      <button class="big" data-do="quick" data-arg="ffa">Free-for-All<small>8 soldiers, first to 20</small></button>
      <button data-go="custom">Custom game</button>
      <button data-go="loadout">Loadout</button>
      <button data-do="watch">Watch the bots</button>
      <button data-go="help">How to play</button>
      <button data-go="settings">Settings</button>
    </nav>
    <p class="touch">You'll need a keyboard and mouse to play. On a phone or tablet, try Watch the bots.</p>`,

  loadout: () => {
    const { level } = levelInfo();
    const bar = (label, v) => `<li>${label}<i style="--v:${Math.min(1, v)}"></i></li>`;
    const w = WEAPONS[save.gun];
    return `<h2>Loadout</h2>
      <div class="guns">${PRIMARIES.map((id) => {
        const g = WEAPONS[id], locked = g.level > level;
        return `<button data-do="gun" data-arg="${id}" class="${save.gun === id ? 'on' : ''} ${locked ? 'locked' : ''}"><b>${g.name}</b><small>${locked ? `Unlocks at level ${g.level}` : g.kind}</small></button>`;
      }).join('')}</div>
      <div class="about"><p>${w.blurb}${w.level > level ? ' <em>Custom games only until you unlock it.</em>' : ''}</p>
      <ul class="stats">${bar('Damage', (w.damage[0] * w.pellets) / 150 + 0.15)}${bar('Range', w.range[1] / 100 + 0.05)}${bar('Fire rate', w.rpm / 950)}${bar('Speed', (w.move - 0.8) / 0.3)}</ul></div>
      <h3>Plastic</h3>
      <div class="swatches">${Object.entries(GUN_COLORS).map(([id, c]) => {
        const locked = c.level > level;
        return `<button data-do="color" data-arg="${id}" ${locked ? 'disabled' : ''} class="${save.color === id ? 'on' : ''}" style="--c:#${(c.hex ?? TEAMS[0].color).toString(16).padStart(6, '0')}"><i></i><small>${locked ? `Level ${c.level}` : c.name}</small></button>`;
      }).join('')}</div>
      <button data-go="main" class="back">Back</button>`;
  },

  custom: () => {
    const row = (label, key, options) => `<div class="row"><span>${label}</span><div class="seg">${options.map(([v, text]) => `<button data-do="opt" data-arg="${key}:${v}" class="${String(custom[key]) === String(v) ? 'on' : ''}">${text}</button>`).join('')}</div></div>`;
    const teams = MODES[custom.mode].teams;
    return `<h2>Custom game</h2><p>Every gun is unlocked. Custom games don't earn XP.</p>
      ${row('Mode', 'mode', Object.entries(MODES).map(([id, m]) => [id, m.name]))}
      ${row('Bots', 'skill', SKILLS.map((s, i) => [i, s.name]))}
      ${teams ? row('Team size', 'size', [[1, '1v1'], [2, '2v2'], [4, '4v4'], [6, '6v6']]) : row('Soldiers', 'size', [[4, '4'], [6, '6'], [8, '8'], [12, '12']])}
      ${row('Kills to win', 'limit', MODES[custom.mode].limits.map((n) => [n, n]))}
      ${row('Minutes', 'minutes', [[5, 5], [10, 10], [20, 20]])}
      <div class="row"><span>Your gun</span><div class="seg">${PRIMARIES.map((id) => `<button data-do="gun" data-arg="${id}" class="${save.gun === id ? 'on' : ''}">${WEAPONS[id].name}</button>`).join('')}</div></div>
      <div class="pair"><button class="big" data-do="custom">Start match</button><button data-go="main" class="back">Back</button></div>`;
  },

  settings: () => `<h2>Settings</h2>
    <label class="row"><span>Your name</span><input id="set-name" maxlength="16" value="${escapeHtml(save.name)}" autocomplete="off"></label>
    <label class="row"><span>Mouse speed</span><input id="set-sens" type="range" min="0.2" max="3" step="0.05" value="${save.sens}"><output>${save.sens}</output></label>
    <label class="row"><span>Field of view</span><input id="set-fov" type="range" min="65" max="110" step="1" value="${save.fov}"><output>${save.fov}</output></label>
    <label class="row"><span>Volume</span><input id="set-volume" type="range" min="0" max="1" step="0.05" value="${save.volume}"><output>${save.volume}</output></label>
    <div class="row"><span>Graphics</span><div class="seg">${['high', 'low'].map((q) => `<button data-do="quality" data-arg="${q}" class="${save.quality === q ? 'on' : ''}">${q === 'high' ? 'High' : 'Low (faster)'}</button>`).join('')}</div></div>
    <button data-go="${game.match ? 'pause' : 'main'}" class="back">Back</button>`,

  help: () => `<h2>How to play</h2>
    <dl class="keys">${[
      ['W A S D', 'Move'], ['Mouse', 'Look. Left click fires, right click aims'], ['Shift', 'Sprint. Double tap for a tactical sprint'],
      ['C', 'Crouch. Press while sprinting to slide'], ['Space', 'Jump, or climb a ledge you\'re facing'], ['R', 'Reload'],
      ['Q or wheel', 'Switch to your pistol and back'], ['G', 'Popper grenade'], ['V', 'Plastic knife'], ['3 4 5', 'Scorestreaks'], ['Tab', 'Scoreboard'], ['Esc', 'Pause'],
    ].map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl>
    <h3>Scorestreaks</h3>
    <p>Earn score without getting snapped. <b>300:</b> drive an RC car bomb into someone. <b>400:</b> a paper plane shows enemies on your minimap. <b>550:</b> giant marbles rain where you're aiming.</p>
    <button data-go="${game.match ? 'pause' : 'main'}" class="back">Back</button>`,

  pause: () => `<h2>Paused</h2>
    <nav><button class="big" data-do="resume">Resume</button><button data-go="settings">Settings</button><button data-go="help">How to play</button><button data-do="quit">Leave match</button></nav>`,

  results: () => {
    const r = game.match.over, xp = r.xp;
    const level = levelInfo();
    return `<h1 class="${r.won === false ? 'lost' : ''}">${escapeHtml(r.title)}</h1><p>${escapeHtml(r.line)}</p>
      ${xp ? `<div class="xp"><ul>${xp.map(([t, n]) => `<li>${t}<b>+${n}</b></li>`).join('')}</ul>
        <div class="bar" style="--v:${level.into / level.need}"><i></i></div><p>Level ${level.level}, ${rankName(level.level)}. ${level.need - level.into} XP to go.</p>
        ${r.unlocks.length ? `<p class="new">New: ${r.unlocks.join(', ')}</p>` : ''}</div>` : ''}
      <div class="boards">${boardHtml()}</div>
      <div class="pair"><button class="big" data-do="again">Play again</button><button data-do="quit">Main menu</button></div>`;
  },
};

function render() {
  $('page').innerHTML = PAGES[page]();
  $('menu').dataset.page = page;
  const { level, into, need } = levelInfo();
  $('rank').innerHTML = `<b>${level}</b><div><span>${escapeHtml(save.name)}</span><small>${rankName(level)}</small><i style="--v:${into / need}"></i></div>`;
  showModel(TEAMS[0].color);
}
function go(next) {
  page = next;
  $('menu').scrollTop = 0;
  render();
}

function setScreen(screen) {
  game.screen = screen;
  $('menu').classList.toggle('hidden', screen === 'playing');
  $('menu').classList.toggle('over-game', screen === 'paused' || screen === 'results');
  $('hud').classList.toggle('hidden', screen === 'menu' || screen === 'results');
  document.body.classList.toggle('playing', screen === 'playing' && !game.spectating);
}

function begin(opts) {
  last = opts;
  startMatch(opts);
  setScreen('playing');
  if (!opts.spectate) lockMouse();
}

const ACTIONS = {
  quick: (mode) => begin({ mode, skill: Math.min(2, levelInfo().level < 3 ? 0 : 1 + (levelInfo().level >= 12)), size: mode === 'tdm' ? 6 : 8, minutes: 10 }),
  watch: () => begin({ mode: 'tdm', skill: 2, size: 6, minutes: 10, custom: true, spectate: true }),
  custom: () => begin({ ...custom, custom: true }),
  again: () => begin(last),
  resume: () => { setScreen('playing'); if (!game.spectating) lockMouse(); },
  quit: () => { endMatch(); setScreen('menu'); go('main'); },
  gun: (id) => { save.gun = id; persist(); render(); },
  color: (id) => { save.color = id; persist(); render(); },
  quality: (q) => { save.quality = q; persist(); applyQuality(); render(); },
  opt: (arg) => {
    const [key, v] = arg.split(':');
    custom[key] = key === 'mode' ? v : Number(v);
    if (key === 'mode') Object.assign(custom, { size: v === 'tdm' ? 6 : 8, limit: MODES[v].limit });
    render();
  },
};

$('menu').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  unlockAudio();
  uiClick();
  if (b.dataset.go) go(b.dataset.go);
  else ACTIONS[b.dataset.do]?.(b.dataset.arg);
});
$('menu').addEventListener('pointerover', (e) => e.target.closest('button') && e.pointerType === 'mouse' && uiHover());
$('menu').addEventListener('input', (e) => {
  const key = e.target.id.replace('set-', '');
  if (!(key in save)) return;
  save[key] = key === 'name' ? e.target.value.trim() || 'Player' : Number(e.target.value);
  const out = e.target.parentElement.querySelector('output');
  if (out) out.textContent = e.target.value;
  if (key === 'volume') setVolume();
  if (key === 'name') $('rank').querySelector('span').textContent = save.name;
  persist();
});
$('hud').addEventListener('click', (e) => {
  if (!game.spectating) return;
  if (e.target.id === 'leave') emit('lockLost');
  else watchNext();
});

on('lockLost', () => {
  if (game.screen !== 'playing' || game.match?.over) return;
  freeMouse();
  setScreen('paused');
  go('pause');
});

/** Called every frame: moves on to the results once the final moment has played out. */
export function updateMenus() {
  const over = game.match?.over;
  if (over && game.screen === 'playing' && game.time - over.at > 1.6) {
    setScreen('results');
    freeMouse();
    go('results');
  }
}

export function openMenu() {
  setScreen('menu');
  go('main');
  emit('menuReady');
}
