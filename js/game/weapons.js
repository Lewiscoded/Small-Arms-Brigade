/**
 * Weapon stats, unlock levels and gun colors. Data only, so this is the file to edit for balance.
 *
 * damage   [close, far] per bullet, fading between the two distances in `range`
 * rpm      rounds per minute
 * spread   cone in degrees: [from the hip, aiming down sights]
 * kick     recoil in degrees: [up, sideways]
 * adsTime  seconds to aim down sights
 * move     movement speed multiplier
 */
export const WEAPONS = {
  ar: {
    name: 'Greenhorn', kind: 'Assault rifle', level: 1, auto: true,
    damage: [30, 22], range: [22, 50], head: 1.5, rpm: 690, mag: 30, reserve: 150, reload: 1.9,
    spread: [3.2, 0.12], kick: [0.5, 0.22], adsTime: 0.22, adsFov: 52, move: 1, pellets: 1,
    blurb: 'Comes in every bag. Good at everything.',
  },
  smg: {
    name: 'Zipper', kind: 'SMG', level: 2, auto: true,
    damage: [26, 15], range: [10, 28], head: 1.35, rpm: 920, mag: 32, reserve: 192, reload: 1.6,
    spread: [2.3, 0.4], kick: [0.36, 0.3], adsTime: 0.16, adsFov: 60, move: 1.08, pellets: 1,
    blurb: 'Fast and light. Own the space under the bed.',
  },
  shotgun: {
    name: 'Lid Popper', kind: 'Shotgun', level: 4, auto: false,
    damage: [19, 5], range: [8, 20], head: 1.2, rpm: 80, mag: 6, reserve: 36, reload: 2.3,
    spread: [4.4, 3], kick: [2.6, 0.6], adsTime: 0.2, adsFov: 62, move: 1.03, pellets: 9,
    blurb: 'One click, one less soldier. Up close only.',
  },
  lmg: {
    name: 'Sprue-60', kind: 'LMG', level: 6, auto: true,
    damage: [34, 28], range: [30, 60], head: 1.4, rpm: 590, mag: 75, reserve: 225, reload: 3.9,
    spread: [4.4, 0.2], kick: [0.56, 0.34], adsTime: 0.36, adsFov: 54, move: 0.88, pellets: 1,
    blurb: 'Still attached to the plastic frame. Never stops.',
  },
  sniper: {
    name: 'Yardstick', kind: 'Sniper rifle', level: 8, auto: false,
    damage: [98, 98], range: [99, 100], head: 2, rpm: 48, mag: 5, reserve: 30, reload: 2.6,
    spread: [7, 0], kick: [3.2, 0.5], adsTime: 0.34, adsFov: 18, move: 0.95, pellets: 1, scope: true,
    blurb: 'Measure twice, shoot once. Chest or head drops them.',
  },
  pistol: {
    name: 'Snapcap', kind: 'Pistol', level: 1, auto: false, secondary: true,
    damage: [36, 20], range: [12, 30], head: 1.5, rpm: 400, mag: 12, reserve: 60, reload: 1.2,
    spread: [2, 0.3], kick: [0.9, 0.3], adsTime: 0.14, adsFov: 62, move: 1.08, pellets: 1,
    blurb: 'Everyone carries one.',
  },
};


/*
 * Newer guns. Extra fields:
 * burst    rounds per trigger pull, fired at burstRpm
 * shells   reloads one shell at a time
 * proj     fires something you can see fly: { speed, drop (1 = full gravity), look, blast: [radius, damage], stick }
 * stream   a jet of water: hits like a bullet but only reaches range[1], and soaks (slows) whoever it hits
 */
Object.assign(WEAPONS, {
  burst: {
    name: 'Triple Click', kind: 'Burst rifle', level: 3, auto: false, burst: 3, burstRpm: 1000,
    damage: [33, 26], range: [20, 46], head: 1.5, rpm: 220, mag: 24, reserve: 144, reload: 1.8,
    spread: [2.8, 0.08], kick: [0.42, 0.16], adsTime: 0.2, adsFov: 50, move: 1, pellets: 1,
    blurb: 'Click, click, click. Three rounds every pull, and three is usually enough.',
  },
  dmr: {
    name: 'Lineman', kind: 'Marksman rifle', level: 5, auto: false,
    damage: [52, 45], range: [30, 70], head: 1.65, rpm: 290, mag: 12, reserve: 72, reload: 2.1,
    spread: [4.2, 0.03], kick: [1.4, 0.3], adsTime: 0.27, adsFov: 38, move: 0.97, pellets: 1,
    blurb: 'Two to the chest across the whole room. Holds a line all match.',
  },
  foam: {
    name: 'Dart Storm', kind: 'Foam dart blaster', level: 7, auto: true,
    damage: [21, 16], range: [12, 34], head: 1.4, rpm: 700, mag: 36, reserve: 180, reload: 2,
    spread: [3, 0.5], kick: [0.26, 0.2], adsTime: 0.2, adsFov: 58, move: 1.04, pellets: 1,
    proj: { speed: 58, drop: 0.45, look: 'dart', stick: true },
    blurb: 'A hose of foam darts with a little drop. They stick to the walls.',
  },
  dbl: {
    name: 'Twin Pop', kind: 'Double barrel', level: 9, auto: false, shells: true,
    damage: [17, 5], range: [6, 15], head: 1.2, rpm: 320, mag: 2, reserve: 24, reload: 1.9,
    spread: [5.2, 3.8], kick: [3.2, 0.8], adsTime: 0.18, adsFov: 64, move: 1.05, pellets: 11,
    blurb: 'Two shells, two bangs, back-to-back. Corners only.',
  },
  rocket: {
    name: 'Bottle Rocket', kind: 'Rocket launcher', level: 11, auto: false,
    damage: [0, 0], range: [1, 2], head: 1, rpm: 60, mag: 1, reserve: 4, reload: 2.6,
    spread: [1.6, 0.2], kick: [3, 0.6], adsTime: 0.3, adsFov: 56, move: 0.9, pellets: 1,
    proj: { speed: 38, drop: 0.04, look: 'rocket', blast: [5.4, 160] },
    blurb: 'Lights a fuse and lets it fly. Clears out the fort in one go.',
  },
  cork: {
    name: 'Cork Cannon', kind: 'Grenade launcher', level: 13, auto: false,
    damage: [0, 0], range: [1, 2], head: 1, rpm: 75, mag: 4, reserve: 12, reload: 2.5,
    spread: [1.4, 0.4], kick: [2.4, 0.4], adsTime: 0.24, adsFov: 60, move: 0.95, pellets: 1,
    proj: { speed: 27, drop: 1, look: 'cork', blast: [3.8, 115] },
    blurb: 'Lobs corks that pop when they land. Arc them over cover.',
  },
  crossbow: {
    name: 'Snapband', kind: 'Rubber band crossbow', level: 15, auto: false,
    damage: [96, 96], range: [99, 100], head: 2, rpm: 80, mag: 1, reserve: 20, reload: 1.15,
    spread: [3.5, 0], kick: [1.6, 0.2], adsTime: 0.26, adsFov: 36, move: 1, pellets: 1,
    proj: { speed: 80, drop: 0.35, look: 'bolt', stick: true },
    blurb: 'A pencil bolt on a rubber band. Silent, and it drops a little over distance.',
  },
  soaker: {
    name: 'Hydro Blaster', kind: 'Water blaster', level: 17, auto: true, stream: true,
    damage: [10, 5], range: [5, 15], head: 1.25, rpm: 620, mag: 120, reserve: 360, reload: 2.4,
    spread: [1.6, 1.1], kick: [0.06, 0.05], adsTime: 0.16, adsFov: 66, move: 1.06, pellets: 1,
    blurb: 'Short range, endless spray. Anyone you soak slows down.',
  },
  revolver: {
    name: 'Cap Gun', kind: 'Revolver', level: 4, auto: false, secondary: true,
    damage: [58, 38], range: [14, 34], head: 1.6, rpm: 160, mag: 6, reserve: 36, reload: 2.1,
    spread: [2.4, 0.15], kick: [2.2, 0.5], adsTime: 0.16, adsFov: 58, move: 1.06, pellets: 1,
    blurb: 'Heavy, loud, and two shots does it.',
  },
  slingshot: {
    name: 'Fork Flinger', kind: 'Slingshot', level: 10, auto: false, secondary: true,
    damage: [70, 70], range: [99, 100], head: 1.5, rpm: 110, mag: 1, reserve: 30, reload: 0.55,
    spread: [2.4, 0.3], kick: [0.8, 0.2], adsTime: 0.14, adsFov: 60, move: 1.1, pellets: 1,
    proj: { speed: 50, drop: 1, look: 'pebble' },
    blurb: 'A pebble and a good aim. Arc it for long shots.',
  },
});

export const PRIMARIES = Object.keys(WEAPONS).filter((id) => !WEAPONS[id].secondary);
export const SECONDARIES = Object.keys(WEAPONS).filter((id) => WEAPONS[id].secondary);

/** Melee (V). Every one of them takes a soldier down from behind or the front; they trade reach for speed. */
export const MELEE = {
  knife: { name: 'Plastic knife', level: 1, reach: 2.6, time: 0.55, damage: 135, blurb: 'Snapped off the sprue. Does the job.' },
  brush: { name: 'Toothbrush shank', level: 6, reach: 2.2, time: 0.36, damage: 135, blurb: 'Short, but quick. Out of the bathroom drawer.' },
  ruler: { name: 'Ruler sword', level: 12, reach: 3.5, time: 0.8, damage: 135, blurb: 'Twelve inches of reach. Slow to swing.' },
};

/** The rest of a loadout, besides the main gun. Anything unknown, or locked at `level`, falls back to the default. */
export const KIT_DEFAULT = { side: 'pistol', melee: 'knife', equip: 'grenade' };
export function cleanKit(k = {}, level = 99) {
  const out = {};
  for (const [key, table] of [['side', WEAPONS], ['melee', MELEE], ['equip', EQUIPMENT]]) {
    const id = k[key];
    const ok = typeof id === 'string' && Object.hasOwn(table, id) && (key !== 'side' || table[id].secondary) && table[id].level <= level;
    out[key] = ok ? id : KIT_DEFAULT[key];
  }
  return out;
}

/** Equipment (G). One per life, refilled at ammo crates. */
export const EQUIPMENT = {
  grenade: { name: 'Popper grenade', level: 1, blurb: 'Throw it, count to two, pop.' },
  mine: { name: 'Snap mine', level: 8, blurb: 'Set it down. It snaps when an enemy steps close.' },
  smoke: { name: 'Powder bomb', level: 14, blurb: 'A cloud of baby powder. Nobody sees through it, bots included.' },
};

/** Plastic colors for your gun. `team` matches your soldier. */
export const GUN_COLORS = {
  team: { name: 'Factory', hex: null, level: 1 },
  charcoal: { name: 'Charcoal', hex: 0x34383d, level: 1 },
  blaster: { name: 'Blaster orange', hex: 0xf2701d, level: 3 },
  grape: { name: 'Grape', hex: 0x7b45c9, level: 5 },
  fireTruck: { name: 'Fire truck', hex: 0xd32a22, level: 7 },
  gumball: { name: 'Gumball blue', hex: 0x2b8fe0, level: 9 },
  gold: { name: 'Trophy gold', hex: 0xe0a92c, level: 15, metal: 0.9 },
};

/** Scorestreaks: earn `cost` score without dying, then press the key. */
export const STREAKS = [
  { id: 'rc', name: 'RC Car Bomb', cost: 300, key: '3' },
  { id: 'uav', name: 'Paper Plane UAV', cost: 400, key: '4' },
  { id: 'marbles', name: 'Marble Strike', cost: 550, key: '5' },
];
