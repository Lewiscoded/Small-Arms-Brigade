/**
 * Rooms: hosting, joining with a 4-letter code, finding a public match, and carrying on when the host leaves.
 *
 * Connections are direct between browsers (WebRTC, through PeerJS), so there's no game server. The host's
 * game is the referee and passes messages between players.
 *
 * Public matches don't need a server either: each mode has a few rooms with well-known names. You join the
 * first one with space, and if nobody is in it, you become its host and bots fill the gaps.
 */
import { clamp, emit } from '../core/util.js';
import { game, levelInfo, save } from '../core/state.js';
import { MODES, capacity, endMatch, joinMatch, myGun, myKit, playerLeft, startMatch } from '../game/match.js';
import { newBrain } from '../game/bots.js';
import { GUN_COLORS, WEAPONS, cleanKit } from '../game/weapons.js';
import { fighterList, fighterOf, fromHost, fromPlayer, loadMatch, matchState, syncTick, wire } from './sync.js';
import { TestPeer } from './test-peer.js';

const PREFIX = 'sab5-'; // bump this when messages change, so old and new versions never meet
const PUBLIC_ROOMS = 6;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export const net = {
  id: 'me', // this player's id in the room
  code: '', // 4 letters, or pub-mode-number
  isPublic: false,
  roster: [], // [{ id, name, level, team, gun, color, ping, order, host }]
  room: { mode: 'tdm', skill: 1, size: 6, limit: 75, minutes: 10, bots: true, map: 'random' }, // what the host picked
  phase: 'lobby', // lobby | match | results
  lost: false, // looking for a new host
  nextAt: 0, // public rooms: when the next match starts
};
let peer = null,
  hostConn = null,
  lastHeard = 0,
  order = 0,
  attempt = 0; // goes up whenever we start or stop doing something, so late answers are ignored
const conns = new Map(); // host: player id -> { conn, heard }

export const online = () => game.net !== 'off';
export const isHost = () => game.net !== 'client';
export const inviteLink = () => `${location.href.split('#')[0]}#${net.code}`;
const now = () => performance.now() / 1000;
const status = (text, bad = false) => emit('netStatus', { text, bad });
const roomId = (code) => PREFIX + code.toLowerCase();
const me = () => ({ id: net.id, name: save.name, level: levelInfo().level, team: null, gun: save.gun, side: save.side, melee: save.melee, equip: save.equip, color: save.color, ping: 0 });

function newPeer(id) {
  const P = window.TEST_PEER ? TestPeer : window.Peer;
  if (!P) throw new Error('no-peer');
  return id ? new P(id) : new P();
}
const blocked = () => status('Online play couldn\'t load. Check your connection and ad blocker, then reload. It works at lewiscoded.github.io/Small-Arms-Brigade.', true);

function write(conn, msg) {
  if (conn?.open) conn.send(msg);
}
wire({
  sendAll: (msg, except) => { for (const [id, c] of conns) if (id !== except) write(c.conn, msg); },
  sendTo: (id, msg) => write(conns.get(id)?.conn, msg),
  sendHost: (msg) => write(hostConn, msg),
});
const sendAll = (msg) => { for (const c of conns.values()) write(c.conn, msg); };

/* ---------- hosting ---------- */

/** Open a private room with a code to share. */
export function hostRoom(room) {
  Object.assign(net.room, room);
  const code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
  open(code, false, () => hostRoom(room));
}

function open(code, isPublic, taken) {
  const mine = ++attempt;
  let p;
  status(isPublic ? 'Opening a new match…' : 'Opening a room…');
  try {
    p = newPeer(roomId(code));
  } catch {
    return blocked();
  }
  p.on('open', (id) => {
    if (mine !== attempt) return p.destroy();
    dropPeer();
    peer = p;
    becomeHost(id, code, isPublic);
    net.roster = [{ ...me(), order: 0, host: true }];
    if (isPublic) startRoom();
    else {
      net.phase = 'lobby';
      emit('lobby');
    }
  });
  p.on('error', (e) => {
    if (mine !== attempt) return;
    if (game.net === 'host') return; // a hiccup with one player's connection
    p.destroy();
    if (e?.type === 'unavailable-id') taken();
    else status('Couldn\'t reach the matchmaking service. Check your connection and try again.', true);
  });
}

function becomeHost(id, code, isPublic) {
  game.net = 'host';
  game.myId = net.id = id;
  Object.assign(net, { code, isPublic, lost: false });
  hostConn = null;
  conns.clear();
  showCode();
  peer.on('connection', (conn) => {
    conn.on('data', (m) => m && typeof m === 'object' && hostRead(conn, m));
    conn.on('close', () => conns.get(conn.peer)?.conn === conn && dropPlayer(conn.peer));
  });
  peer.on('disconnected', () => peer && !peer.destroyed && peer.reconnect?.()); // keep the room findable
}

function hostRead(conn, m) {
  const id = conn.peer;
  if (m.t === 'join') return playerJoins(conn, m);
  const c = conns.get(id);
  if (!c || c.conn !== conn) return;
  c.heard = now();
  const entry = net.roster.find((r) => r.id === id);
  if (m.t === 'ping') {
    if (entry) entry.ping = clamp(Math.round(+m.ping) || 0, 0, 999);
    return write(conn, { t: 'pong', at: m.at });
  }
  if (m.t === 'team' && entry && net.phase === 'lobby') {
    entry.team = m.team === 0 || m.team === 1 ? m.team : null;
    return tellLobby();
  }
  if (m.t === 'loadout' && entry) {
    readLoadout(entry, m);
    const f = game.match && fighterOf(id);
    if (f) Object.assign(f, { gun: entry.gun, gunColor: entry.color, ...cleanKit(entry) }); // used at the next respawn
    return;
  }
  if (m.t === 'bye') return dropPlayer(id);
  fromPlayer(id, m);
}

function readLoadout(entry, m) {
  entry.gun = PRIMARY(m.gun) && !(net.isPublic && WEAPONS[m.gun].level > entry.level) ? m.gun : 'ar'; // no locked guns in public matches
  entry.color = Object.hasOwn(GUN_COLORS, m.color) ? m.color : 'team';
  Object.assign(entry, cleanKit(m, net.isPublic ? entry.level : 99));
}
const PRIMARY = (id) => Object.hasOwn(WEAPONS, id) && !WEAPONS[id].secondary;

function playerJoins(conn, m) {
  const id = conn.peer;
  const known = net.roster.find((r) => r.id === id);
  if (!known && net.roster.length >= capacity(net.room)) return refuse(conn);
  const entry = known ?? { id, order: ++order, team: null, ping: 0 };
  entry.name = String(m.name || 'Player').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player';
  entry.level = clamp(m.level | 0, 1, 30);
  readLoadout(entry, m);
  if (!known) net.roster.push(entry);
  conns.set(id, { conn, heard: now() });

  if (net.phase === 'match' && game.match && !game.match.over) {
    let f = fighterOf(id); // still here after the host changed
    if (!f) {
      f = joinMatch({ owner: id, name: entry.name, team: entry.team, gun: entry.gun, ...cleanKit(entry), gunColor: entry.color });
      if (!f) {
        net.roster = net.roster.filter((r) => r !== entry);
        conns.delete(id);
        return refuse(conn);
      }
    }
    write(conn, { t: 'welcome', ...roomInfo(), match: matchState() });
    sendAll({ t: 'fighters', list: fighterList() });
  } else write(conn, { t: 'welcome', ...roomInfo() });
  if (!known) emit('chat', `${entry.name} joined`);
  tellLobby();
}
function refuse(conn) {
  write(conn, { t: 'full' });
  setTimeout(() => conn.close(), 400);
}

function dropPlayer(id) {
  const entry = net.roster.find((r) => r.id === id);
  conns.get(id)?.conn.close();
  conns.delete(id);
  net.roster = net.roster.filter((r) => r.id !== id);
  const f = game.match && fighterOf(id);
  if (f && !game.match.over) {
    playerLeft(f);
    f.brain = newBrain();
    f.car = null;
    sendAll({ t: 'fighters', list: fighterList() });
  }
  if (entry) emit('chat', `${entry.name} left`);
  tellLobby();
}

const roomInfo = () => ({ code: net.code, isPublic: net.isPublic, roster: net.roster, room: net.room, phase: net.phase, nextIn: net.nextAt ? Math.max(0, net.nextAt - now()) : 0 });
function tellLobby() {
  if (game.net === 'host') sendAll({ t: 'lobby', ...roomInfo() });
  emit('lobby');
}

/** Host: change the room's settings. */
export function setRoom(changes) {
  Object.assign(net.room, changes);
  tellLobby();
}

/** Host: start a match for everyone in the room. */
export function startRoom() {
  net.phase = 'match';
  net.nextAt = 0;
  const custom = !net.isPublic;
  const players = net.roster.map((r) => ({
    owner: r.id, name: r.name, team: r.team, gunColor: r.color,
    gun: r.id === net.id ? myGun(custom) : r.gun,
    ...(r.id === net.id ? myKit(custom) : cleanKit(r)),
  }));
  startMatch({ ...net.room, custom, players });
  sendAll({ t: 'start', ...roomInfo(), match: matchState() });
  // soldiers spawned before the message went out, so send those now
  for (const f of game.fighters) if (f.alive) sendAll({ t: 'spawn', f: f.id, at: f.pos.toArray(), yaw: f.yaw, gun: f.gun, kit: [f.side, f.melee, f.equip], color: f.gunColor, n: f.spawns, maxHp: f.maxHp });
  emit('netStart');
}

/** Host: after the results, back to the lobby (private) or on to the next match (public). */
export function matchEnded() {
  if (game.net !== 'host') return;
  net.phase = 'results';
  net.nextAt = net.isPublic ? now() + 14 : 0;
  tellLobby();
}
export function backToLobby() {
  net.phase = 'lobby';
  endMatch();
  tellLobby();
}

/* ---------- joining ---------- */
export function joinRoom(code) {
  code = String(code).trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) return status('Room codes are 4 letters.', true);
  status(`Joining ${code}…`);
  connect(code, {
    missing: () => status(`There's no room called ${code}. Check the code, or ask for a new link.`, true),
    full: () => status(`Room ${code} is full.`, true),
    silent: () => status(`Room ${code} didn't answer. Some networks block direct connections, so try another one.`, true),
  });
}

/** Join a public match, or open one if there's nobody to join. */
export function findMatch(mode, n = 1, tries = 0) {
  if (n > PUBLIC_ROOMS || tries > 12) return status('Every public match is full right now. Try again in a minute.', true);
  status('Looking for a match…');
  const code = `pub-${mode}-${n}`;
  connect(code, {
    missing: () => {
      const m = MODES[mode];
      Object.assign(net.room, { mode, skill: 1, size: m.size, limit: m.limit, minutes: 10, bots: true });
      open(code, true, () => setTimeout(findMatch, 600, mode, n, tries + 1)); // someone beat us to it: join them
    },
    full: () => findMatch(mode, n + 1, tries + 1),
    silent: () => findMatch(mode, n + 1, tries + 1),
  });
}

function connect(code, on) {
  const mine = ++attempt;
  dropPeer();
  let p;
  try {
    p = newPeer();
  } catch {
    return blocked();
  }
  peer = p;
  let settled = false;
  const settle = (fn) => {
    if (settled || mine !== attempt) return;
    settled = true;
    clearTimeout(timer);
    if (fn) {
      attempt++;
      dropPeer();
      fn();
    }
  };
  const timer = setTimeout(() => settle(on.silent), 9000);
  p.on('open', (id) => {
    if (mine !== attempt) return;
    net.id = id;
    dial(code, settle, on);
  });
  p.on('error', (e) => {
    if (net.lost) return;
    settle(e?.type === 'peer-unavailable' ? on.missing : () => status('Couldn\'t reach the matchmaking service. Check your connection and try again.', true));
  });
  p.on('disconnected', () => peer === p && !p.destroyed && p.reconnect?.());
}

/** Call the host. Used for the first join and again after the host changes. */
function dial(code, settle = () => {}, on = {}) {
  const conn = peer.connect(roomId(code), { reliable: true });
  if (!conn) return;
  conn.on('open', () => conn.send({ t: 'join', ...me() }));
  conn.on('data', (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'full') return settle(on.full);
    if (m.t === 'welcome') {
      settle();
      hostConn = conn;
      net.lost = false;
      game.net = 'client';
      game.myId = net.id;
      net.code = code;
      showCode();
    }
    if (hostConn !== conn) return;
    lastHeard = now();
    clientRead(m);
  });
  conn.on('close', () => hostConn === conn && hostGone());
}

function readRoom(m) {
  net.roster = (Array.isArray(m.roster) ? m.roster : []).map((r) => ({ ...r, name: String(r.name).slice(0, 16), level: r.level | 0, ping: r.ping | 0 }));
  if (MODES[m.room?.mode]) net.room = m.room;
  net.isPublic = !!m.isPublic;
  net.phase = m.phase;
  net.nextAt = m.nextIn ? now() + +m.nextIn : 0;
}

function clientRead(m) {
  switch (m.t) {
    case 'welcome':
    case 'start': {
      readRoom(m);
      const same = m.t === 'welcome' && game.match && m.match && Math.abs(game.match.startsAt - m.match.startsAt) < 0.05; // a new host, same match
      if (same) return emit('chat', 'Back in the match');
      if (m.match) {
        endMatch();
        loadMatch(m.match);
        emit('netStart');
      } else {
        endMatch();
        if (net.phase === 'lobby') emit('lobby');
        else status('You\'re in. The next match starts in a moment…');
      }
      return;
    }
    case 'lobby': {
      const before = net.phase;
      readRoom(m);
      if (net.phase === 'lobby' && before !== 'lobby') endMatch();
      return emit('lobby');
    }
    case 'pong':
      net.ping = Math.round((now() - m.at) * 1000);
      return;
    case 'bye':
      return hostGone();
  }
  fromHost(m);
}

/** Tell the host about a new gun or color. */
export function sendLoadout() {
  const mine = net.roster.find((r) => r.id === net.id);
  const kit = { side: save.side, melee: save.melee, equip: save.equip };
  if (mine) Object.assign(mine, { gun: save.gun, color: save.color, ...kit });
  if (game.net === 'client') write(hostConn, { t: 'loadout', gun: save.gun, color: save.color, ...kit });
}
export function pickTeam(team) {
  const mine = net.roster.find((r) => r.id === net.id);
  if (!mine || net.phase !== 'lobby') return;
  mine.team = team;
  if (game.net === 'client') write(hostConn, { t: 'team', team });
  else tellLobby();
}

/* ---------- the host left ---------- */
let lostAt = 0;
function hostGone() {
  if (net.lost || game.net !== 'client') return;
  net.lost = true;
  lostAt = now();
  hostConn = null;
  const mine = ++attempt;
  const old = net.roster.find((r) => r.host);
  net.roster = net.roster.filter((r) => r !== old).sort((a, b) => a.order - b.order);
  const place = net.roster.findIndex((r) => r.id === net.id);
  emit('chat', place === 0 ? 'The host left. You\'re taking over' : 'The host left. Finding a new one');
  // first in line opens the room again; everyone else keeps calling it
  if (place === 0) takeOver(mine, old?.id);
  else setTimeout(callAgain, 1500, mine, place);
}

function takeOver(mine, oldHost) {
  if (mine !== attempt || !net.lost) return;
  if (now() - lostAt > 45) return giveUp();
  let p;
  try {
    p = newPeer(roomId(net.code));
  } catch {
    return giveUp();
  }
  p.on('open', (id) => {
    if (mine !== attempt) return p.destroy();
    const before = net.id, { code, isPublic } = net;
    dropPeer();
    peer = p;
    becomeHost(id, code, isPublic);
    const entry = net.roster.find((r) => r.id === before);
    order = Math.max(0, ...net.roster.map((r) => r.order | 0));
    net.roster = [{ ...entry, id, host: true, order: 0 }];
    if (game.match) adoptMatch(before, oldHost);
    emit('chat', 'You\'re the host now');
    tellLobby();
  });
  p.on('error', () => {
    if (game.net === 'host') return;
    p.destroy();
    setTimeout(takeOver, 1500, mine, oldHost); // the old room takes a moment to clear
  });
}

/** Turn this copy of the match into the real one. */
function adoptMatch(myOldId, oldHost) {
  for (const f of [...game.fighters]) {
    if (f.owner === myOldId) f.owner = net.id;
    else if (f.owner === oldHost) playerLeft(f);
    if (f.isBot) {
      f.remote = false;
      f.brain = newBrain();
    } else if (f.owner !== net.id) f.orphanAt = now(); // waiting for them to call back
  }
  const m = game.match;
  m.tick ??= 0;
  m.toSpawn ??= 0;
  m.spawnAt ??= 0;
  if (m.info.coop) m.toSpawn = Math.max(0, (m.left || 0) - game.fighters.filter((f) => f.broken && f.alive).length);
  if (net.phase === 'results' || m.over) net.nextAt = net.isPublic ? now() + 10 : 0;
}

function callAgain(mine, place) {
  if (mine !== attempt || !net.lost) return;
  const waited = now() - lostAt;
  if (waited > 45) return giveUp();
  if (waited > 14 * place) return takeOver(mine, null); // the player ahead of us is gone too
  if (peer?.disconnected) peer.reconnect?.();
  dial(net.code);
  setTimeout(callAgain, 2500, mine, place);
}

function giveUp() {
  leaveRoom();
  emit('kicked', 'Lost the connection to the match.');
}

/* ---------- leaving and housekeeping ---------- */
function dropPeer() {
  const old = peer;
  peer = null;
  try { old?.destroy(); } catch { /* already gone */ }
}

export function leaveRoom() {
  attempt++;
  if (game.net === 'host') sendAll({ t: 'bye' });
  if (game.net === 'client') write(hostConn, { t: 'bye' });
  const old = peer;
  peer = null;
  setTimeout(() => { try { old?.destroy(); } catch { /* already gone */ } }, 250); // let the goodbye out first
  hostConn = null;
  conns.clear();
  game.net = 'off';
  game.myId = net.id = 'me';
  Object.assign(net, { code: '', roster: [], isPublic: false, lost: false, phase: 'lobby', nextAt: 0 });
  showCode();
  endMatch();
}
/** Stop looking, without touching a room we're already in. */
export function stopLooking() {
  if (online()) return;
  attempt++;
  dropPeer();
  status('');
}
addEventListener('pagehide', () => {
  if (game.net === 'host') sendAll({ t: 'bye' });
  else if (game.net === 'client') write(hostConn, { t: 'bye' });
});

/** The code goes in the address bar, so the page's own link is an invite. */
function showCode() {
  try {
    history.replaceState(null, '', net.code && !net.isPublic ? `#${net.code}` : location.href.split('#')[0]);
  } catch { /* some embedded pages don't allow it */ }
}

let pingAt = 0;
/** Every frame, whatever screen we're on. */
export function updateNet(dt) {
  if (game.net === 'off') return;
  syncTick(dt);
  const t = now();
  if (t > pingAt) {
    pingAt = t + 1;
    if (game.net === 'client') write(hostConn, { t: 'ping', at: t, ping: net.ping });
    else {
      sendAll({ t: 'alive' });
      for (const [id, c] of conns) if (t - c.heard > 12) dropPlayer(id);
      for (const f of [...game.fighters]) {
        if (!f.orphanAt || t - f.orphanAt < 15) continue;
        if (!conns.has(f.owner) && !game.match?.over) {
          playerLeft(f);
          f.brain = newBrain();
          sendAll({ t: 'fighters', list: fighterList() });
        }
        f.orphanAt = 0;
      }
      if (net.phase === 'lobby' && conns.size) tellLobby(); // keeps pings fresh
    }
  }
  if (game.net === 'client' && !net.lost && t - lastHeard > 6) hostGone();
  if (game.net === 'host' && net.nextAt && t > net.nextAt) startRoom();
}
