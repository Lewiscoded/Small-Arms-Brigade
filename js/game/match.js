/**
 * A match: modes, teams, spawning, score, the clock, and what you earn at the end.
 */
import { V3, emit, on, pick, rand } from '../core/util.js';
import { game, levelInfo, persist, save } from '../core/state.js';
import { canSee } from '../world/collision.js';
import { nearestNode } from '../world/nav.js';
import { BOT_NAMES, thinkBot } from './bots.js';
import { createFighter, spawnFighter, stepFighter } from './fighter.js';
import { isEnemy } from './combat.js';
import { clearProjectiles, updateProjectiles } from './projectiles.js';
import { clearStreaks, rc, updateStreaks } from './streaks.js';
import { GUN_COLORS, PRIMARIES, WEAPONS } from './weapons.js';

export const MODES = {
  tdm: { name: 'Team Deathmatch', short: 'TDM', teams: true, limit: 75, limits: [25, 50, 75, 100] },
  ffa: { name: 'Free-for-All', short: 'FFA', teams: false, limit: 20, limits: [10, 20, 30, 50] },
};
export const TEAMS = [
  { name: 'Green', color: 0x4d8f35, css: '#7ec95f' },
  { name: 'Tan', color: 0xcf9f58, css: '#eec27a' },
];
const FFA_COLORS = [0x4d8f35, 0xcf9f58, 0x7d868f, 0x2f6fc2, 0xc8342a, 0xe9b824, 0xe36f1e, 0x7d48b8];

let map = null;
export const setMap = (m) => (map = m);

/** opts: { mode, skill, size (per side, or total in FFA), limit, minutes, custom, spectate } */
export function startMatch(opts) {
  endMatch();
  const mode = MODES[opts.mode];
  const total = mode.teams ? opts.size * 2 : opts.size;
  game.match = {
    ...opts, mode: opts.mode, info: mode, limit: opts.limit ?? mode.limit,
    startsAt: game.time + 3, endsAt: game.time + 3 + opts.minutes * 60,
    scores: [0, 0], over: null, firstBlood: false,
  };
  game.spectating = !!opts.spectate;
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  const level = levelInfo().level;
  for (let i = 0; i < total; i++) {
    const isMe = i === 0 && !opts.spectate;
    const team = mode.teams ? i % 2 : i;
    const gun = isMe ? save.gun : pick([...PRIMARIES, 'ar', 'smg']);
    const f = createFighter({
      name: isMe ? save.name : names[i % names.length],
      team, isBot: !isMe, skill: opts.skill,
      gun: isMe && !opts.custom && WEAPONS[gun].level > level ? 'ar' : gun,
      color: mode.teams ? TEAMS[team].color : FFA_COLORS[i % FFA_COLORS.length],
      gunColor: isMe ? save.color : Math.random() < 0.3 ? pick(Object.keys(GUN_COLORS)) : 'team',
    });
    game.fighters.push(f);
    if (isMe) game.me = f;
  }
  for (const f of game.fighters) respawn(f, true);
  emit('matchStart', game.match);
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

function respawn(f, opening = false) {
  let spot;
  if (opening && game.match.info.teams) {
    const base = map.bases[f.team];
    for (let tries = 0; tries < 20; tries++) {
      const n = nearestNode(new V3(rand(...base.x), 0, rand(...base.z)));
      spot = new V3(n.x, n.y, n.z);
      if (game.fighters.every((o) => !o.alive || o.pos.distanceTo(spot) > 1.6)) break;
    }
  } else {
    let best = -Infinity;
    for (const s of map.spawns) {
      const n = nearestNode(new V3(...s));
      const p = new V3(n.x, n.y, n.z);
      let score = Math.random() * 6;
      for (const o of game.fighters) {
        if (!o.alive || o === f) continue;
        const d = o.pos.distanceTo(p);
        if (d < 1.5) score -= 100;
        if (isEnemy(f, o)) {
          score -= Math.max(0, 26 - d) * 1.6;
          eye.set(p.x, p.y + 1.5, p.z);
          other.set(o.pos.x, o.pos.y + 1.5, o.pos.z);
          if (d < 45 && canSee(eye, other)) score -= 16;
        } else score += Math.max(0, 22 - d) * 0.25;
      }
      if (score > best) { best = score; spot = p; }
    }
  }
  spawnFighter(f, spot, Math.atan2(spot.x, spot.z), game.time); // face the middle of the room
}

/* ---------- every step ---------- */
export function stepMatch(dt) {
  const m = game.match;
  game.time += dt;
  const frozen = game.time < m.startsAt;
  for (const f of game.fighters) {
    if (!f.alive) {
      if (game.time > f.respawnAt && !m.over) respawn(f);
      continue;
    }
    if (f.isBot) thinkBot(f, dt);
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
  if (!m.over && game.time > m.endsAt) finish();
}

on('kill', ({ target, by }) => {
  const m = game.match;
  if (!m || m.over || by === target) return;
  if (m.info.teams) {
    m.scores[by.team]++;
    if (m.scores[by.team] >= m.limit) finish();
  } else if (by.kills >= m.limit) finish();
});

export const standings = () => [...game.fighters].sort((x, y) => y.kills - x.kills || y.score - x.score || x.deaths - y.deaths);

function finish() {
  const m = game.match,
    me = game.me;
  let result;
  if (m.info.teams) {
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
    result.xp = [['Match score', me.score], ['Finished the match', 200], ...(result.won ? [['Win bonus', 500]] : [])];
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
