/**
 * Menus: main, play online, vs bots, the custom game lobby, loadout, settings, how to play, pause and results.
 */
import { $, emit, escapeHtml, on } from '../core/util.js';
import { game, levelInfo, persist, rankName, save } from '../core/state.js';
import { EQUIPMENT, GUN_COLORS, MELEE, PRIMARIES, SECONDARIES, WEAPONS } from '../game/weapons.js';
import { MAP_IDS, mapName } from '../world/maps/index.js';
import { MODES, TEAMS, capacity, endMatch, startMatch } from '../game/match.js';
import { SKILLS } from '../game/bots.js';
import { QUALITY, applyQuality } from '../render/renderer.js';
import { showModel, watchNext } from '../render/view.js';
import { setVolume, uiClick, uiHover, unlockAudio } from '../audio/sfx.js';
import {
  backToLobby, findMatch, hostRoom, inviteLink, isHost, joinRoom, leaveRoom, matchEnded, net, online, pickTeam, sendLoadout, setRoom, startRoom, stopLooking,
} from '../net/net.js';
import { freeMouse, lockMouse } from './input.js';
import { boardHtml, chatLine } from './hud.js';

let page = 'main',
  last = null, // options for "Play again" offline
  message = { text: '', bad: false }, // what the matchmaker is up to
  typed = ''; // half-written room code

const modeButtons = (action) => `<nav class="modes">${Object.entries(MODES).map(([id, m]) => `<button class="big" data-do="${action}" data-arg="${id}">${m.name}<small>${m.blurb}</small></button>`).join('')}</nav>`;
const back = (to = 'main', text = 'Back') => `<button data-go="${to}" class="back">${text}</button>`;
const home = () => (game.match ? 'pause' : online() ? 'lobby' : 'main');
const note = () => `<p class="note ${message.bad ? 'bad' : ''}" role="status">${escapeHtml(message.text)}</p>`;

/** One row of the loadout: sidearm, melee or equipment. */
function kitRow(title, key, table, level) {
  const pick = table[save[key]] ?? Object.values(table)[0];
  return `<h3>${title}</h3><div class="guns kit">${Object.entries(table).map(([id, t]) => {
    const locked = t.level > level;
    return `<button data-do="kit" data-arg="${key}:${id}" class="${save[key] === id ? 'on' : ''} ${locked ? 'locked' : ''}"><b>${t.name}</b><small>${locked ? `Unlocks at level ${t.level}` : t.sub ?? 'Ready'}</small></button>`;
  }).join('')}</div><p class="kit-about">${pick.blurb}${pick.level > level ? ' <em>Custom games only until you unlock it.</em>' : ''}</p>`;
}

/** Pick a map: each one, or Random. */
function mapRow(current, attrs) {
  return `<div class="row"><span>Map</span><div class="seg">${[['random', 'Random'], ...MAP_IDS.map((id) => [id, mapName(id)])]
    .map(([id, name]) => `<button ${attrs(id)} class="${current === id ? 'on' : ''}">${name}</button>`)
    .join('')}</div></div>`;
}

/* The key test in Settings: lights up whatever keys the browser is actually getting. */
const KEYTEST = { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', ShiftLeft: 'Shift', ShiftRight: 'Shift', CapsLock: 'Caps', Space: 'Space', KeyC: 'C' };
for (const type of ['keydown', 'keyup'])
  addEventListener(type, (e) => {
    const key = KEYTEST[e.code];
    const el = key && document.querySelector(`#keytest kbd[data-key="${key}"]`);
    if (!el) return;
    if (e.code === 'Space') e.preventDefault();
    el.classList.toggle('lit', type === 'keydown');
  });

const PAGES = {
  main: () => `
    <nav>
      <button class="big" data-go="online">Play online<small>Find a match, or join a friend</small></button>
      <button class="big" data-go="lobby">Custom game<small>Your rules, with friends or bots</small></button>
      <button data-go="solo">Play vs bots</button>
      <button data-go="loadout">Loadout</button>
      <button data-do="watch">Watch the bots</button>
      <button data-go="help">How to play</button>
      <button data-go="settings">Settings</button>
    </nav>
    <p class="touch">You'll need a keyboard and mouse to play. On a phone or tablet, try Watch the bots.</p>`,

  online: () => `<h2>Play online</h2>
    <p>Jump into a public match. Bots hold the empty spots until more players show up.</p>
    ${modeButtons('find')}
    ${note()}
    <h3>Got a code?</h3>
    <div class="join"><input id="code" maxlength="4" placeholder="ABCD" value="${typed}" aria-label="Room code" autocomplete="off" spellcheck="false"><button data-do="join">Join</button></div>
    ${back()}`,

  solo: () => `<h2>Play vs bots</h2><p>No connection needed. You still earn XP.</p>${mapRow(save.map ?? 'random', (id) => `data-do="soloMap" data-arg="${id}"`)}${modeButtons('quick')}${back()}`,

  lobby: () => {
    const r = net.room, host = isHost(), m = MODES[r.mode];
    const row = (label, name, options) =>
      host
        ? `<div class="row"><span>${label}</span><div class="seg">${options.map(([v, text]) => `<button data-do="opt" data-arg="${name}:${v}" class="${String(r[name]) === String(v) ? 'on' : ''}">${text}</button>`).join('')}</div></div>`
        : `<div class="row"><span>${label}</span><b>${options.find(([v]) => String(v) === String(r[name]))?.[1] ?? escapeHtml(r[name])}</b></div>`;
    const sizes = m.sizes.map((n) => [n, m.teams && !m.coop ? `${n}v${n}` : n]);
    return `<h2>${online() ? 'Custom lobby' : 'Custom game'}</h2>
      ${online() ? lobbyPanel() : `<p>Every gun is unlocked. Custom games don't earn XP.</p>`}
      ${row('Map', 'map', [['random', 'Random'], ...MAP_IDS.map((id) => [id, mapName(id)])])}
      ${row('Mode', 'mode', Object.entries(MODES).map(([id, x]) => [id, x.name]))}
      ${row(m.coop ? 'Squad size' : m.teams ? 'Teams' : 'Soldiers', 'size', sizes)}
      ${m.limits.length ? row(`${m.unit[0].toUpperCase()}${m.unit.slice(1)} to win`, 'limit', m.limits.map((n) => [n, n])) : ''}
      ${m.coop ? '' : row('Minutes', 'minutes', [[5, 5], [10, 10], [20, 20]])}
      ${row('Fill with bots', 'bots', [[true, 'Yes'], [false, 'No']])}
      ${r.bots ? row('Bot skill', 'skill', SKILLS.map((s, i) => [i, s.name])) : ''}
      <div class="row"><span>Your gun</span><div class="seg">${PRIMARIES.map((id) => `<button data-do="gun" data-arg="${id}" class="${save.gun === id ? 'on' : ''}">${WEAPONS[id].name}</button>`).join('')}</div></div>
      ${online() ? '' : note()}
      <div class="pair">
        ${host ? '<button class="big" data-do="startCustom">Start match</button>' : '<p class="note">Waiting for the host to start…</p>'}
        ${online() ? '' : '<button class="big alt" data-do="invite">Invite friends</button>'}
        ${online() ? '<button data-do="quit" class="back">Leave lobby</button>' : back()}
      </div>`;
  },

  loadout: () => {
    const { level } = levelInfo();
    const bar = (label, v) => `<li>${label}<i style="--v:${Math.min(1, v)}"></i></li>`;
    const w = WEAPONS[save.gun];
    return `<h2>Loadout</h2>
      <div class="guns">${PRIMARIES.map((id) => {
        const g = WEAPONS[id], locked = g.level > level;
        return `<button data-do="gun" data-arg="${id}" class="${save.gun === id ? 'on' : ''} ${locked ? 'locked' : ''}"><b>${g.name}</b><small>${locked ? `Unlocks at level ${g.level}` : g.kind}</small></button>`;
      }).join('')}</div>
      <div class="about"><p>${w.blurb}${w.level > level ? ' <em>Custom games only until you unlock it.</em>' : ''}${game.match ? ' <em>You\'ll have it next time you come back in.</em>' : ''}</p>
      <ul class="stats">${bar('Damage', (w.proj?.blast ? w.proj.blast[1] : w.damage[0] * w.pellets) / 150 + 0.15)}${bar('Range', w.range[1] / 100 + 0.05)}${bar('Fire rate', w.rpm / 950)}${bar('Speed', (w.move - 0.8) / 0.3)}</ul></div>
      ${kitRow('Sidearm', 'side', Object.fromEntries(SECONDARIES.map((id) => [id, { ...WEAPONS[id], sub: WEAPONS[id].kind }])), level)}
      ${kitRow('Melee', 'melee', MELEE, level)}
      ${kitRow('Equipment', 'equip', EQUIPMENT, level)}
      <h3>Plastic</h3>
      <div class="swatches">${Object.entries(GUN_COLORS).map(([id, c]) => {
        const locked = c.level > level;
        return `<button data-do="color" data-arg="${id}" ${locked ? 'disabled' : ''} class="${save.color === id ? 'on' : ''}" style="--c:#${(c.hex ?? TEAMS[0].color).toString(16).padStart(6, '0')}"><i></i><small>${locked ? `Level ${c.level}` : c.name}</small></button>`;
      }).join('')}</div>
      ${back(home())}`;
  },

  settings: () => `<h2>Settings</h2>
    <label class="row"><span>Your name</span><input id="set-name" maxlength="16" value="${escapeHtml(save.name)}" autocomplete="off"></label>
    <label class="row"><span>Mouse speed</span><input id="set-sens" type="range" min="0.2" max="3" step="0.05" value="${save.sens}"><output>${save.sens}</output></label>
    <label class="row"><span>Field of view</span><input id="set-fov" type="range" min="65" max="110" step="1" value="${save.fov}"><output>${save.fov}</output></label>
    <label class="row"><span>Volume</span><input id="set-volume" type="range" min="0" max="1" step="0.05" value="${save.volume}"><output>${save.volume}</output></label>
    <div class="row"><span>Graphics</span><div class="seg">${Object.entries(QUALITY).map(([q, v]) => `<button data-do="quality" data-arg="${q}" class="${save.quality === q ? 'on' : ''}">${v.label}</button>`).join('')}</div></div>
    <p class="hint">${{ potato: 'For very slow computers: no shadows, plain plastic.', low: 'Fast. No post effects.', medium: 'Bloom, film grade and sunbeams.', high: 'Adds ambient occlusion and the close-up lens blur.', ultra: 'Everything at full resolution. For strong graphics cards.' }[save.quality] ?? ''}</p>
    <div class="row"><span>Lens blur</span><div class="seg">${[true, false].map((v) => `<button data-do="toggle" data-arg="lens:${v}" class="${(save.lens !== false) === v ? 'on' : ''}">${v ? 'On' : 'Off'}</button>`).join('')}</div></div>
    <div class="row"><span>Sprint</span><div class="seg">${[['auto', 'Automatic'], ['toggle', 'Tap Shift'], ['hold', 'Hold Shift']].map(([v, t]) => `<button data-do="sprint" data-arg="${v}" class="${(save.sprintMode ?? 'auto') === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
    <div class="row"><span>Sprint key</span><div class="seg">${[['shift', 'Shift'], ['caps', 'Caps Lock']].map(([v, t]) => `<button data-do="sprintKey" data-arg="${v}" class="${(save.sprintKey ?? 'shift') === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>
    <div class="row"><span>Show keys in game</span><div class="seg">${[true, false].map((v) => `<button data-do="toggle" data-arg="showKeys:${v}" class="${!!save.showKeys === v ? 'on' : ''}">${v ? 'On' : 'Off'}</button>`).join('')}</div></div>
    <div class="row"><span>Key test</span><div id="keytest" class="keytest">${['W', 'A', 'S', 'D', 'Shift', 'Caps', 'Space', 'C'].map((k) => `<kbd data-key="${k}">${k}</kbd>`).join('')}</div></div>
    <p class="hint">Hold W, Shift and Space together. If Space doesn't light up, your keyboard can't send that combination, and Automatic sprint gets around it.</p>
    <div class="row"><span>Show FPS</span><div class="seg">${[true, false].map((v) => `<button data-do="toggle" data-arg="fps:${v}" class="${!!save.fps === v ? 'on' : ''}">${v ? 'On' : 'Off'}</button>`).join('')}</div></div>
    <div class="row"><span>Film grain</span><div class="seg">${[true, false].map((v) => `<button data-do="toggle" data-arg="grain:${v}" class="${(save.grain !== false) === v ? 'on' : ''}">${v ? 'On' : 'Off'}</button>`).join('')}</div></div>
    ${back(home())}`,

  help: () => `<h2>How to play</h2>
    <dl class="keys">${[
      ['W A S D', 'Move'], ['Mouse', 'Look. Left click fires, right click aims'], ['Shift', 'Sprint starts by itself when you run forward. Tap Shift to sprint right away, double tap for a tactical sprint'],
      ['C', 'Crouch. Press while sprinting to slide'], ['Space', 'Jump, or climb a ledge you\'re facing'], ['R', 'Reload'],
      ['Q or wheel', 'Switch to your sidearm and back'], ['G', 'Your equipment: popper grenade, snap mine or powder bomb'], ['V', 'Your melee weapon'], ['Z', 'Dodge roll. You take less damage mid-roll'], ['X (hold)', 'Raise your lunchbox lid. Blocks shots from the front, and you can reload behind it'], ['3 4 5', 'Scorestreaks'], ['Tab', 'Scoreboard'], ['Esc', 'Pause'],
    ].map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl>
    <h3>Modes</h3>
    <p><b>Domination:</b> stand by a flag to take it. Every flag you hold scores points. <b>Broken Toys:</b> survive waves with up to 3 friends. If you go down, you're back next wave. Spend points at the toy chest: <kbd>F</kbd> for a surprise gun, <kbd>E</kbd> for ammo.</p>
    <h3>Staying alive</h3>
    <p>Fire, sprint or knife to cancel a reload. Once the new mag is in, it counts even if you cancel. Fallen soldiers drop <b>ammo boxes</b>, and <b>ammo crates</b> refill you completely every 30 seconds. Props stop bullets, so use them as cover.</p>
    <h3>Scorestreaks</h3>
    <p>Earn score without getting snapped. <b>300:</b> drive an RC car bomb into someone. <b>400:</b> a paper plane shows enemies on your minimap. <b>550:</b> giant marbles rain where you're aiming.</p>
    ${back(home())}`,

  pause: () => `<h2>${online() ? 'Menu' : 'Paused'}</h2>
    ${online() ? `<p>The match keeps going while you're here.${net.isPublic ? '' : ` Room code: <b>${escapeHtml(net.code)}</b>`}</p>` : ''}
    <nav><button class="big" data-do="resume">Back to the fight</button><button data-go="loadout">Loadout</button><button data-go="settings">Settings</button><button data-go="help">How to play</button><button data-do="quit">Leave match</button></nav>`,

  results: () => {
    const r = game.match.over, xp = r.xp;
    const level = levelInfo();
    const next = !online()
      ? '<button class="big" data-do="again">Play again</button>'
      : net.isPublic
        ? '<p class="note">Next match in <b id="nextIn">…</b></p>'
        : isHost()
          ? '<button class="big" data-do="toLobby">Back to lobby</button>'
          : '<p class="note">Waiting for the host…</p>';
    return `<h1 class="${r.won === false ? 'lost' : ''}">${escapeHtml(r.title)}</h1><p>${escapeHtml(r.line)}</p>
      ${xp ? `<div class="xp"><ul>${xp.map(([t, n]) => `<li>${t}<b>+${n}</b></li>`).join('')}</ul>
        <div class="bar" style="--v:${level.into / level.need}"><i></i></div><p>Level ${level.level}, ${rankName(level.level)}. ${level.need - level.into} XP to go.</p>
        ${r.unlocks.length ? `<p class="new">New: ${r.unlocks.join(', ')}</p>` : ''}</div>` : ''}
      <div class="boards">${boardHtml()}</div>
      <div class="pair">${next}<button data-do="quit">${online() ? 'Leave' : 'Main menu'}</button></div>`;
  },
};

/** Who's in the room, and how to get more people in. */
function lobbyPanel() {
  const m = MODES[net.room.mode], sides = m.teams && !m.coop;
  const person = (r) => `<li><b class="lvl">${r.level | 0}</b><span>${escapeHtml(r.name)}${r.id === net.id ? ' (you)' : ''}</span><small>${r.host ? 'Host' : `${r.ping | 0} ms`}</small></li>`;
  const mine = net.roster.find((r) => r.id === net.id)?.team ?? null;
  const list = (title, team, css) => `<div class="side" style="--c:${css}"><h4>${title}</h4><ul>${net.roster.filter((r) => !sides || (r.team ?? null) === team).map(person).join('') || '<li class="none">Nobody yet</li>'}</ul>
    ${sides && mine !== team ? `<button data-do="team" data-arg="${team ?? ''}">${team === null ? 'Either is fine' : `Join ${title}`}</button>` : ''}</div>`;
  return `<div class="invite"><div><small>Room code</small><b class="code">${escapeHtml(net.code)}</b></div><button data-do="copy">Copy invite link</button></div>
    <p>${net.roster.length} of ${capacity(net.room)} players. Every gun is unlocked, and custom games don't earn XP.</p>
    <div class="sides">${sides ? list('Green', 0, TEAMS[0].css) + list('Tan', 1, TEAMS[1].css) + list('Any team', null, '#fff6df') : list('Players', null, '#fff6df')}</div>`;
}

function render() {
  const keep = document.activeElement?.id, menu = $('menu'), top = menu.scrollTop;
  $('page').innerHTML = PAGES[page]();
  menu.dataset.page = page;
  menu.scrollTop = top;
  if (keep === 'code') {
    $('code')?.focus();
    $('code')?.setSelectionRange(typed.length, typed.length);
  }
  const { level, into, need } = levelInfo();
  $('rank').innerHTML = `<b>${level}</b><div><span>${escapeHtml(save.name)}</span><small>${rankName(level)}</small><i style="--v:${into / need}"></i></div>`;
  showModel(TEAMS[0].color);
}
function go(next) {
  if (page === 'online' && next !== 'online') online() && !game.match && next === 'main' ? leaveRoom() : stopLooking();
  if (next === 'main' || next === 'online') message = { text: '', bad: false };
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
const botSkill = () => { const { level } = levelInfo(); return level < 3 ? 0 : level < 12 ? 1 : 2; };

const ACTIONS = {
  quick: (mode) => begin({ mode, map: save.map ?? 'random', skill: botSkill(), size: MODES[mode].size, minutes: 10 }),
  soloMap: (id) => { save.map = id; persist(); render(); },
  watch: () => begin({ mode: 'tdm', skill: 2, size: 6, minutes: 10, custom: true, spectate: true }),
  find: (mode) => findMatch(mode),
  join: () => joinRoom(typed),
  invite: () => hostRoom({}),
  startCustom: () => (online() ? startRoom() : begin({ ...net.room, custom: true })),
  toLobby: () => backToLobby(),
  team: (t) => { pickTeam(t === '' ? null : Number(t)); render(); },
  copy: async (_, button) => {
    try {
      await navigator.clipboard.writeText(inviteLink());
      button.textContent = 'Copied!';
    } catch {
      button.textContent = inviteLink();
    }
  },
  again: () => begin(last),
  resume: () => { setScreen('playing'); if (!game.spectating) lockMouse(); },
  quit: () => { leaveRoom(); endMatch(); setScreen('menu'); go('main'); },
  gun: (id) => { save.gun = id; persist(); sendLoadout(); render(); },
  kit: (arg) => { const [k, id] = arg.split(':'); save[k] = id; persist(); sendLoadout(); render(); },
  color: (id) => { save.color = id; persist(); sendLoadout(); render(); },
  quality: (q) => { save.quality = q; persist(); applyQuality(); render(); },
  sprint: (v) => { save.sprintMode = v; persist(); render(); },
  sprintKey: (v) => { save.sprintKey = v; persist(); render(); },
  toggle: (arg) => { const [k, v] = arg.split(':'); save[k] = v === 'true'; persist(); render(); },
  opt: (arg) => {
    const [name, v] = arg.split(':');
    const changes = { [name]: name === 'mode' || name === 'map' ? v : name === 'bots' ? v === 'true' : Number(v) };
    if (name === 'mode') Object.assign(changes, { size: MODES[v].size, limit: MODES[v].limit });
    if (online() && capacity({ ...net.room, ...changes }) < net.roster.length) return chatLine('Too many players in the room for that');
    setRoom(changes);
    render();
  },
};

$('menu').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  unlockAudio();
  uiClick();
  if (b.dataset.go) go(b.dataset.go);
  else ACTIONS[b.dataset.do]?.(b.dataset.arg, b);
});
$('menu').addEventListener('pointerover', (e) => e.target.closest('button') && e.pointerType === 'mouse' && uiHover());
$('menu').addEventListener('keydown', (e) => e.target.id === 'code' && e.key === 'Enter' && ACTIONS.join());
$('menu').addEventListener('input', (e) => {
  if (e.target.id === 'code') {
    typed = e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, '');
    return;
  }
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

/* ---------- online ---------- */
on('netStatus', (m) => {
  message = m;
  if (game.screen === 'menu' && (page === 'online' || page === 'lobby')) render();
});
on('netStart', () => {
  setScreen('playing');
  lockMouse();
});
on('lobby', () => {
  message = { text: '', bad: false };
  if (net.phase !== 'lobby' || game.match) return;
  if (game.screen !== 'menu') {
    setScreen('menu');
    freeMouse();
  }
  if (['lobby', 'online', 'main', 'pause', 'results'].includes(page)) {
    page = 'lobby';
    render();
  }
});
on('kicked', (text) => {
  freeMouse();
  setScreen('menu');
  go('online');
  message = { text, bad: true };
  render();
});

/** Called every frame: moves on to the results once the final moment has played out. */
export function updateMenus() {
  const over = game.match?.over;
  if (over && (game.screen === 'playing' || (online() && game.screen === 'paused')) && game.time - over.at > 1.6) {
    setScreen('results');
    freeMouse();
    matchEnded();
    go('results');
  }
  const el = $('nextIn');
  if (el) el.textContent = net.nextAt ? Math.max(0, Math.ceil(net.nextAt - performance.now() / 1000)) : '…';
}

export function openMenu() {
  setScreen('menu');
  go('main');
  const code = location.hash.slice(1);
  if (/^[a-z]{4}$/i.test(code)) {
    // opened from an invite link
    go('online');
    typed = code.toUpperCase();
    joinRoom(code);
    render();
  }
}
addEventListener('hashchange', () => {
  const code = location.hash.slice(1);
  if (/^[a-z]{4}$/i.test(code) && !online() && !game.match) openMenu();
});
