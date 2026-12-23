/**
 * The shared `game` object, and saved progress (level, loadout, settings) in localStorage.
 */
export const game = {
  screen: 'menu', // menu | playing | paused | results
  time: 0,
  fighters: [],
  me: null, // the local player's fighter (null when spectating)
  spectating: false,
  match: null, // see game/match.js
  net: 'off', // off | host | client
  myId: 'me', // who owns the local player's soldier (their id in the room when online)
};

const KEY = 'small-arms-brigade';
export const save = {
  name: 'Player',
  xp: 0,
  gun: 'ar',
  side: 'pistol',
  melee: 'knife',
  equip: 'grenade',
  color: 'team',
  sens: 1,
  sprintKey: 'shift', // or 'caps'
  sprintMode: 'auto', // or 'toggle' (tap Shift) or 'hold'
  fov: 80,
  volume: 0.7,
  quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high',
};
try {
  Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {});
} catch {
  /* private browsing: progress just lasts for this visit */
}
export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* ignore */
  }
}

/* ---------- levels ---------- */
export const MAX_LEVEL = 30;
const xpForNext = (level) => 600 + level * 250;

/** Turns total XP into { level, into, need }. */
export function levelInfo(xp = save.xp) {
  let level = 1;
  while (level < MAX_LEVEL && xp >= xpForNext(level)) xp -= xpForNext(level++);
  return { level, into: xp, need: xpForNext(level) };
}

const RANKS = [
  [1, 'Fresh Out of the Bag'],
  [3, 'Private'],
  [6, 'Corporal'],
  [10, 'Sergeant'],
  [15, 'Lieutenant'],
  [20, 'Captain'],
  [25, 'Major'],
  [30, 'General of the Toy Box'],
];
export const rankName = (level) => RANKS.filter(([l]) => l <= level).pop()[1];
