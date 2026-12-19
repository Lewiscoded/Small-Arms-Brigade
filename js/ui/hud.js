/**
 * Everything on screen during a match. It only listens to events and reads the game state.
 */
import { $, V3, angleDiff, clamp, escapeHtml, on } from '../core/util.js';
import { game } from '../core/state.js';
import { STREAKS, WEAPONS } from '../game/weapons.js';
import { isEnemy, rayFighter } from '../game/combat.js';
import { aimDir, eyePos } from '../game/fighter.js';
import { MODES, standings, TEAMS } from '../game/match.js';
import { rc, uavActive } from '../game/streaks.js';
import { canSee, rayWorld } from '../world/collision.js';
import { camera } from '../render/renderer.js';
import { watched } from '../render/view.js';
import { uiCount } from '../audio/sfx.js';
import { drawMinimap } from './minimap.js';
import { scoreboardHeld } from './input.js';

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

const tags = Array.from({ length: 12 }, () => {
  const el = document.createElement('div');
  el.className = 'tag';
  $('tags').append(el);
  return el;
});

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

on('kill', ({ target, by, weapon, head }) => {
  const row = document.createElement('div');
  const name = (f) => `<b class="${side(f)}" style="--c:${cssColor(f)}">${escapeHtml(f.name)}</b>`;
  row.innerHTML = by === target ? `${name(target)} <span>popped themselves</span>` : `${name(by)} <span>${weapon}${head ? ' <em>headshot</em>' : ''}</span> ${name(target)}`;
  $('feed').prepend(row);
  while ($('feed').children.length > 5) $('feed').lastChild.remove();
  setTimeout(() => row.remove(), 6000);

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
    set('deathText', by === target ? 'You popped yourself' : `Snapped by <b style="color:${cssColor(by)}">${escapeHtml(by.name)}</b><small>${weapon}</small>`);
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
  el.innerHTML = `<b>+${points}</b> ${label}`;
  $('points').append(el);
  setTimeout(() => el.remove(), 1700);
});
let hurtLevel = 0;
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
  const left = Math.max(0, Math.ceil(m.endsAt - Math.max(game.time, m.startsAt)));
  set('clock', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  if (m.info.teams) {
    const mine = me ? me.team : 0;
    set('scoreMine', m.scores[mine]);
    set('scoreTheirs', m.scores[1 - mine]);
    $('scoreMine').style.setProperty('--c', TEAMS[mine].css);
    $('scoreTheirs').style.setProperty('--c', TEAMS[1 - mine].css);
  } else {
    const table = standings();
    set('scoreMine', me ? me.kills : table[0].kills);
    set('scoreTheirs', table.find((f) => f !== (me || table[0])).kills);
    $('scoreMine').style.setProperty('--c', '#fff3c4');
    $('scoreTheirs').style.setProperty('--c', '#ff8a76');
  }
  set('limit', `${m.info.short} to ${m.limit}`);

  // 3, 2, 1
  const count = Math.ceil(m.startsAt - game.time);
  show('countdown', count > 0);
  if (count > 0) set('countdown', `<b>${count}</b><span>${m.info.name}</span><small>${m.info.teams ? (me ? `You're ${TEAMS[me.team].name}. ` : '') + `First to ${m.limit} kills` : `First to ${m.limit} kills. Everyone's an enemy`}</small>`);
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
  if (!me.alive) set('respawn', `Back in ${Math.max(0, me.respawnAt - game.time).toFixed(1)}`);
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
  set('nades', `<kbd>G</kbd> Popper ${me.grenades ? '●' : '○'}`);
  show('reloadHint', alive && me.reloading <= 0 && slot.ammo <= w.mag * 0.2 && !rc);
  set('reloadHint', slot.reserve || slot.ammo ? (slot.reserve ? 'Press R to reload' : 'Low ammo') : 'Out of ammo, press Q');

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
  show('cross', alive && !rc && me.ads < 0.5 && !me.sprinting);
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
    const name = !pal || dist < 22 || !me ? f.name : '';
    if (el.dataset.v !== name) { el.dataset.v = name; el.textContent = name; }
  }
  for (; i < tags.length; i++) tags[i].style.display = 'none';
}

export function boardHtml() {
  const m = game.match;
  const rows = (list) => list.map((f) => `<tr class="${f === game.me ? 'you' : ''}"><td style="--c:${cssColor(f)}">${escapeHtml(f.name)}</td><td>${f.score}</td><td>${f.kills}</td><td>${f.deaths}</td><td>${f.assists}</td></tr>`).join('');
  const head = (name, score, css) => `<thead><tr><th style="color:${css}">${name}${score}</th><th>Score</th><th>Kills</th><th>Deaths</th><th>Assists</th></tr></thead>`;
  const table = standings();
  if (!m.info.teams) return `<table>${head(MODES.ffa.name, '', '#fff3c4')}<tbody>${rows(table)}</tbody></table>`;
  const order = game.me?.team === 1 ? [1, 0] : [0, 1];
  return order.map((t) => `<table>${head(TEAMS[t].name, ` ${m.scores[t]}`, TEAMS[t].css)}<tbody>${rows(table.filter((f) => f.team === t))}</tbody></table>`).join('');
}
export { uavActive };
