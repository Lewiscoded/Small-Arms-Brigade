/**
 * Map 2: Dollhouse Drive. A playroom floor of foam alphabet tiles where a kid has built a little toy
 * street: a wooden dollhouse and a plastic playhouse on opposite corners, a cardboard-box fort and a block
 * fire station on the other two, and a roundabout in the middle with a train track looping round it.
 *
 * It's laid out with a half-turn symmetry: what's at (x, z) on one side has a match at (-x, -z), so both
 * teams get the same fight. Tan starts north, Green south. A soldier is 1.8 tall.
 */
import * as THREE from 'three';
import { on } from '../../core/util.js';
import { PICTURES } from '../../render/textures.js';
import { sunbeams } from '../../render/atmosphere.js';
import { ROOM, addCollider } from '../collision.js';
import { box, can, currentGroup, finish, picture, piece, ramp } from '../builders.js';

const PI = Math.PI;
const WOOD = 0xc89a64,
  PINE = 0xe1c08e,
  ROOF = 0x9e3b2f,
  CREAM = 0xf3ead6,
  PINK = 0xf2a6c0,
  MINT = 0x9ed8c3,
  CARD = 0xc7a173,
  BLOCK_RED = 0xd8402e,
  ROAD = 0x4b4f57;

export const dollhouse = {
  id: 'dollhouse',
  name: 'Dollhouse Drive',
  build,
  floorMarks: [[-40, -5, 80, 10, '#555b52'], [-6, -6, 12, 12, '#5f6e4c']],
  bases: [
    { x: [-10, 10], z: [26.5, 30.5] }, // Green, south
    { x: [-10, 10], z: [-30.5, -26.5] }, // Tan, north
  ],
  // Domination: west street, the roundabout, east street
  flags: [{ id: 'A', x: -24, y: 0, z: 2 }, { id: 'B', x: 0, y: 0, z: 0 }, { id: 'C', x: 24, y: 0, z: -2 }],
  crates: [[-37, 0, -17], [37, 0, 17], [0, 0, -21], [0, 0, 21]],
  chest: { x: -35.6, z: 13 },
  spawns: [
    [-36, 0, -29], [-20, 0, -29], [-4, 0, -28], [8, 0, -29], [22, 0, -28], [38, 0, -27],
    [36, 0, 29], [20, 0, 29], [4, 0, 28], [-8, 0, 29], [-22, 0, 28], [-38, 0, 27],
    [-38, 0, -8], [38, 0, 8], [-6, 0, -17], [6, 0, 17], [24, 0, -8], [-24, 0, 8],
    [-17, 6, -15], [26, 7, 17],
  ],
};

function build() {
  room();
  street();
  dollhouseNW();
  playhouseSE();
  boxFortSW();
  fireStationNE();
  roundabout();
  cars();
  fences();
  extras();
  finish();
}

/* ---------- a wall along x or z, with openings cut out of it ---------- */
/**
 * axis 'x': runs from a to b along x at z = at. axis 'z': along z at x = at.
 * holes: [[from, to, bottom, top], ...] along the same axis.
 */
function wall(axis, at, a, b, y0, h, thick, color, holes = [], o = {}) {
  const put = (from, to, bottom, top) => {
    if (to - from < 0.05 || top - bottom < 0.05) return;
    const mid = (from + to) / 2, len = to - from;
    if (axis === 'x') box([mid, bottom, at], [len, top - bottom, thick], color, o);
    else box([at, bottom, mid], [thick, top - bottom, len], color, o);
  };
  const top = y0 + h;
  const cuts = [...holes].sort((p, q) => p[0] - q[0]);
  let from = a;
  for (const [h0, h1, hb, ht] of cuts) {
    put(from, h0, y0, top); // solid part before the hole
    put(h0, h1, y0, hb); // under it
    put(h0, h1, ht, top); // over it
    from = h1;
  }
  put(from, b, y0, top);
}

/** Steps from y0 up to y1 along an axis: wooden treads you can see, and the walkable slope under them. */
function stairs({ axis, from, to, side, width, y1, color = PINE }) {
  const n = Math.round(y1 / 0.5),
    run = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const mid = from + run * (i + 0.5);
    const top = (i + 1) * 0.5;
    const s = axis === 'x' ? [Math.abs(run) + 0.02, 0.18, width] : [width, 0.18, Math.abs(run) + 0.02];
    box(axis === 'x' ? [mid, top - 0.18, side] : [side, top - 0.18, mid], s, i % 2 ? color : 0xd6b07c, { solid: false, tex: 'wood', scale: 2 });
  }
  // the stringer: a slanted board down the open side
  const len = Math.hypot(to - from, y1);
  const sx = axis === 'x' ? (from + to) / 2 : side + width / 2,
    sz = axis === 'x' ? side + width / 2 : (from + to) / 2;
  piece(new THREE.BoxGeometry(axis === 'x' ? len : 0.2, 0.5, axis === 'x' ? 0.2 : len), 0xa77a4b, {
    at: [sx, y1 / 2 - 0.2, sz],
    rot: axis === 'x' ? [0, 0, Math.atan2(y1, to - from)] : [-Math.atan2(y1, to - from), 0, 0],
    tex: 'wood',
  });
  ramp({ axis, from, to, y0: 0, y1, side, width, solid: true });
}

/* ---------- the playroom ---------- */
function room() {
  const { x: X, z: Z, h: H } = ROOM;
  const plane = (w, h, at, rot, color, tex, scale, cast = false) =>
    piece(new THREE.PlaneGeometry(w, h), color, { at, rot, tex, scale, rough: 0.9, cast });
  plane(X * 2, Z * 2, [0, 0, 0], [-PI / 2, 0, 0], 0xffffff, 'foam', 12);
  const [w0, w1, wb, wt] = [-2, 18, 13, 35];
  const WALL = 0xf1dd96;
  plane(w0 + X, H, [(w0 - X) / 2, H / 2, -Z], [0, 0, 0], WALL, 'wall', 8, true);
  plane(X - w1, H, [(w1 + X) / 2, H / 2, -Z], [0, 0, 0], WALL, 'wall', 8, true);
  plane(w1 - w0, wb, [(w0 + w1) / 2, wb / 2, -Z], [0, 0, 0], WALL, 'wall', 8, true);
  plane(w1 - w0, H - wt, [(w0 + w1) / 2, (H + wt) / 2, -Z], [0, 0, 0], WALL, 'wall', 8, true);
  plane(X * 2, H, [0, H / 2, Z], [0, PI, 0], WALL, 'wall', 8);
  plane(Z * 2, H, [-X, H / 2, 0], [0, PI / 2, 0], WALL, 'wall', 8);
  plane(Z * 2, H, [X, H / 2, 0], [0, -PI / 2, 0], WALL, 'wall', 8);
  plane(X * 2, Z * 2, [0, H, 0], [PI / 2, 0, 0], 0xf6f1e6, 'wall', 8, true);

  const trim = { solid: false, rough: 0.5, cast: false };
  for (const s of [-1, 1]) {
    box([0, 0, s * (Z - 0.2)], [X * 2, 3, 0.4], 0xffffff, trim);
    box([s * (X - 0.2), 0, 0], [0.4, 3, Z * 2], 0xffffff, trim);
    // a painted stripe of train-track border around the room
    box([0, 18, s * (Z - 0.05)], [X * 2, 1.6, 0.1], 0x3f8fd0, trim);
    box([s * (X - 0.05), 18, 0], [0.1, 1.6, Z * 2], 0x3f8fd0, trim);
  }

  // the same tall window as the house's other rooms, so the sun comes in the same way
  const sky = picture(PICTURES.sky(), [8, 24, -Z - 0.6], [20, 22], [0, 0, 0], 2.4);
  on('night', (dark) => sky.material.color.set(dark ? 0x16264f : 0xffffff).multiplyScalar(dark ? 1 : 2.4));
  const frame = { ...trim, cast: true, round: 0.12 };
  for (const [x, w] of [[-2.6, 1.2], [8, 0.7], [18.6, 1.2]]) box([x, 12.4, -Z + 0.5], [w, 23.4, 0.8], 0xffffff, frame);
  for (const y of [12.4, 23.6, 34.8]) box([8, y, -Z + 0.5], [22, 1, 0.8], 0xffffff, frame);
  box([8, 11.6, -Z + 1.2], [25, 0.8, 2.4], 0xffffff, frame);
  sunbeams([[-2, 7.65, 13.4, 23.6], [8.35, 18, 13.4, 23.6], [-2, 7.65, 24.6, 34.8], [8.35, 18, 24.6, 34.8]], -Z + 0.95, currentGroup());
  // gauzy yellow curtains
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++)
      piece(new THREE.CylinderGeometry(0.7, 0.85, 27, 10), 0xf4c64e, { at: [8 + s * (12.4 + i * 1.1), 24, -Z + 1.1], tex: 'cloth', rough: 0.95, scale: 3 });

  // pictures a kid drew, taped to the walls
  picture(PICTURES.calendar(), [-X + 0.12, 20, -12], [7, 9.8], [0, PI / 2, 0.03]);
}

/* ---------- the toy road ---------- */
function street() {
  // a grey felt road across the middle, with dashes
  box([0, 0, 0], [80, 0.06, 10], ROAD, { solid: false, cast: false, tex: 'cloth', scale: 3, rough: 1 });
  for (let x = -38; x <= 38; x += 5) {
    if (Math.abs(x) < 7) continue;
    box([x, 0.06, 0], [2.4, 0.02, 0.35], 0xf2e6c4, { solid: false, cast: false });
  }
  // two paper crosswalks
  for (const cx of [-14, 14])
    for (let k = -2; k <= 2; k++) box([cx, 0.06, k * 1.8], [3.2, 0.02, 1], 0xf6f1e6, { solid: false, cast: false });
  // the wooden train track loops round the roundabout
  const R1 = 11.5, R2 = 9;
  const ellipse = (t) => [Math.cos(t) * R1, Math.sin(t) * R2];
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * PI * 2, t2 = ((i + 1) / 48) * PI * 2;
    const [x0, z0] = ellipse(t), [x1, z1] = ellipse(t2);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, len = Math.hypot(x1 - x0, z1 - z0) + 0.05;
    const yaw = -Math.atan2(z1 - z0, x1 - x0);
    box([mx, 0, mz], [len, 0.22, 2.2], 0xd8b27a, { solid: false, yaw, tex: 'wood', scale: 2 });
    // the two grooves
    for (const off of [-0.5, 0.5]) {
      const ox = -Math.sin(-yaw) * off, oz = Math.cos(-yaw) * off;
      box([mx + ox, 0.22, mz + oz], [len, 0.02, 0.22], 0x9c7546, { solid: false, yaw, cast: false });
    }
  }
}

/* ---------- north-west: the wooden dollhouse ---------- */
function dollhouseNW() {
  const x0 = -32, x1 = -12, z0 = -24, z1 = -12, up = 6, top = 12, t = 0.5;
  const wood = { tex: 'wood', scale: 3, rough: 0.7 };
  // front, facing the street: a door, two windows downstairs, three up
  wall('x', z1, x0, x1, 0, up, t, CREAM, [[-24, -20, 0, 4.2], [-30, -27, 1.6, 3.9], [-17, -14, 1.6, 3.9]], wood);
  wall('x', z1, x0, x1, up, top - up, t, CREAM, [[-30, -26, 7.4, 10], [-24, -20, 7.4, 10], [-18, -14, 7.4, 10]], wood);
  // sides: a side door and windows
  wall('z', x0, z0, z1, 0, top, t, CREAM, [[-21, -15.5, 1.6, 3.9], [-21, -15.5, 7.4, 10]], wood);
  wall('z', x1, z0, z1, 0, top, t, CREAM, [[-19.5, -15.5, 0, 4.2], [-21, -15.5, 7.4, 10]], wood);
  // inside: a wall between the two downstairs rooms, with a doorway
  wall('z', -22, z0 + 3, z1, 0, up, 0.35, 0xf6c9a8, [[-17.5, -14.5, 0, 4.2]], wood);
  // upstairs floor, with a gap at the back for the stairs. The back is open, like every dollhouse.
  box([(x0 + x1) / 2, up - 0.5, (z1 + -21) / 2], [x1 - x0, 0.5, z1 + 21], WOOD, wood);
  box([(-21 + x1) / 2, up - 0.5, (z0 + -21) / 2], [x1 + 21, 0.5, -21 - z0], WOOD, wood);
  stairs({ axis: 'x', from: -31, to: -21, side: -22.5, width: 2.6, y1: up });
  // a rail upstairs so nobody walks off the open back by accident... mostly
  box([-16.5, up, z0 + 0.2], [9, 1.1, 0.3], 0xa77a4b, wood);
  // pitched roof: two slopes and gable ends
  const pitch = 0.62, span = (z1 - z0) / 2 + 0.8, rise = Math.tan(pitch) * span;
  for (const s of [-1, 1])
    piece(new THREE.BoxGeometry(x1 - x0 + 1.6, 0.4, span / Math.cos(pitch)), ROOF, {
      at: [(x0 + x1) / 2, top + rise / 2, (z0 + z1) / 2 + (s * span) / 2],
      rot: [s * pitch, 0, 0],
      tex: 'wood', scale: 2,
    });
  box([(x0 + x1) / 2, top - 0.2, (z0 + z1) / 2], [x1 - x0, 0.4, z1 - z0], WOOD, wood); // ceiling, keeps the roof solid
  // window frames and a little porch
  for (const [wx, wy] of [[-28.5, 1.6], [-15.5, 1.6], [-28, 7.4], [-22, 7.4], [-16, 7.4]]) {
    box([wx, wy - 0.25, z1 + 0.35], [3.6, 0.25, 0.6], 0xffffff, { solid: false });
    box([wx, wy + 2.5, z1 + 0.3], [3.6, 0.2, 0.5], 0xffffff, { solid: false });
  }
  box([-22, 0, z1 + 1.2], [6, 0.3, 2.4], 0xa77a4b, wood);
  box([-22, 4.4, z1 + 1.2], [6.4, 0.25, 2.8], ROOF, { solid: false });
  // a tiny sofa and table inside, for cover
  box([-28, 0, -15], [5, 1.4, 2], 0x7aa0c9, { round: 0.3, rough: 0.9, tex: 'cloth', scale: 2 });
  box([-16, 0, -18.5], [3, 1.6, 3], 0xa77a4b, wood);
  box([-26, up, -15], [3.5, 1.5, 2], 0xd76d8a, { round: 0.25, tex: 'cloth', scale: 2 }); // a bed upstairs
}

/* ---------- south-east: the plastic playhouse ---------- */
function playhouseSE() {
  const x0 = 12, x1 = 32, z0 = 12, z1 = 24, h = 7, t = 0.6;
  const plastic = { rough: 0.35, round: 0.1 };
  // front, facing the street: a big doorway and round-cornered windows
  wall('x', z0, x0, x1, 0, h, t, PINK, [[20, 24, 0, 4.6], [14, 17.5, 1.8, 4.2], [26.5, 30, 1.8, 4.2]], plastic);
  wall('x', z1, x0, x1, 0, h, t, PINK, [[14, 19, 0, 4.6], [24, 30, 1.8, 4.2]], plastic);
  wall('z', x1, z0, z1, 0, h, t, PINK, [[15.5, 20.5, 1.8, 4.2]], plastic);
  wall('z', x0, z0, z1, 0, h, t, PINK, [[15.5, 20.5, 1.8, 4.2]], plastic);
  // a flat roof you can stand on, with a low wall round the edge
  box([(x0 + x1) / 2, h - 0.5, (z0 + z1) / 2], [x1 - x0, 0.5, z1 - z0], MINT, plastic);
  for (const [cx, cz, w, d] of [[22, z0 + 0.3, 20, 0.5], [22, z1 - 0.3, 20, 0.5], [x1 - 0.3, 18, 0.5, 12]])
    box([cx, h, cz], [w, 1.2, d], MINT, plastic);
  box([x0 + 0.3, h, 21], [0.5, 1.2, 6], MINT, plastic); // gap at the top of the slide
  // the slide up the west side, from the ground by the street to the roof
  const slideFrom = 25, slideTo = 12.5;
  piece(new THREE.BoxGeometry(2.8, 0.35, Math.hypot(slideFrom - slideTo, h) + 0.6), 0xf2c230, {
    at: [x0 - 1.6, h / 2, (slideFrom + slideTo) / 2],
    rot: [Math.atan2(h, slideFrom - slideTo), 0, 0],
    rough: 0.25,
  });
  for (const s of [-1, 1])
    piece(new THREE.BoxGeometry(0.25, 0.7, Math.hypot(slideFrom - slideTo, h) + 0.6), 0xf2c230, {
      at: [x0 - 1.6 + s * 1.4, h / 2 + 0.4, (slideFrom + slideTo) / 2],
      rot: [Math.atan2(h, slideFrom - slideTo), 0, 0],
      rough: 0.25,
    });
  ramp({ axis: 'z', from: slideFrom, to: slideTo, y0: 0, y1: h, side: x0 - 1.6, width: 2.6, solid: true });
  // inside: a little plastic kitchen and a table
  box([30, 0, 21], [3, 3.2, 4], 0xffffff, plastic);
  box([21, 0, 19], [4, 1.5, 3], 0xf2c230, plastic);
  // a door canopy
  box([22, 5, z0 - 0.9], [6, 0.3, 1.8], MINT, { solid: false, rough: 0.35 });
}

/* ---------- south-west: the cardboard-box fort ---------- */
function boxFortSW() {
  const x0 = -32, x1 = -16, z0 = 12, z1 = 24, h = 6, t = 0.4;
  const card = { tex: 'cloth', scale: 4, rough: 0.95 };
  // flaps cut for a door and window slits
  wall('x', z0, x0, x1, 0, h, t, CARD, [[-26, -22, 0, 4.2], [-31, -28, 2.2, 3.6], [-20, -17, 2.2, 3.6]], card);
  wall('x', z1, x0, x1, 0, h, t, CARD, [[-24, -19, 0, 4.2]], card);
  wall('z', x1, z0, z1, 0, h, t, CARD, [[15, 19, 0, 4.2]], card);
  wall('z', x0, z0, z1, 0, h, t, CARD, [[16, 20, 2.2, 3.6]], card);
  // the lid, folded shut: walkable on top
  box([(x0 + x1) / 2, h - 0.3, (z0 + z1) / 2], [x1 - x0, 0.3, z1 - z0], 0xb88f60, card);
  // flaps sticking up at the corners, and a marker-drawn sign
  for (const [fx, fz, yaw] of [[-31.5, 12.5, 0.6], [-16.5, 23.5, 0.6 + PI]]) box([fx, h, fz], [3, 2.2, 0.2], 0xb88f60, { ...card, yaw, solid: false });
  // a stack of alphabet blocks to climb onto the lid
  stackOfBlocks(-33.2, 22, 3);
  // inside: a juice box and a stuffed cushion to hide behind
  box([-28, 0, 20], [2.2, 3.4, 1.6], 0x54b0e0, { rough: 0.6 });
  box([-21, 0, 16], [4, 1.4, 3], 0xb64a7c, { round: 0.5, tex: 'cloth', scale: 2, rough: 1 });
}

/** Blocks stacked like steps, tallest at z, getting lower toward -z (dir 1) or +z (dir -1). */
function stackOfBlocks(x, z, n, dir = 1) {
  const colors = [BLOCK_RED, 0x2f7fd6, 0xf2c230, 0x3aa75a];
  for (let i = 0; i < n; i++)
    for (let k = 0; k <= i; k++) {
      box([x, k * 2, z - dir * (n - 1 - i) * 2.1], [2, 2, 2], colors[(i + k) % 4], { round: 0.12, tex: 'wood', scale: 2, rough: 0.6 });
    }
}

/* ---------- north-east: the block fire station ---------- */
function fireStationNE() {
  const x0 = 12, x1 = 32, z0 = -24, z1 = -12, h = 6, t = 0.6;
  const block = { tex: 'wood', scale: 2, rough: 0.6 };
  // a big open bay facing the street, a side door, windows at the back
  wall('x', z1, x0, x1, 0, h, t, BLOCK_RED, [[15, 23, 0, 4.6], [26, 29.5, 1.8, 3.9]], block);
  wall('x', z0, x0, x1, 0, h, t, BLOCK_RED, [[16, 20, 1.8, 3.9], [24, 28, 0, 4.2]], block);
  wall('z', x0, z0, z1, 0, h, t, BLOCK_RED, [[-20.5, -16.5, 1.8, 3.9]], block);
  wall('z', x1, z0, z1, 0, h, t, BLOCK_RED, [[-16.5, -13, 0, 4.2]], block);
  box([(x0 + x1) / 2, h - 0.4, (z0 + z1) / 2], [x1 - x0, 0.4, z1 - z0], 0xf2c230, block); // flat roof
  for (const [cx, cz, w, d] of [[22, z1 - 0.3, 20, 0.5], [22, z0 + 0.3, 20, 0.5], [x0 + 0.3, -18, 0.5, 12]]) box([cx, h, cz], [w, 1, d], 0xf2c230, block);
  // a hose tower at the back corner
  box([30.5, h, -22.5], [3, 5, 3], BLOCK_RED, block);
  box([30.5, h + 5, -22.5], [3.6, 0.6, 3.6], 0xf2c230, block);
  // the mirror of the box fort's steps: climb to the roof from the east lane
  stackOfBlocks(33.2, -22, 3, -1);
  // the fire engine, parked in the bay
  toyTruck(19, -18, PI / 2, BLOCK_RED, true);
  box([28, 0, -15], [3, 1.4, 2.4], 0x2f7fd6, block); // a toolbox
}

/** A chunky plastic truck: body, cab, wheels. ladder adds a ladder on top. */
function toyTruck(x, z, yaw, color, ladder = false) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
  const body = { rough: 0.35, round: 0.2 };
  const [bx, bz] = at(-0.8, 0);
  box([bx, 0.6, bz], [5.2, 2.2, 2.8], color, { ...body, yaw });
  const [cx, cz] = at(2.6, 0);
  box([cx, 0.6, cz], [2, 2.8, 2.7], color, { ...body, yaw });
  const [gx, gz] = at(3.05, 0);
  box([gx, 2.1, gz], [1.2, 1, 2.5], 0x9fd3f0, { solid: false, yaw, rough: 0.1 });
  for (const dx of [-2.4, 0.4, 2.7])
    for (const dz of [-1.35, 1.35]) {
      const [wx, wz] = at(dx, dz);
      piece(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 18).rotateX(PI / 2), 0x25262b, { at: [wx, 0.62, wz], rot: [0, yaw, 0], rough: 0.8 });
    }
  if (ladder) {
    const [lx, lz] = at(-0.8, 0);
    box([lx, 2.8, lz], [5.6, 0.25, 1], 0xe8e8e8, { solid: false, yaw, rough: 0.4 });
  }
}

/* ---------- the middle ---------- */
function roundabout() {
  // a ring of flower beds with four gaps: crouch behind it, or step in to take the flag
  const R = 5.2;
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 0) continue; // gaps north, east, south and west
    const a = ((i + 0.5) / 16) * PI * 2;
    const x = Math.cos(a) * R, z = Math.sin(a) * R;
    box([x, 0, z], [2.2, 1.15, 1.2], 0x8a6a4a, { yaw: -a + PI / 2, tex: 'wood', scale: 2, rough: 0.8 });
    for (let f = 0; f < 3; f++) {
      const fa = a + (f - 1) * 0.08;
      piece(new THREE.SphereGeometry(0.32, 10, 8), [0xe2483a, 0xf2c230, 0xf2a6c0][(i + f) % 3], {
        at: [Math.cos(fa) * R, 1.35, Math.sin(fa) * R],
        rough: 0.6,
      });
    }
    piece(new THREE.BoxGeometry(2, 0.12, 1), 0x3aa75a, { at: [x, 1.2, z], rot: [0, -a + PI / 2, 0], rough: 0.9 });
  }
  // a toy lamp post on each side of the street
  for (const [x, z] of [[-9, -6], [9, 6]]) {
    can([x, 0, z], 0.25, 7, 0x2b2d33, { rough: 0.4, sides: 12 });
    box([x, 7, z], [1.2, 0.9, 1.2], 0xfff2c0, { solid: false, glow: 1.4 });
  }
}

function cars() {
  toyTruck(-9, 7, 0.25, 0x2f7fd6); // a blue dump truck, Green's side of the street
  toyTruck(9, -7, PI + 0.25, 0x3aa75a); // a green one, Tan's side
  // a little racer by each flank
  for (const [x, z, yaw, color] of [[-31, -4, 0, 0xf2c230], [31, 4, PI, 0xf2c230]]) {
    box([x, 0.3, z], [3.6, 1.1, 1.8], color, { yaw, round: 0.3, rough: 0.3 });
    box([x, 1.4, z], [1.6, 0.7, 1.5], 0x9fd3f0, { yaw, solid: false, rough: 0.1 });
  }
}

/* ---------- popsicle-stick fences round the front yards ---------- */
function fences() {
  const run = (z, from, to, skip) => {
    for (let x = from; x < to; x += 0.75) {
      if (x > skip[0] && x < skip[1]) continue;
      box([x + 0.3, 0, z], [0.55, 1.5, 0.15], 0xe9cf9e, { solid: false, round: 0.2, tex: 'wood', scale: 1 });
    }
    // the rails, and one collider per stretch
    for (const [a, b] of [[from, skip[0]], [skip[1], to]]) {
      if (b - a < 0.5) continue;
      for (const y of [0.4, 1.0]) box([(a + b) / 2, y, z + 0.12], [b - a, 0.16, 0.1], 0xe9cf9e, { solid: false, tex: 'wood', scale: 1 });
      addCollider((a + b) / 2, 0, z, b - a, 1.3, 0.35);
    }
  };
  run(-8.5, -32, -12, [-25, -19]); // the dollhouse's front yard
  run(8.5, 12, 32, [19, 25]); // the playhouse's
  // short sections on the other two corners
  run(8.5, -32, -16, [-27, -21]);
  run(-8.5, 16, 32, [21, 27]);
}

/* ---------- everything else ---------- */
function extras() {
  // the toy chest for Broken Toys, by the west wall
  box([-38.5, 0, 13], [3.2, 2.4, 5], 0x2f6fb0, { round: 0.2, rough: 0.5 });
  box([-38.5, 2.4, 13], [3.4, 0.5, 5.2], 0xd8402e, { round: 0.2, rough: 0.5, solid: false });
  // alphabet blocks for cover down both flanks
  const colors = [BLOCK_RED, 0x2f7fd6, 0xf2c230, 0x3aa75a];
  for (const [x, z, i] of [[-38, -2, 0], [-36, 4, 1], [38, 2, 2], [36, -4, 3], [-38, 22, 2], [38, -22, 0]])
    box([x, 0, z], [2.6, 2.6, 2.6], colors[i], { round: 0.15, tex: 'wood', scale: 2, rough: 0.6 });
  // a beach ball and a toy drum
  piece(new THREE.SphereGeometry(1.6, 24, 16), 0xf6f1e6, { at: [-6, 1.6, -24] });
  can([6, 0, 24], 1.7, 2, 0xd8402e, { rough: 0.4 });
  box([6, 2, 24], [3.6, 0.15, 3.6], 0xf3ead6, { solid: false });
}
