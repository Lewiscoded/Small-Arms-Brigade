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

export const PRIMARIES = Object.keys(WEAPONS).filter((id) => !WEAPONS[id].secondary);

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
