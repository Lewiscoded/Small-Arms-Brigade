/**
 * Reload animations, as keyframes over the length of the reload (t runs from 0 to 1).
 *
 * The gun swings up to the middle of the screen and rolls over, the old magazine gets yanked out and tossed,
 * a new one comes up and gets slammed in, then the bolt is racked. The shotgun loads shells one at a time.
 * CUES lists when each click and clack plays, so sound and movement always line up.
 */
import { clamp } from '../core/util.js';
import { WEAPONS } from '../game/weapons.js';

/** Smoothly follow [time, value] points. */
function key(t, points) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [t1, v1] = points[i], [t0, v0] = points[i - 1];
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * k * k * (3 - 2 * k);
    }
  }
  return points[points.length - 1][1];
}
/** A quick bump at time `at`. */
const jolt = (t, at, width = 0.05) => Math.max(0, 1 - Math.abs(t - at) / width);

/** Where the magazine sits on each gun, and where the hand goes to rack it. */
const SPOTS = {
  ar: { mag: [0, -0.17, -0.18], bolt: [0.02, 0.1, 0.04] },
  smg: { mag: [0, -0.22, -0.21], bolt: [-0.04, 0.09, -0.3] },
  lmg: { mag: [-0.06, -0.14, -0.2], bolt: [-0.05, 0.12, -0.05] },
  sniper: { mag: [0, -0.09, -0.16], bolt: [0.04, 0.07, 0.02] },
  pistol: { mag: [0, -0.13, 0.03], bolt: [0, 0.07, 0.02] },
  shotgun: { mag: [0, -0.02, -0.12], bolt: [0, 0.0, -0.46] },
  burst: { mag: [0, -0.16, -0.2], bolt: [0.03, 0.08, -0.05] },
  dmr: { mag: [0, -0.1, -0.15], bolt: [0.04, 0.07, 0.02] },
  foam: { mag: [0, -0.12, -0.2], bolt: [-0.06, 0.12, -0.02] },
  dbl: { mag: [0, 0.05, -0.2], bolt: [0, 0.0, -0.37] },
  rocket: { mag: [0, 0.07, -0.8], bolt: [0, -0.05, -0.32] },
  cork: { mag: [0, -0.02, -0.14], bolt: [0, 0.06, -0.4] },
  crossbow: { mag: [0, 0.1, -0.42], bolt: [0, 0.08, -0.5] },
  soaker: { mag: [0, 0.135, -0.12], bolt: [0, -0.04, -0.42] },
  revolver: { mag: [0, 0.05, -0.03], bolt: [0, 0.1, 0.07] },
  slingshot: { mag: [0, 0.07, 0.05], bolt: [0, 0.07, 0.05] },
};
const shellCount = (id) => (id === 'shotgun' ? 4 : Math.min(4, WEAPONS[id].mag));
const byShell = (id) => id === 'shotgun' || !!WEAPONS[id]?.shells;

export const CUES = {
  mag: [[0.17, 'out'], [0.56, 'in'], [0.76, 'pull'], [0.84, 'snap']],
};
const shellCues = (n) => [...Array.from({ length: n }, (_, i) => [0.2 + (i * 0.62) / n, 'shell']), [0.8, 'pull'], [0.87, 'snap']];
export const cuesFor = (id) => (byShell(id) ? shellCues(shellCount(id)) : CUES.mag);

/**
 * Returns offsets in the gun's own space:
 * gun { x, y, z, rx, ry, rz }, hand [x, y, z] from its resting grip, mag { off, show }, slide, shell (or null).
 * `rest` is how far forward the left hand normally holds this gun.
 */
export function reloadPose(id, t, rest) {
  t = clamp(t, 0, 1);
  const spot = SPOTS[id] ?? SPOTS.ar;
  const hold = key(t, [[0, 0], [0.1, 1], [0.88, 1], [1, 0]]); // how far into the reload stance
  const at = (p) => [p[0], p[1], p[2] - rest]; // turn a spot on the gun into a hand offset
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const home = [0, 0, 0];

  if (byShell(id)) {
    const SHELLS = shellCount(id), per = 0.62 / SHELLS;
    const gun = { x: -0.13 * hold, y: 0.13 * hold, z: 0.03 * hold, rx: 0.42 * hold, ry: 0.35 * hold, rz: -0.95 * hold };
    const load = (t - 0.12) / per; // counts through the shells
    let hand = mix(home, at([0, -0.4, 0.05]), hold), shell = null;
    if (load >= 0 && load < SHELLS) {
      const k = load % 1;
      const below = [0.03, -0.42, 0.04], port = spot.mag;
      const p = mix(below, port, key(k, [[0, 0], [0.5, 1], [0.62, 1], [1, 0]]));
      hand = at([p[0], p[1] - 0.05, p[2] + 0.03]);
      shell = k < 0.58 ? p : null;
      gun.y += jolt(k, 0.54, 0.16) * 0.035;
      gun.rx += jolt(k, 0.54, 0.16) * 0.07;
    }
    const pump = key(t, [[0.74, 0], [0.8, 1], [0.87, 0]]);
    if (t > 0.72) hand = mix(hand, [0, 0, pump * 0.14], key(t, [[0.72, 0], [0.77, 1]]));
    gun.rz *= key(t, [[0.72, 1], [0.8, 0.25]]);
    gun.rx += jolt(t, 0.87) * 0.16;
    gun.z += pump * 0.05 + jolt(t, 0.87) * 0.05;
    return { gun, hand, mag: null, slide: 0, pump, shell };
  }

  const big = id === 'lmg' || id === 'rocket' ? 1.2 : 1, small = !!WEAPONS[id]?.secondary;
  const gun = {
    x: -0.15 * hold, y: (small ? 0.16 : 0.15) * hold, z: (small ? -0.06 : 0.02) * hold,
    rx: (small ? 0.5 : 0.34) * hold, ry: 0.42 * hold, rz: key(t, [[0, 0], [0.12, 1], [0.6, 1], [0.7, -0.35], [0.88, -0.2], [1, 0]]) * -0.8 * big,
  };
  // yanked out, off the screen, and back up with a full one
  const out = key(t, [[0.15, 0], [0.28, 1], [0.38, 1], [0.54, 0]]);
  const away = [-0.16 * out, -0.62 * out, 0.1 * out];
  const grab = key(t, [[0.04, 0], [0.14, 1], [0.58, 1], [0.72, 0]]);
  const rack = key(t, [[0.64, 0], [0.73, 1], [0.86, 1], [0.95, 0]]);
  const pull = key(t, [[0.75, 0], [0.82, 1], [0.85, 0]]);
  let hand = mix(home, at([spot.mag[0] + away[0], spot.mag[1] + away[1] - 0.04, spot.mag[2] + away[2]]), grab);
  hand = mix(hand, at([spot.bolt[0], spot.bolt[1], spot.bolt[2] + pull * 0.12]), rack);

  gun.y += jolt(t, 0.2) * 0.05 + jolt(t, 0.56, 0.06) * 0.1; // the slam
  gun.rx += jolt(t, 0.56, 0.06) * 0.22 + pull * 0.08 + jolt(t, 0.86) * 0.12;
  gun.z += pull * 0.06;
  return { gun, hand, mag: { off: away, tip: out * 0.7 }, slide: pull * 0.09, pump: 0, shell: null };
}
