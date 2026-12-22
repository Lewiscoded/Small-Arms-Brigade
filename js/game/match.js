/**
 * A match: modes, teams, spawning, score, the clock, and what you earn at the end.
 *
 * Offline, and on the host of an online match, everything here runs for real. A client only moves its own
 * soldier and plays back what the host sends (see net/sync.js), so anything that decides something is
 * skipped when game.net is 'client'.
 */
import { V3, emit, on, pick, rand } from '../core/util.js';
import { game, levelInfo, persist, save } from '../core/state.js';
import { canSee } from '../world/collision.js';
import { nearestNode } from '../world/nav.js';
import { BOT_NAMES, thinkBot } from './bots.js';
import { createFighter, spawnFighter, stepFighter } from './fighter.js';
import { isEnemy } from './combat.js';
import { addBrokenToys, setupMode, stepMode, thinkBrokenToy } from './modes.js';
import { pickMap, useMap } from '../world/maps/index.js';
import { clearProjectiles, updateProjectiles } from './projectiles.js';
import { updatePickups } from './pickups.js';
import { clearStreaks, rc, updateStreaks } from './streaks.js';
import { GUN_COLORS, MELEE, PRIMARIES, WEAPONS, cleanKit } from './weapons.js';
import { stepProxy } from '../net/proxy.js';

/** size is per side in team modes, and the total in Free-for-All and Broken Toys. */
export const MODES = {
  tdm: { name: 'Team Deathmatch', short: 'TDM', teams: true, size: 6, sizes: [1, 2, 4, 6], limit: 75, limits: [25, 50, 75, 100], unit: 'kills', blurb: '6v6, first to 75 kills' },
  ffa: { name: 'Free-for-All', short: 'FFA', teams: false, size: 8, sizes: [2, 4, 8, 12], limit: 20, limits: [10, 20, 30, 50], unit: 'kills', blurb: '8 soldiers, first to 20' },
  dom: { name: 'Domination', short: 'DOM', teams: true, size: 6, sizes: [1, 2, 4, 6], limit: 150, limits: [75, 150, 200], unit: 'points', blurb: '6v6, hold three flags' },
  waves: { name: 'Broken Toys', short: 'Wave', teams: true, coop: true, size: 4, sizes: [1, 2, 3, 4], limit: 0, limits: [], unit: '', blurb: 'Co-op, survive the night' },
};
export const TEAMS = [
  { name: 'Green', color: 0x4d8f35, css: '#7ec95f' },
  { name: 'Tan', color: 0xcf9f58, css: '#eec27a' },
];
const FFA_COLORS = [0x4d8f35, 0xcf9f58, 0x7d868f, 0x2f6fc2, 0xc8342a, 0xe9b824, 0xe36f1e, 0x7d48b8, 0x2aa198, 0xd65c9a, 0x5a4636, 0xe8e2d2];

let map = null;
export const setMap = (m) => (map = m);
export const getMap = () => map;

/** How many soldiers a room holds. */
export const capacity = (o) => (MODES[o.mode].teams && !MODES[o.mode].coop ? o.size * 2 : o.size);

/** The gun you bring: locked guns only work in custom games. */
export const myGun = (custom) => (custom || WEAPONS[save.gun].level <= levelInfo().level ? save.gun : 'ar');
export const myKit = (custom) => cleanKit(save, custom ? 99 : levelInfo().level);

/* ---------- starting ---------- */

/**
 * opts: { mode, skill, size, limit, minutes, bots, custom, spectate, players }
 * players: [{ owner, name, team, gun, gunColor }] for an online match. Offline it's just you.
 */
export function startMatch(opts) {
  endMatch();
  const mapId = pickMap(opts.map); // 'random' or anything unknown picks one
  useMap(mapId);
  const mode = MODES[opts.mode];
  const players = opts.players ?? (opts.spectate ? [] : [{ owner: game.myId, name: save.name, team: null, gun: myGun(opts.custom), ...myKit(opts.custom), gunColor: save.color }]);
  game.match = {
    mode: opts.mode, info: mode, skill: opts.skill, size: opts.size, minutes: opts.minutes, bots: opts.bots !== false, custom: !!opts.custom,
    limit: opts.limit ?? mode.limit,
    startsAt: game.time + 3, endsAt: mode.coop ? 1e9 : game.time + 3 + opts.minutes * 60,
    scores: [0, 0], over: null, firstBlood: false, map: mapId,
  };
  game.spectating = !!opts.spectate;
  setupMode(game.match);
  for (const p of players) addSoldier(p);
  if (game.match.bots) while (game.fighters.length < capacity(opts)) addSoldier(null);
  if (mode.coop) addBrokenToys(createFighter, players.length);
  for (const f of game.fighters) if (!f.broken) respawn(f, true);
  emit('matchStart', game.match);
}

/** Adds a player, or a bot when p is null. */
function addSoldier(p) {
  const m = game.match, mode = m.info;
  const side = (t) => game.fighters.filter((f) => f.team === t && !f.broken);
  let team;
  if (!mode.teams) team = game.fighters.reduce((n, f) => Math.max(n, f.team + 1), 0);
  else if (mode.coop) team = 0;
  else {
    const count = (t) => (p ? side(t).filter((f) => !f.isBot).length : side(t).length);
    team = p && (p.team === 0 || p.team === 1) && side(p.team).length < m.size ? p.team : count(1) < count(0) ? 1 : 0;
    if (side(team).length >= m.size) team = 1 - team;
  }
  const used = new Set(game.fighters.map((f) => f.name)),
    colors = new Set(game.fighters.map((f) => f.color));
  const f = createFighter({
    name: p ? p.name : pick(BOT_NAMES.filter((n) => !used.has(n))),
    team, isBot: !p, owner: p ? p.owner : null, skill: m.skill,
    gun: p ? p.gun : pick([...PRIMARIES, 'ar', 'smg']),
    ...(p ? cleanKit(p) : { side: pick(['pistol', 'pistol', 'revolver', 'slingshot']), melee: pick(Object.keys(MELEE)), equip: 'grenade' }),
    color: mode.teams ? TEAMS[team].color : FFA_COLORS.find((c) => !colors.has(c)) ?? pick(FFA_COLORS),
    gunColor: p ? p.gunColor : Math.random() < 0.3 ? pick(Object.keys(GUN_COLORS)) : 'team',
  });
  f.remote = !!p && p.owner !== game.myId;
  game.fighters.push(f);
  if (p && !f.remote) game.me = f;
  return f;
}

/** Someone joined a match that's already going: they take a bot's place. Returns null if there's no room. */
export function joinMatch(p) {
  const m = game.match;
  const soldiers = game.fighters.filter((f) => !f.broken);
  if (soldiers.length >= capacity(m)) {
    const humans = (t) => soldiers.filter((f) => f.team === t && !f.isBot).length;
    const bots = soldiers.filter((f) => f.isBot).sort((a, b) => humans(a.team) - humans(b.team) || a.score - b.score);
    if (!bots.length) return null;
    if (m.info.teams) p = { ...p, team: bots[0].team };
    removeFighter(bots[0]);
  }
  const f = addSoldier(p);
  f.respawnAt = game.time + 0.5;
  return f;
}

/** A player left: a bot takes over their soldier, or it goes away if bots are off. */
export function playerLeft(f) {
  if (!game.match.bots && !game.match.info.coop) return removeFighter(f);
  const used = new Set(game.fighters.map((o) => o.name));
  Object.assign(f, { isBot: true, owner: null, remote: false, name: pick(BOT_NAMES.filter((n) => !used.has(n))), skill: game.match.skill });
  return f;
}

export function removeFighter(f) {
  emit('gone', f);
  game.fighters = game.fighters.filter((o) => o !== f);
}

export function endMatch() {
  clearProjectiles();
  clearStreaks();
  emit('clear');
  game.fighters = [];
  game.me = null;
  game.match = null;
  game.spectating = false;
}

/* ---------- spawning ---------- */
const eye = new V3(), other = new V3();

export function respawn(f, opening = false) {
  const m = game.match;
  let spot;
  if (opening && m.info.teams) {
    const base = map.bases[f.team];
    for (let tries = 0; tries < 20; tries++) {
      const n = nearestNode(new V3(rand(...base.x), 0, rand(...base.z)));
      spot = new V3(n.x, n.y, n.z);
      if (game.fighters.every((o) => !o.alive || o.pos.distanceTo(spot) > 1.6)) break;
    }
  } else {
    let best = -Infinity;
    for (const s of map.spawns) {
      if (f.broken && s[1] > 1) continue; // broken toys crawl in along the floor
      const n = nearestNode(new V3(...s));
      const p = new V3(n.x, n.y, n.z);
      let score = Math.random() * (f.broken ? 22 : 6);
      for (const o of game.fighters) {
        if (!o.alive || o === f) continue;
        const d = o.pos.distanceTo(p);
        if (d < 1.5) score -= 100;
        if (isEnemy(f, o)) {
          score -= Math.max(0, (f.broken ? 16 : 26) - d) * 1.6;
          eye.set(p.x, p.y + 1.5, p.z);
          other.set(o.pos.x, o.pos.y + 1.5, o.pos.z);
          if (d < 45 && canSee(eye, other)) score -= 16;
        } else if (!f.broken) score += Math.max(0, 22 - d) * 0.25;
      }
      if (score > best) { best = score; spot = p; }
    }
  }
  if (f === game.me) {
    f.gun = myGun(m.custom); // changed your loadout? it's ready when you come back
    Object.assign(f, myKit(m.custom));
    f.gunColor = save.color;
  }
  spawnFighter(f, spot, Math.atan2(spot.x, spot.z), game.time); // face the middle of the room
}

/* ---------- every step ---------- */
export function stepMatch(dt) {
  const m = game.match;
  const client = game.net === 'client';
  game.time += dt;
  const frozen = game.time < m.startsAt;
  for (const f of game.fighters) {
    if (!f.alive) {
      if (!client && game.time > f.respawnAt && !m.over && !f.broken) respawn(f);
      continue;
    }
    if (f.remote) {
      stepProxy(f, dt);
      continue;
    }
    if (f.broken) thinkBrokenToy(f, dt);
    else if (f.isBot) thinkBot(f, dt);
    if (frozen || m.over) {
      const c = f.cmd;
      c.x = c.z = 0;
      c.jump = c.fire = c.firePressed = c.grenade = c.melee = c.crouchPressed = false;
    } else if (rc?.owner === f) {
      Object.assign(f.cmd, { x: 0, z: 0, jump: false, fire: false, firePressed: false, ads: false, grenade: false, melee: false });
    }
    stepFighter(f, dt, game.time);
  }
  updateProjectiles(dt);
  updateStreaks(dt);
  updatePickups(dt);
  if (client || m.over) return;
  if (!frozen && stepMode(m, dt)) return finish();
  if (game.time > m.endsAt) finish();
}

on('kill', ({ target, by }) => {
  const m = game.match;
  if (game.net === 'client' || !m || m.over || by === target) return;
  if (m.mode === 'tdm') {
    m.scores[by.team]++;
    if (m.scores[by.team] >= m.limit) finish();
  } else if (m.mode === 'ffa' && by.kills >= m.limit) finish();
});

export const standings = () =>
  game.fighters.filter((f) => !f.broken).sort((x, y) => y.kills - x.kills || y.score - x.score || x.deaths - y.deaths);

/** Ends the match and works out how you did. Clients call this when the host says it's over. */
export function finish() {
  const m = game.match, me = game.me;
  if (m.over) return;
  let result;
  if (m.info.coop) {
    const n = Math.max(0, m.wave - 1);
    result = { title: `Wave ${m.wave}`, won: null, line: n ? `You held the bedroom for ${n} ${n === 1 ? 'wave' : 'waves'}` : 'The broken toys got you on the first night' };
  } else if (m.info.teams) {
    const [g, t] = m.scores;
    const winner = g === t ? -1 : g > t ? 0 : 1;
    const title = winner < 0 ? 'Draw' : me ? (winner === me.team ? 'Victory' : 'Defeat') : `${TEAMS[winner].name} wins`;
    result = { title, won: me && winner === me.team, line: `Green ${g}, Tan ${t}` };
  } else {
    const table = standings();
    const place = me ? table.indexOf(me) + 1 : 0;
    result = { title: place === 1 ? 'Victory' : me ? `You placed ${place} of ${table.length}` : `${table[0].name} wins`, won: place === 1, line: `${table[0].name} got ${table[0].kills}` };
  }
  if (me && !m.custom) {
    const before = levelInfo();
    result.xp = [
      ['Match score', me.score],
      ...(m.info.coop ? [['Waves survived', Math.max(0, m.wave - 1) * 150]] : [['Finished the match', 200]]),
      ...(result.won ? [['Win bonus', 500]] : []),
    ];
    save.xp += result.xp.reduce((sum, [, n]) => sum + n, 0);
    persist();
    result.before = before;
    result.after = levelInfo();
    const fresh = (l) => l.level > before.level && l.level <= result.after.level;
    result.unlocks = [...Object.values(WEAPONS).filter(fresh).map((w) => w.name), ...Object.values(GUN_COLORS).filter(fresh).map((c) => `${c.name} plastic`)];
  }
  m.over = { ...result, at: game.time };
  emit('matchOver', m.over);
}
