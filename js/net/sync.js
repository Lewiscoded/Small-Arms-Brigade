/**
 * Keeps an online match in step.
 *
 * - Each player's game moves their own soldier and decides what their bullets hit.
 * - The host owns everything else: health, kills, score, spawns, bots, explosions and the mode's rules.
 * - Gameplay code announces things with emit(). On the host, the listeners below pass those on to everyone.
 *   Clients change their copy of the match to fit and emit the same event, so effects, sounds and the HUD
 *   work without knowing the match is online.
 *
 * Nothing that arrives is trusted: numbers are checked, and names are looked up or escaped, never used as HTML.
 */
import { V3, clamp, emit, on } from '../core/util.js';
import { game } from '../core/state.js';
import { explode, hurt, isEnemy } from '../game/combat.js';
import { createFighter, spawnFighter } from '../game/fighter.js';
import { MODES, finish, removeFighter } from '../game/match.js';
import { addMine, launchGrenade, launchMarble, launchShot, launchSmoke, mineWentOff } from '../game/projectiles.js';
import { useMap } from '../world/maps/index.js';
import { applyStreak, carPose, setCars, useStreak } from '../game/streaks.js';
import { GUN_COLORS, MELEE, STREAKS, WEAPONS, cleanKit } from '../game/weapons.js';
import { packPose, pushPose } from './proxy.js';

let sendAll = () => {}, // host: (message, exceptPlayerId)
  sendTo = () => {}, // host: (playerId, message)
  sendHost = () => {}; // client: (message)
export const wire = (fns) => ({ sendAll, sendTo, sendHost } = fns);

const host = () => game.net === 'host' && game.match;
const client = () => game.net === 'client' && game.match;
const round = (v) => Math.round(v * 100) / 100;
const arr = (v) => [round(v.x), round(v.y), round(v.z)];
const vec = (a) => (Array.isArray(a) && a.length >= 3 && a.slice(0, 3).every(Number.isFinite) ? new V3(a[0], a[1], a[2]) : null);
const byId = (id) => game.fighters.find((f) => f.id === id);
export const fighterOf = (owner) => game.fighters.find((f) => f.owner === owner);
/** Weapon names travel as ids. Anything that isn't a gun goes by its position in this list. */
const OTHER = ['Plastic knife', 'Popper grenade', 'Marble strike', 'RC car bomb', 'Broken toy', 'Toothbrush shank', 'Ruler sword', 'Snap mine'];
const nameToId = (name) => Object.keys(WEAPONS).find((k) => WEAPONS[k].name === name) ?? OTHER.indexOf(name);
const idToName = (id) => WEAPONS[id]?.name ?? OTHER[id] ?? 'Something';

/* ---------- describing a whole match ---------- */
const define = (f) => ({
  id: f.id, name: f.name, team: f.team, isBot: f.isBot, owner: f.owner, gun: f.gun, side: f.side, melee: f.melee, equip: f.equip, gunColor: f.gunColor, color: f.color, broken: f.broken, maxHp: f.maxHp,
  stats: [f.kills, f.deaths, f.assists, f.score],
});
export const fighterList = () => game.fighters.map(define);
export function matchState() {
  const { info, over, ...m } = game.match;
  return { ...m, time: game.time, fighters: fighterList() };
}

/** Client: build the host's match. */
export function loadMatch(s) {
  const info = MODES[s.mode] ? MODES[s.mode] : MODES.tdm;
  game.time = Number(s.time) || 0;
  const { fighters, time, ...m } = s;
  useMap(typeof s.map === 'string' ? s.map : 'bedroom');
  game.match = { ...m, info, over: null };
  game.spectating = false;
  setFighters(fighters);
  emit('matchStart', game.match);
}

export function setFighters(list) {
  const ids = new Set(list.map((d) => d.id));
  for (const f of [...game.fighters]) if (!ids.has(f.id)) removeFighter(f);
  for (const d of list) {
    let f = byId(d.id);
    if (!f) {
      f = createFighter({
        ...d, name: String(d.name).slice(0, 16), color: Number(d.color) || 0, team: d.team | 0,
        gun: WEAPONS[d.gun] ? d.gun : 'ar', ...cleanKit(d), gunColor: GUN_COLORS[d.gunColor] ? d.gunColor : 'team',
      });
      [f.kills, f.deaths, f.assists, f.score] = (d.stats || []).map(Number);
      game.fighters.push(f);
    }
    Object.assign(f, { name: String(d.name).slice(0, 16), isBot: !!d.isBot, owner: d.owner, remote: d.owner !== game.myId });
    if (!f.remote) game.me = f;
  }
}

/* ---------- 20 updates a second ---------- */
let wait = 0, ticks = 0;
export function syncTick(dt) {
  if (!game.match || game.net === 'off') return;
  wait += dt;
  if (wait < 0.05) return;
  wait = Math.min(wait - 0.05, 0.05);
  ticks++;
  if (client()) {
    const car = carPose();
    if (game.me?.alive) sendHost({ t: 'pose', time: round(game.time), p: packPose(game.me), ...(car && { car }) });
    return;
  }
  const m = game.match;
  const snap = { t: 'snap', time: Math.round(game.time * 1000) / 1000, p: game.fighters.filter((f) => f.alive).map(packPose) };
  const cars = game.fighters.filter((f) => f.car).map((f) => [f.id, ...f.car]);
  const mine = carPose();
  if (mine && game.me) cars.push([game.me.id, ...mine]);
  setCars(game.fighters.filter((f) => f.car && f.remote).map((f) => [f.id, ...f.car]));
  if (cars.length) snap.cars = cars;
  if (ticks % 6 === 0) {
    snap.scores = m.scores;
    snap.table = game.fighters.filter((f) => !f.broken).map((f) => [f.id, f.kills, f.deaths, f.assists, f.score]);
    if (m.flags) snap.flags = m.flags.map((f) => [f.owner, round(f.prog), f.fought ? 1 : 0]);
    if (m.info.coop) snap.wave = [m.wave, m.left ?? 0, m.nextWaveAt];
  }
  sendAll(snap);
}

function readSnap(s) {
  const drift = s.time - game.time;
  if (!Number.isFinite(drift)) return;
  game.time = Math.abs(drift) > 0.3 ? s.time : game.time + drift * 0.08;
  for (const p of s.p) {
    const f = byId(p[0]);
    if (!f) continue;
    // joined halfway through: bring soldiers in where they stand
    if (!f.alive && f.spawns < p[9] && f.remote) {
      spawnFighter(f, new V3(p[1], p[2], p[3]), p[4], game.time);
      f.spawns = p[9];
    }
    if (p[9] === f.spawns) f.hp = p[8];
    if (f.remote) pushPose(f, s.time, p);
  }
  setCars(s.cars || []);
  const m = game.match;
  if (s.scores) m.scores = s.scores.map(Number);
  for (const [id, k, d, a, score] of s.table || []) {
    const f = byId(id);
    if (f) Object.assign(f, { kills: +k, deaths: +d, assists: +a, score: +score });
  }
  if (s.flags && m.flags) s.flags.forEach(([owner, prog, fought], i) => Object.assign(m.flags[i] ?? {}, { owner: +owner, prog: +prog, fought: !!fought }));
  if (s.wave) [m.wave, m.left, m.nextWaveAt] = s.wave.map(Number);
}

/* ---------- host: pass on what happens ---------- */
const packShot = ({ f, id, ends }) => ({ t: 'shot', f: f.id, id, ends: ends.map((e) => [...arr(e.point), e.fighter ? e.fighter.id : 0, ...(e.normal ? arr(e.normal) : [])]) });
function readShot(m, f) {
  if (!f || !WEAPONS[m.id] || !Array.isArray(m.ends)) return;
  const ends = m.ends.slice(0, 12).map((e) => ({ point: vec(e), fighter: e[3] ? byId(e[3]) : null, normal: vec(e.slice(4)) })).filter((e) => e.point);
  f.pingAt = game.time;
  emit('shot', { f, id: m.id, ends });
}

on('spawn', (f) => host() && sendAll({ t: 'spawn', f: f.id, at: arr(f.pos), yaw: f.yaw, gun: f.gun, kit: [f.side, f.melee, f.equip], color: f.gunColor, n: f.spawns, maxHp: f.maxHp }));
on('shot', (e) => {
  if (host()) sendAll(packShot(e), e.f.owner);
  else if (client() && e.f === game.me) sendHost(packShot(e));
});
on('melee', ({ f }) => {
  if (host()) sendAll({ t: 'melee', f: f.id }, f.owner);
  else if (client() && f === game.me) sendHost({ t: 'melee' });
});
const OWN = new Set(['grenade', 'shot', 'smoke', 'mine']); // things a player's own game already made
on('launch', ({ kind, id, owner, pos, vel, look }) => {
  const msg = { t: 'launch', kind, id, f: owner.id, pos: arr(pos), vel: arr(vel), look };
  if (host()) sendAll(msg, OWN.has(kind) ? owner.owner : undefined);
  else if (client() && owner === game.me) sendHost(msg);
});
on('hurt', ({ target, by, amount, head, from, blast, killed, soak }) => {
  if (!host()) return;
  const msg = { t: 'hurt', f: target.id, by: by.id, amount: Math.round(amount), head: !!head, from: from ? arr(from) : null, soak: !!soak };
  if (target.owner && target.remote) sendTo(target.owner, msg);
  // gun hits were already shown by the shooter's own game; blasts are news to them
  if (by.owner && by.remote && by !== target && blast && !killed) sendTo(by.owner, msg);
});
on('kill', ({ target, by, weapon, head, from }) => host() && sendAll({ t: 'kill', f: target.id, by: by.id, w: nameToId(weapon), head: !!head, from: from ? arr(from) : null, back: target.respawnAt }));
on('score', ({ f, points, label }) => host() && f.owner && f.remote && sendTo(f.owner, { t: 'score', points, label, life: f.life }));
on('streakReady', ({ f, streak }) => host() && f.owner && f.remote && sendTo(f.owner, { t: 'ready', id: streak.id, n: f.streaks[streak.id] }));
on('streakUsed', ({ f, id }) => host() && sendAll({ t: 'streak', f: f.id, id }, id === 'rc' ? f.owner : undefined));
on('mineSnap', (owner) => host() && sendAll({ t: 'mine', f: owner.id }));
on('matchOver', () => host() && sendAll({ t: 'over', scores: game.match.scores, table: game.fighters.map((f) => [f.id, f.kills, f.deaths, f.assists, f.score]), wave: game.match.wave }));
for (const name of ['flagTaken', 'flagLost', 'waveStart', 'waveDone']) on(name, (data) => host() && sendAll({ t: 'event', name, data }));

/* ---------- client: ask the host ---------- */
on('askHit', ({ target, amount, weapon, head, from, soak }) => client() && sendHost({ t: 'hit', f: target.id, amount: Math.round(amount), w: nameToId(weapon), head: !!head, from: arr(from), soak: !!soak }));
on('askStreak', ({ id, target }) => client() && sendHost({ t: 'streak', id, at: target ? arr(target) : null }));
on('carBoom', ({ owner, point }) => {
  if (client() && owner === game.me) sendHost({ t: 'carBoom', at: arr(point) });
  else if (host()) sendAll({ t: 'carBoom', f: owner.id, at: arr(point) }, owner.owner);
});

/* ---------- reading messages ---------- */

/** Host: something from a player. */
export function fromPlayer(owner, m) {
  const f = fighterOf(owner);
  if (!host() || !f || game.match.over) return;
  switch (m.t) {
    case 'pose':
      if (f.alive && Array.isArray(m.p) && Number.isFinite(m.time)) pushPose(f, m.time, m.p);
      f.car = Array.isArray(m.car) && m.car.length === 4 && m.car.every(Number.isFinite) ? m.car : null;
      return;
    case 'shot': return readShot(m, f);
    case 'melee':
      f.meleeing = (MELEE[f.melee] ?? MELEE.knife).time;
      f.slash = true;
      return emit('melee', { f, hit: null });
    case 'hit': {
      const target = byId(m.f), from = vec(m.from);
      const recently = f.alive || game.time - (f.respawnAt - 3) < 0.4; // trades count
      if (!target || !from || !recently || !isEnemy(f, target) || !Number.isFinite(m.amount)) return;
      return hurt(target, clamp(m.amount, 0, 260), f, { weapon: idToName(m.w), head: !!m.head, from, soak: !!m.soak && f.weapons.some((s) => WEAPONS[s.id].stream) });
    }
    case 'launch': {
      const pos = vec(m.pos), vel = vec(m.vel);
      if (!pos || !vel || !f.alive || pos.distanceTo(f.pos) > 8) return;
      if (m.kind === 'shot') {
        const w = WEAPONS[m.id];
        if (!w?.proj || !f.weapons.some((s) => s.id === m.id) || game.time - (f.launchedAt ?? -9) < (60 / w.rpm) * 0.6) return;
        f.launchedAt = game.time;
        return launchShot(f, m.id, pos, vel.clampLength(0, w.proj.speed * 1.1));
      }
      if (f.grenades < 1 || !['grenade', 'smoke', 'mine'].includes(m.kind) || m.kind !== f.equip) return;
      f.grenades--;
      if (m.kind === 'mine') return addMine(f, pos);
      return (m.kind === 'smoke' ? launchSmoke : launchGrenade)(f, pos, vel.clampLength(0, 35));
    }
    case 'streak': {
      if (!STREAKS.some((s) => s.id === m.id) || !f.streaks[m.id]) return;
      if (m.id === 'rc') {
        f.streaks.rc--;
        f.carArmed = true;
        return emit('streakUsed', { f, id: 'rc' });
      }
      return useStreak(f, m.id, vec(m.at));
    }
    case 'carBoom': {
      const at = vec(m.at);
      if (!at || !f.carArmed) return;
      f.carArmed = false;
      f.car = null;
      emit('carBoom', { owner: f, point: at });
      return explode(at, 6.5, 210, f, 'RC car bomb');
    }
  }
}

/** Client: something from the host. */
export function fromHost(m) {
  if (!client()) return;
  const f = byId(m.f);
  switch (m.t) {
    case 'snap': return readSnap(m);
    case 'fighters': return setFighters(m.list);
    case 'spawn': {
      const at = vec(m.at);
      if (!f || !at) return;
      f.gun = WEAPONS[m.gun] ? m.gun : 'ar';
      if (Array.isArray(m.kit)) Object.assign(f, cleanKit({ side: m.kit[0], melee: m.kit[1], equip: m.kit[2] }));
      f.gunColor = GUN_COLORS[m.color] ? m.color : 'team';
      f.maxHp = +m.maxHp || 100;
      spawnFighter(f, at, +m.yaw || 0, game.time);
      f.spawns = m.n;
      return;
    }
    case 'shot': return readShot(m, f);
    case 'melee':
      if (f) Object.assign(f, { meleeing: (MELEE[f.melee] ?? MELEE.knife).time, slash: true });
      return f && emit('melee', { f, hit: null });
    case 'launch': {
      const pos = vec(m.pos), vel = vec(m.vel);
      if (!f || !pos || !vel) return;
      if (m.kind === 'marble') return launchMarble(f, pos, vel, m.look | 0);
      if (m.kind === 'shot') return launchShot(f, m.id, pos, vel);
      if (m.kind === 'smoke') return launchSmoke(f, pos, vel);
      if (m.kind === 'mine') return addMine(f, pos);
      return launchGrenade(f, pos, vel);
    }
    case 'mine': {
      if (f) mineWentOff(f);
      return;
    }
    case 'hurt': {
      const by = byId(m.by);
      if (!f || !by) return;
      f.hurtAt = game.time;
      if (m.soak) f.soaked = 1.3;
      return emit('hurt', { target: f, by, amount: +m.amount, head: !!m.head, from: vec(m.from), killed: false });
    }
    case 'kill': {
      const by = byId(m.by);
      if (!f || !by) return;
      f.alive = false;
      f.hp = 0;
      f.deaths++;
      f.respawnAt = +m.back;
      if (by !== f) by.kills++;
      const info = { target: f, by, weapon: idToName(m.w), head: !!m.head, from: vec(m.from) };
      if (by === game.me && by !== f) emit('hurt', { ...info, amount: 0, killed: true }); // the kill marker
      return emit('kill', info);
    }
    case 'score':
      if (!game.me) return;
      game.me.life = +m.life;
      game.me.cash += +m.points;
      return emit('score', { f: game.me, points: +m.points, label: String(m.label) });
    case 'ready': {
      const streak = STREAKS.find((s) => s.id === m.id);
      if (!streak || !game.me) return;
      game.me.streaks[m.id] = +m.n;
      return emit('streakReady', { f: game.me, streak });
    }
    case 'streak':
      if (!f || !STREAKS.some((s) => s.id === m.id)) return;
      applyStreak(f, m.id);
      return emit('streakUsed', { f, id: m.id });
    case 'carBoom': {
      const point = vec(m.at);
      return point && emit('boom', { point, radius: 6.5 });
    }
    case 'event':
      if (['flagTaken', 'flagLost', 'waveStart', 'waveDone'].includes(m.name)) {
        if (m.name === 'waveStart') game.match.wave = +m.data.wave;
        emit(m.name, m.data);
      }
      return;
    case 'over':
      readSnap({ time: game.time, p: [], scores: m.scores, table: m.table });
      if (m.wave) game.match.wave = +m.wave;
      return finish();
  }
}
