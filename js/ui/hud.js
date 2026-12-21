/**
 * Everything on screen during a match. It only listens to events and reads the game state.
 */
import { $, V3, angleDiff, clamp, escapeHtml, on } from '../core/util.js';
import { game } from '../core/state.js';
import { STREAKS, WEAPONS } from '../game/weapons.js';
import { isEnemy, rayFighter } from '../game/combat.js';
import { SHIELD, aimDir, eyePos } from '../game/fighter.js';
import { CHEST, atChest } from '../game/modes.js';
import { MODES, standings, TEAMS } from '../game/match.js';
import { rc, uavActive } from '../game/streaks.js';
import { canSee, rayWorld } from '../world/collision.js';
import { camera } from '../render/renderer.js';
import { watched } from '../render/view.js';
import { uiCount } from '../audio/sfx.js';
import { drawMinimap } from './minimap.js';
import { needsClick, scoreboardHeld } from './input.js';

const set = (id, html) => {
  const el = $(id);
  if (el.dataset.v !== String(html)) {
    el.dataset.v = html;
    el.innerHTML = html;
  }
};
const show = (id, yes) => $(id).classList.toggle('hidden', !yes);
/** Restart a CSS animation. */
const replay = (el, cls) => {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
};
const cssColor = (f) => (game.match?.info.teams ? TEAMS[f.team].css : '#' + f.color.toString(16).padStart(6, '0'));
const side = (f) => (f === game.me ? 'you' : game.me && !isEnemy(game.me, f) ? 'pal' : game.me ? 'foe' : '');

/* ---------- build ---------- */
$('streaks').innerHTML = [...STREAKS].reverse().map((s) => `<div class="streak" id="streak-${s.id}"><kbd>${s.key}</kbd><span>${s.name}</span><b></b><i></i></div>`).join('');

const tags = Array.from({ length: 16 }, () => {
  const el = document.createElement('div');
  el.className = 'tag';
  $('tags').append(el);
  return el;
});
const flagTags = ['A', 'B', 'C'].map((id) => {
  const el = document.createElement('div');
  el.className = 'flagtag';
  el.textContent = id;
  $('tags').append(el);
  return el;
});
const flagSide = (flag) => (flag.owner < 0 ? '' : (game.me?.team ?? 0) === flag.owner ? 'ours' : 'theirs');

/* ---------- events ---------- */
on('matchStart', () => {
  for (const id of ['feed', 'points', 'medals']) $(id).innerHTML = '';
  lastCount = 0;
  hurtLevel = 0;
  chain = 0;
  show('spectate', game.spectating);
  show('leave', game.spectating);
  show('cross', !game.spectating);
  for (const id of ['vitals', 'ammo', 'streaks', 'mapbox']) show(id, !game.spectating);
});

function feedRow(html) {
  const row = document.createElement('div');
  row.innerHTML = html;
  $('feed').prepend(row);
  while ($('feed').children.length > 5) $('feed').lastChild.remove();
  setTimeout(() => row.remove(), 6000);
}
export const chatLine = (text) => feedRow(`<span>${escapeHtml(text)}</span>`);
function feedKill(target, by, weapon, head) {
  const name = (f) => `<b class="${side(f)}" style="--c:${cssColor(f)}">${escapeHtml(f.name)}</b>`;
  feedRow(by === target ? `${name(target)} <span>popped themselves</span>` : `${name(by)} <span>${escapeHtml(weapon)}${head ? ' <em>headshot</em>' : ''}</span> ${name(target)}`);
}

on('kill', ({ target, by, weapon, head }) => {
  if (!game.match) return;
  if (!target.broken) feedKill(target, by, weapon, head);

  const m = game.match;
  if (by === game.me && by !== target) {
    chain = game.time - lastKill < 4 ? chain + 1 : 1;
    lastKill = game.time;
    if (!m.firstBlood) medal('First snap');
    if (chain > 1) medal(['', '', 'Double kill', 'Triple kill', 'Multi kill'][Math.min(chain, 4)]);
    const d = by.pos.distanceTo(target.pos);
    if (d > 38) medal('Long shot');
    if (target.kills > 0 && target.life >= 400) medal('Buzzkill');
  }
  m.firstBlood = true;
  if (target === game.me) {
    set('deathText', by === target ? 'You popped yourself' : `Snapped by <b style="color:${cssColor(by)}">${escapeHtml(by.name)}</b><small>${escapeHtml(weapon)}</small>`);
  }
});
let chain = 0, lastKill = -99;

function medal(text) {
  const el = document.createElement('div');
  el.textContent = text;
  $('medals').append(el);
  setTimeout(() => el.remove(), 2200);
}
on('score', ({ f, points, label }) => {
  if (f !== game.me) return;
  const el = document.createElement('div');
  el.innerHTML = `<b>+${Number(points)}</b> ${escapeHtml(label)}`;
  $('points').append(el);
  setTimeout(() => el.remove(), 1700);
});
let hurtLevel = 0;
/** A quick word in the middle of the screen. */
let flashTimer = 0;
function flash(text, cls = '') {
  const el = $('flash');
  el.textContent = text;
  el.className = cls;
  replay(el, 'on');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('on'), 900);
}
on('reloaded', (f) => {
  if (f !== game.me) return;
  flash('Reloaded', 'good');
  replay($('ammo'), 'pulse');
});
on('reloadCancel', (f) => f === game.me && flash('Reload cancelled', 'meh'));
on('blocked', ({ target, by }) => {
  if (by === game.me && target !== by) {
    const h = $('hitmark');
    h.className = 'blocked';
    replay(h, 'on');
  }
  if (target === game.me) flash('Blocked', 'meh');
});
on('pickup', ({ f, kind }) => {
  if (f !== game.me) return;
  const el = document.createElement('div');
  el.innerHTML = `<b>${kind === 'crate' ? 'Full ammo' : '+ Ammo'}</b> ${kind === 'crate' ? 'Ammo crate' : 'Picked up'}`;
  $('points').append(el);
  setTimeout(() => el.remove(), 1700);
  replay($('ammo'), 'pulse');
});
on('hurt', ({ target, by, head, killed, from }) => {
  const me = game.me;
  if (by === me && target !== me) {
    const h = $('hitmark');
    h.className = killed ? 'kill' : head ? 'head' : '';
    replay(h, 'on');
  }
  if (target === me) {
    hurtLevel = 1;
    if (from) {
      const el = document.createElement('i');
      const a = Math.atan2(-(from.x - me.pos.x), -(from.z - me.pos.z));
      el.style.transform = `rotate(${-angleDiff(a, me.yaw)}rad)`;
      $('hitDirs').append(el);
      setTimeout(() => el.remove(), 900);
    }
  }
});
const USED = { rc: 'RC car bomb', uav: 'Paper plane UAV', marbles: 'Marble strike' };
on('streakReady', ({ f, streak }) => f === game.me && banner(`${streak.name} ready`, `Press ${streak.key}`));
on('streakUsed', ({ f, id }) => {
  if (!game.me || f === game.me) return banner(USED[id], game.me ? (id === 'rc' ? 'WASD to drive, click to blow it up' : 'On the way') : f.name);
  if (id === 'rc') return;
  const enemy = isEnemy(game.me, f);
  banner(enemy ? `Enemy ${USED[id].toLowerCase()}` : USED[id], enemy ? (id === 'marbles' ? 'Get under something!' : 'They can see you') : `Called in by ${f.name}`, enemy);
});
on('flagTaken', ({ id, team }) => {
  const ours = game.me?.team === team;
  banner(`${game.me ? (ours ? 'We' : 'They') : TEAMS[team].name} took ${id}`, '', !!game.me && !ours);
});
on('flagLost', ({ id, team }) => game.me?.team === team && banner(`We're losing ${id}`, '', true));
on('waveStart', ({ wave }) => banner(`Wave ${Number(wave)}`, wave === 1 ? 'Something is moving under the bed…' : 'Here they come', true));
on('waveDone', ({ wave }) => banner(`Wave ${Number(wave)} cleared`, 'Ammo topped up. Catch your breath'));
on('bought', ({ f, what }) => f === game.me && banner(what === 'gun' ? WEAPONS[f.weapons[0].id].name : 'Ammo topped up', what === 'gun' ? 'Fresh from the toy chest' : ''));
on('chat', (text) => chatLine(text));
let bannerTimer = 0;
export function banner(title, sub = '', bad = false) {
  const el = $('banner');
  el.innerHTML = `${escapeHtml(title)}<small>${escapeHtml(sub)}</small>`;
  el.classList.toggle('bad', bad);
  replay(el, 'on');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('on'), 2600);
}

/* ---------- every frame ---------- */
let lastCount = 0;
const p = new V3(), a = new V3(), d = new V3();

/** Returns how hurt you are, 0 to 1, for the red edges. */
export function updateHud(dt) {
  const m = game.match, me = game.me;
  if (!m) return 0;

  // clock and score
  const coop = m.info.coop;
  show('scoreTheirs', !coop);
  const left = Math.max(0, Math.ceil(m.endsAt - Math.max(game.time, m.startsAt)));
  if (!coop) set('clock', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  if (coop) {
    set('scoreMine', m.wave || 1);
    $('scoreMine').style.setProperty('--c', '#ff8a76');
    const soon = Math.max(0, Math.ceil((m.nextWaveAt || 0) - game.time));
    set('clock', m.nextWaveAt ? `Next wave: ${soon}` : `${m.left || 0} left`);
  } else if (m.info.teams) {
    const mine = me ? me.team : 0;
    set('scoreMine', m.scores[mine]);
    set('scoreTheirs', m.scores[1 - mine]);
    $('scoreMine').style.setProperty('--c', TEAMS[mine].css);
    $('scoreTheirs').style.setProperty('--c', TEAMS[1 - mine].css);
  } else {
    const table = standings();
    set('scoreMine', me ? me.kills : table[0].kills);
    set('scoreTheirs', table.find((f) => f !== (me || table[0]))?.kills ?? 0);
    $('scoreMine').style.setProperty('--c', '#fff3c4');
    $('scoreTheirs').style.setProperty('--c', '#ff8a76');
  }
  set('limit', coop ? (me ? `${me.cash} points to spend` : m.info.name) : `${m.info.short} to ${m.limit}`);
  show('flags', !!m.flags);
  if (m.flags) set('flags', m.flags.map((f) => `<i class="${flagSide(f)} ${f.fought ? 'fought' : ''}" style="--v:${Math.abs(Number(f.prog))}">${escapeHtml(f.id)}</i>`).join(''));

  // 3, 2, 1
  const count = Math.ceil(m.startsAt - game.time);
  show('countdown', count > 0);
  if (count > 0) set('countdown', `<b>${count}</b><span>${m.info.name}</span><small>${coop ? 'Stick together. Don\'t let them touch you' : m.info.teams ? (me ? `You're ${TEAMS[me.team].name}. ` : '') + `First to ${m.limit} ${m.info.unit}` : `First to ${m.limit} kills. Everyone's an enemy`}</small>`);
  if (count !== lastCount && !m.over) {
    if (count >= 0 && count < 4) uiCount(count === 0);
    lastCount = count;
  }

  show('over', !!m.over);
  if (m.over) set('over', `<b class="${m.over.won === false ? 'lost' : ''}">${escapeHtml(m.over.title)}</b><span>${escapeHtml(m.over.line)}</span>`);

  show('board', scoreboardHeld() && !m.over);
  if (scoreboardHeld()) set('board', boardHtml());
  if (game.spectating && watched()) set('spectate', `Watching <b style="color:${cssColor(watched())}">${escapeHtml(watched().name)}</b><small>Tap or click to switch</small>`);

  updateTags();
  if (!me) return 0;
  drawMinimap(dt);

  hurtLevel = Math.max(0, hurtLevel - dt * 1.2);
  const alive = me.alive && !m.over;
  show('death', !me.alive && !m.over);
  if (!me.alive) set('respawn', me.respawnAt > 1e8 ? 'You\'re back when this wave is cleared' : `Back in ${Math.max(0, me.respawnAt - game.time).toFixed(1)}`);
  show('clickin', game.screen === 'playing' && needsClick() && !m.over);
  show('prompt', alive && atChest(me));
  if (atChest(me)) set('prompt', `<kbd>F</kbd> Surprise gun <b class="${me.cash < CHEST.gun ? 'no' : ''}">${CHEST.gun}</b> <kbd>E</kbd> Ammo <b class="${me.cash < CHEST.ammo ? 'no' : ''}">${CHEST.ammo}</b>`);
  show('vitals', alive && !rc);
  show('ammo', alive && !rc);
  if (!me.weapons.length) return 0;

  const slot = me.weapons[me.slot], w = WEAPONS[slot.id];
  $('hp').style.setProperty('--v', me.hp / 100);
  $('hp').classList.toggle('low', me.hp < 40);
  set('gunName', w.name);
  set('mag', slot.ammo);
  $('mag').classList.toggle('low', slot.ammo <= w.mag * 0.25);
  set('reserve', slot.reserve);
  set('nades', `<kbd>G</kbd> ${{ grenade: 'Popper', mine: 'Snap mine', smoke: 'Powder' }[me.equip] ?? 'Popper'} ${me.grenades ? '●' : '○'}`);
  const reloading = alive && me.reloading > 0 && !rc;
  show('reloadRing', reloading);
  if (reloading) $('reloadRing').style.setProperty('--v', 1 - me.reloading / w.reload);
  $('ammo').classList.toggle('reloading', reloading);
  const empty = slot.ammo + slot.reserve === 0;
  show('reloadHint', alive && me.reloading <= 0 && slot.ammo <= w.mag * 0.2 && !rc);
  $('reloadHint').classList.toggle('urgent', slot.ammo === 0);
  set('reloadHint', empty ? 'Out of ammo: grab an ammo box or crate, or press Q' : slot.reserve ? (slot.ammo === 0 ? 'Empty! Press R' : 'Press R to reload') : 'Last mag: find an ammo box');
  // can you roll, and how much lid is left
  $('dodgeKey').classList.toggle('cool', me.dodgeCool > 0);
  $('lidKey').classList.toggle('cool', !me.shieldUp && me.shieldLeft < SHIELD.min);
  $('lidKey').classList.toggle('up', me.shieldUp);
  $('lidKey').style.setProperty('--v', me.shieldLeft / SHIELD.time);

  const loop = STREAKS[STREAKS.length - 1].cost;
  for (const s of STREAKS) {
    const el = $(`streak-${s.id}`), n = me.streaks[s.id] || 0;
    el.classList.toggle('ready', n > 0);
    const prog = me.life < s.cost ? me.life / s.cost : ((me.life - s.cost) % loop) / loop;
    el.style.setProperty('--v', n ? 1 : prog);
    el.querySelector('b').textContent = n > 1 ? `x${n}` : n ? '' : s.cost;
  }

  // crosshair opens up with your spread
  const scoped = w.scope && me.ads > 0.85;
  show('scope', alive && scoped && !rc);
  const x = $('cross');
  show('cross', alive && !rc && me.ads < 0.5 && !me.sprinting && me.reloading <= 0 && !me.shieldUp);
  const gap = 5 + w.spread[0] * (me.crouched ? 1.6 : 2.4) * (1 + me.bloom * 0.5) + Math.hypot(me.vel.x, me.vel.z) * 0.9 + (me.grounded ? 0 : 12);
  x.style.setProperty('--gap', `${gap}px`);
  show('rcHud', !!rc);
  if (rc) set('rcHud', `<b>${Math.ceil(rc.until - game.time)}</b><span>Click to detonate, Space to hop</span>`);

  if (m.over) return 0;
  return clamp(Math.max(hurtLevel * 0.5, alive ? (1 - me.hp / 100) * 0.95 : 0.6), 0, 1);
}

function updateTags() {
  const me = game.me;
  let i = 0;
  let aimed = null;
  if (me?.alive) {
    eyePos(me, a);
    aimDir(me, d);
    let max = rayWorld(a, d, 90)?.t ?? 90;
    for (const f of game.fighters) if (f.alive && isEnemy(me, f)) {
      const h = rayFighter(a, d, f, max);
      if (h) { aimed = f; max = h.t; }
    }
    $('cross').classList.toggle('foe', !!aimed);
  }
  for (const f of game.fighters) {
    if (f === me || !f.alive || i >= tags.length) continue;
    const pal = me && !isEnemy(me, f);
    if (me && !pal && f !== aimed) continue;
    if (!me && f !== watched() && !canSee(camera.position, p.set(f.pos.x, f.viewY + 1.6, f.pos.z))) continue;
    p.set(f.pos.x, f.viewY + f.height + 0.35, f.pos.z);
    const dist = p.distanceTo(camera.position);
    p.project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) continue;
    const el = tags[i++];
    el.style.display = '';
    el.style.transform = `translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
    el.style.setProperty('--c', me ? (pal ? '#a6ec84' : '#ff7a66') : cssColor(f));
    const name = f.broken ? '' : !pal || dist < 22 || !me ? f.name : '';
    if (el.dataset.v !== name) { el.dataset.v = name; el.textContent = name; }
  }
  for (; i < tags.length; i++) tags[i].style.display = 'none';
  flagTags.forEach((el, n) => {
    const flag = game.match.flags?.[n];
    el.style.display = 'none';
    if (!flag) return;
    p.set(flag.x, flag.y + 3.7, flag.z).project(camera);
    if (p.z > 1) return;
    const x = clamp(p.x, -0.94, 0.94), y = clamp(p.y, -0.8, 0.62);
    el.style.display = '';
    el.className = `flagtag ${flagSide(flag)} ${flag.fought ? 'fought' : ''}`;
    el.style.transform = `translate(${((x + 1) / 2) * innerWidth}px, ${((1 - y) / 2) * innerHeight}px) translate(-50%, -50%)`;
  });
}

export function boardHtml() {
  const m = game.match;
  const rows = (list) => list.map((f) => `<tr class="${f === game.me ? 'you' : ''}"><td style="--c:${cssColor(f)}">${escapeHtml(f.name)}</td><td>${f.score}</td><td>${f.kills}</td><td>${f.deaths}</td><td>${f.assists}</td></tr>`).join('');
  const head = (name, score, css) => `<thead><tr><th style="color:${css}">${name}${score}</th><th>Score</th><th>Kills</th><th>Deaths</th><th>Assists</th></tr></thead>`;
  const table = standings();
  if (m.info.coop) return `<table>${head('Squad', '', TEAMS[0].css)}<tbody>${rows(table)}</tbody></table>`;
  if (!m.info.teams) return `<table>${head(MODES.ffa.name, '', '#fff3c4')}<tbody>${rows(table)}</tbody></table>`;
  const order = game.me?.team === 1 ? [1, 0] : [0, 1];
  return order.map((t) => `<table>${head(TEAMS[t].name, ` ${m.scores[t]}`, TEAMS[t].css)}<tbody>${rows(table.filter((f) => f.team === t))}</tbody></table>`).join('');
}
export { uavActive };
