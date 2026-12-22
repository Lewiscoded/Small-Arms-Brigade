/**
 * Map 1: the Bedroom, about 2003.
 *
 * Three lanes run north to south (Tan starts north by the window, Green starts south by the door):
 *   west    under and on top of the bed
 *   middle  the road rug and the brick fort
 *   east    the desk and the TV stand
 *
 * x runs west (-42) to east (42), z runs north (-32) to south (32). A soldier is 1.8 tall.
 */
import * as THREE from 'three';
import { on } from '../../core/util.js';
import { scene } from '../../render/renderer.js';
import { PICTURES, getTexture, rugTexture } from '../../render/textures.js';
import { mat } from '../../render/materials.js';
import { sunbeams } from '../../render/atmosphere.js';
import { addCollider, ROOM } from '../collision.js';
import { book, bookStairs, box, brick, can, currentGroup, finish, log, picture, piece, ramp } from '../builders.js';

const PI = Math.PI;
const WOOD = 0xb98350,
  DARK_WOOD = 0x7c4f2d,
  BEIGE = 0xd9cfb6,
  INK = 0x2a2c31;

export const bedroom = {
  id: 'bedroom',
  name: 'The Bedroom',
  // drawn under everything on the minimap: the rug
  floorMarks: [[-13.5, -18.5, 27, 37, '#5a6a48']],
  build,
  // where each team starts a match: [x, z] ranges
  bases: [
    { x: [-13, 12], z: [26.5, 30.5] }, // Green, south
    { x: [-14, 0], z: [-30.5, -25] }, // Tan, north
  ],
  // Domination: under the bed, inside the brick fort, on the desk
  flags: [{ id: 'A', x: -30.5, y: 0, z: -4.6 }, { id: 'B', x: -1.2, y: 0, z: 0 }, { id: 'C', x: 31.8, y: 10, z: 0.2 }],
  // ammo crates: under the bed, on the desk, by the toy chest, by the door
  crates: [[-25, 0, -21], [34, 10, -18], [-2, 0, -26], [-6, 0, 23]],
  chest: { x: 8, z: -25 }, // where you stand to use the toy chest
  // respawn spots, picked by how safe they are right now
  spawns: [
    [-38, 0, -12], [-21, 0, 6], [-30, 0, 10], [-38, 0, -26], [-24, 0, -30], [-12, 0, -28], [-3, 0, -29],
    [20, 0, -29], [36, 0, -27], [30, 0, -6], [37, 0, -9], [38, 0, 14], [18, 0, 30], [10, 0, 29], [-4, 0, 29],
    [-14, 0, 27], [-18, 0, 20], [16, 0, 12], [-36, 9, -10], [-24, 9, 6], [38, 10, -16], [26, 5, 28],
  ],
};

function build() {
  shell();
  bed();
  underBed();
  rug();
  fort();
  middle();
  desk();
  tvCorner();
  clutter();
  finish();
}

/* ---------- walls, floor, window, door ---------- */
function shell() {
  const { x: X, z: Z, h: H } = ROOM;
  const plane = (w, h, at, rot, color, tex, scale, cast = false) =>
    piece(new THREE.PlaneGeometry(w, h), color, { at, rot, tex, scale, rough: tex === 'floor' ? 0.32 : 0.9, cast });
  plane(X * 2, Z * 2, [0, 0, 0], [-PI / 2, 0, 0], 0xc48a55, 'floor', 22);
  // the north wall, built around the window: it and the ceiling block the sun, so light only comes in
  // through the glass and lands as a bright patch on the floor
  const [w0, w1, wb, wt] = [-2, 18, 13, 35];
  plane(w0 + X, H, [(w0 - X) / 2, H / 2, -Z], [0, 0, 0], 0x7fa8cf, 'wall', 8, true);
  plane(X - w1, H, [(w1 + X) / 2, H / 2, -Z], [0, 0, 0], 0x7fa8cf, 'wall', 8, true);
  plane(w1 - w0, wb, [(w0 + w1) / 2, wb / 2, -Z], [0, 0, 0], 0x7fa8cf, 'wall', 8, true);
  plane(w1 - w0, H - wt, [(w0 + w1) / 2, (H + wt) / 2, -Z], [0, 0, 0], 0x7fa8cf, 'wall', 8, true);
  plane(X * 2, H, [0, H / 2, Z], [0, PI, 0], 0x7fa8cf, 'wall', 8);
  plane(Z * 2, H, [-X, H / 2, 0], [0, PI / 2, 0], 0x7fa8cf, 'wall', 8);
  plane(Z * 2, H, [X, H / 2, 0], [0, -PI / 2, 0], 0x7fa8cf, 'wall', 8);
  plane(X * 2, Z * 2, [0, H, 0], [PI / 2, 0, 0], 0xf2ece0, 'wall', 8, true);

  // baseboards, and a wallpaper border with rockets' worth of color
  const trim = { solid: false, rough: 0.5, cast: false };
  for (const s of [-1, 1]) {
    box([0, 0, s * (Z - 0.2)], [X * 2, 3, 0.4], 0xf4efe4, trim);
    box([s * (X - 0.2), 0, 0], [0.4, 3, Z * 2], 0xf4efe4, trim);
    box([0, 25, s * (Z - 0.05)], [X * 2, 2.6, 0.1], 0xf0c23c, trim);
    box([s * (X - 0.05), 25, 0], [0.1, 2.6, Z * 2], 0xf0c23c, trim);
    box([0, 25.8, s * (Z - 0.1)], [X * 2, 1, 0.1], 0xd1432f, trim);
    box([s * (X - 0.1), 25.8, 0], [0.1, 1, Z * 2], 0xd1432f, trim);
  }

  // window, north wall
  const sky = picture(PICTURES.sky(), [8, 24, -Z - 0.6], [20, 22], [0, 0, 0], 2.4);
  on('night', (dark) => sky.material.color.set(dark ? 0x16264f : 0xffffff).multiplyScalar(dark ? 1 : 2.4));
  const frame = { ...trim, cast: true, round: 0.12 };
  for (const [x, w] of [[-2.6, 1.2], [8, 0.7], [18.6, 1.2]]) box([x, 12.4, -Z + 0.5], [w, 23.4, 0.8], 0xffffff, frame);
  for (const y of [12.4, 23.6, 34.8]) box([8, y, -Z + 0.5], [22, 1, 0.8], 0xffffff, frame);
  box([8, 11.6, -Z + 1.2], [25, 0.8, 2.4], 0xffffff, frame);
  sunbeams([[-2, 7.65, 13.4, 23.6], [8.35, 18, 13.4, 23.6], [-2, 7.65, 24.6, 34.8], [8.35, 18, 24.6, 34.8]], -Z + 0.95);
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++)
      piece(new THREE.CylinderGeometry(0.75, 0.9, 27, 10), 0x2f5aa8, {
        at: [8 + s * (12.4 + i * 1.15), 24, -Z + 1.1], tex: 'cloth', rough: 0.95, scale: 3, cast: true,
      });

  // door, south wall
  box([-2, 0, Z - 0.5], [17, 36, 0.6], 0xf4efe4, trim);
  box([-2, 0, Z - 0.8], [14.4, 34.4, 0.7], 0xe4d9c4, { ...trim, tex: 'wood' });
  for (const [dx, y, h] of [[-3.4, 3, 12], [3.4, 3, 12], [-3.4, 18, 13], [3.4, 18, 13]])
    box([-2 + dx, y, Z - 1.2], [5, h, 0.3], 0xd9ccb2, { ...trim, round: 0.14 });
  piece(new THREE.SphereGeometry(0.95, 20, 14), 0xd9a83a, { at: [3.6, 16, Z - 2], metal: 0.8, rough: 0.25 });

  picture(PICTURES.posterSkate(), [-X + 0.12, 25, 2], [13, 17.5], [0, PI / 2, 0.02]);
  picture(PICTURES.posterSpace(), [-26, 25, -Z + 0.12], [12, 16.5], [0, 0, -0.03]);
  picture(PICTURES.drawing(), [X - 0.12, 23.5, -16], [11, 8], [0, -PI / 2, 0.04]);
  picture(PICTURES.drawing(), [-22, 19, Z - 0.12], [9, 7], [0, PI, -0.05]);
}

/* ---------- west lane ---------- */
function bed() {
  const frame = { tex: 'wood', rough: 0.5 };
  // mattress top is y 9, and it's 5.5 clear underneath
  box([-30, 5.5, -8], [24, 1, 40], DARK_WOOD, { tex: 'wood', rough: 0.95 });
  box([-30, 6.5, -8], [23.4, 2.3, 39.4], 0xf3efe6, { tex: 'cloth', round: 0.8, rough: 0.95 });
  for (const [x, z] of [[-40.8, 10.8], [-19.2, 10.8], [-40.8, -26.8], [-19.2, -26.8]])
    box([x, 0, z], [1.8, 5.5, 1.8], DARK_WOOD, frame);
  box([-30, 5.5, -28.7], [25, 12, 1.4], DARK_WOOD, { ...frame, round: 0.4 });
  box([-30, 5.5, 12.5], [25, 1.6, 1], DARK_WOOD, { ...frame, solid: false });

  // plaid blanket, with folds you can hide behind
  box([-30, 8.7, -1], [24.2, 0.3, 25.6], 0xc63c30, { tex: 'plaid', rough: 0.95, scale: 5 });
  for (const [x, z, w, yaw] of [[-35, 3, 8, 0.35], [-25, -5, 7, -0.4], [-33, -11.5, 9, 0.08]])
    box([x, 8.9, z], [w, 1.5, 1.7], 0xc63c30, { tex: 'plaid', round: 0.7, rough: 0.95, scale: 5, yaw });
  // pillows
  for (const [x, yaw] of [[-36, 0.08], [-24.6, -0.14]])
    box([x, 8.9, -23.2], [10, 2.6, 6.4], 0x4f7fc4, { tex: 'cloth', round: 1.25, rough: 0.95, yaw });
  // teddy bear, king of the hill
  const fur = { tex: 'cloth', rough: 1, scale: 2 };
  const ball = (r, at, c = 0x9a6a3c) => piece(new THREE.SphereGeometry(r, 22, 16), c, { ...fur, at });
  ball(2, [-30.4, 10.8, -18]);
  ball(1.5, [-30.4, 13.6, -17.8]);
  ball(0.55, [-31.6, 14.8, -17.9]);
  ball(0.55, [-29.2, 14.8, -17.9]);
  ball(0.7, [-30.4, 13.3, -16.6], 0xd8b07c);
  for (const s of [-1, 1]) {
    ball(0.8, [-30.4 + s * 1.6, 9.6, -16.2]);
    ball(0.65, [-30.4 + s * 2, 11.4, -17.2]);
    piece(new THREE.SphereGeometry(0.17, 10, 8), 0x15110d, { at: [-30.4 + s * 0.55, 14, -16.45], rough: 0.1 });
  }
  addCollider(-30.4, 9, -17.8, 0, 6, 0, 0, 2);

  // way up from the south: every book in the house
  bookStairs({ axis: 'z', from: 28.2, to: 12, y1: 9, side: -25, width: 4 });
  // way up from the rug: the blanket hanging off the side
  blanketRamp();

  // nightstand with an alarm clock and lamp
  box([-36.5, 0, 22], [10, 8.5, 9], DARK_WOOD, frame);
  for (const y of [1, 4.8]) box([-31.4, y, 22], [0.3, 3, 8], 0x8f5f38, { ...frame, solid: false });
  for (const y of [2.5, 6.3]) piece(new THREE.SphereGeometry(0.4, 12, 8), 0xd9a83a, { at: [-31, y, 22], metal: 0.8, rough: 0.3 });
  box([-35, 8.5, 24], [5, 2.4, 2.6], INK, { round: 0.3 });
  picture(PICTURES.label('3:47', '#1a0605', '#ff3a22'), [-32.45, 9.8, 24], [2.2, 1.5], [0, PI / 2, 0], 1.3);
  can([-38, 8.5, 20], 1.6, 0.5, 0xe8e2d2);
  can([-38, 9, 20], 0.35, 4, 0xe8e2d2);
  piece(new THREE.CylinderGeometry(1.8, 3.2, 3.6, 24, 1, true), 0xffe2a8, { at: [-38, 14.2, 20], glow: 0.9 });
}

function blanketRamp() {
  const z0 = -3, z1 = -22, y1 = 9, x = -16.1, w = 3.6;
  const len = Math.hypot(z1 - z0, y1);
  piece(new THREE.BoxGeometry(w, 0.4, len), 0xc63c30, {
    at: [x, y1 / 2 - 0.15, (z0 + z1) / 2], rot: [Math.atan2(y1, z0 - z1), 0, 0], tex: 'plaid', rough: 0.95, scale: 5,
  });
  ramp({ axis: 'z', from: z0, to: z1, y0: 0, y1, side: x, width: w });
  // landing that meets the mattress
  box([x, 8.6, -24], [w, 0.4, 4], 0xc63c30, { tex: 'plaid', rough: 0.95, scale: 5 });
  box([x + 1.2, 0, -25.2], [0.7, 8.6, 0.7], 0x8f5f38, { tex: 'wood' });
}

function underBed() {
  // shoebox fort
  box([-35.5, 0, -19], [8, 3.6, 5], 0xd35c2c, { yaw: 0.12 });
  box([-35.5, 3.6, -19], [8.4, 0.9, 5.4], 0xf1ede2, { yaw: 0.12 });
  picture(PICTURES.label('SIZE 4', '#d35c2c', '#ffffff'), [-35.2, 1.9, -16.42], [4, 2], [0, 0.12, 0]);
  // storage bin
  box([-37, 0, -2], [7, 4, 9], 0x4a86c9, { rough: 0.25, round: 0.3 });
  box([-37, 4, -2], [7.6, 0.6, 9.6], 0xe9eef2, { rough: 0.3 });
  book([-27, 0, -14], [5, 1.2, 4], 0x3c7d43, { yaw: 0.5 });
  book([-27.2, 1.2, -14.2], [4.6, 0.9, 3.8], 0xd8962b, { yaw: 0.2 });
  brick([-24, 0, -3], 4, 2, 0x2c6fd0, 1.2, { yaw: 0 });
  brick([-25, 1.2, -3], 2, 2, 0xe8c22c);
  brick([-29, 0, 3.5], 2, 4, 0xd1352b);
  box([-31, 0, -8], [2, 2, 2], 0xf3dfb8, { yaw: 0.4, tex: 'wood' });
  // lost sock
  box([-23, 0, 9], [4.6, 1.3, 1.9], 0xe9e4da, { yaw: 0.5, round: 0.6, tex: 'cloth', rough: 1 });
  box([-21.9, 0, 10.6], [2, 1.1, 3], 0xd1432f, { yaw: 0.5, round: 0.5, tex: 'cloth', rough: 1, solid: false });
  // flashlight, left on
  log([-33, 0, 8.5], 0.75, 6, 0xd9b51c, { yaw: -0.5 });
  piece(new THREE.CylinderGeometry(1.15, 0.8, 1.5, 22), INK, { at: [-29.9, 1.1, 10.2], rot: [0, -0.5, -PI / 2] });
  piece(new THREE.CircleGeometry(1, 22), 0xfff2c4, { at: [-29.2, 1.1, 10.6], rot: [0, PI / 2 - 0.5, 0], glow: 3 });
  const beam = new THREE.PointLight(0xffd999, 34, 22, 1.7);
  beam.position.set(-27, 2.4, 2);
  const cool = new THREE.PointLight(0x9cc4ff, 16, 20, 1.7);
  cool.position.set(-32, 3.5, -13);
  currentGroup().add(beam, cool);
}

/* ---------- middle lane ---------- */
function rug() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(27, 37), mat(0xffffff, { map: rugTexture(), rough: 1, env: 0.35 }));
  // carpet fuzz: a fine bump that catches the low sun
  m.material.bumpMap = getTexture('fibers').clone();
  m.material.bumpMap.repeat.set(9, 12);
  m.material.bumpMap.needsUpdate = true;
  m.material.bumpScale = 2.2;
  m.rotation.x = -PI / 2;
  m.position.set(0, 0.07, 0);
  m.receiveShadow = true;
  currentGroup().add(m);
  box([0, 0, 0], [27.4, 0.06, 37.4], 0x8c2a20, { solid: false, tex: 'cloth', rough: 1 });
}

function fort() {
  const RED = 0xd1352b, BLUE = 0x2c6fd0, YELLOW = 0xf2c522, GREEN = 0x35a04a, WHITE = 0xeeeae0;
  const colors = [RED, YELLOW, BLUE];
  // a wall of bricks: center, size, rows
  const wall = (x, z, w, d, rows, shift = 0) => {
    for (let r = 0; r < rows; r++) brick([x, r * 1.2, z], w, d, colors[(r + shift) % 3], 1.2, { studs: r === rows - 1 });
  };
  wall(-3.75, 5, 4.5, 1, 3); // south, door in the middle
  wall(3.75, 5, 4.5, 1, 2, 1);
  wall(-3.75, -5, 4.5, 1, 3, 2); // north
  wall(3.75, -5, 4.5, 1, 2);
  wall(-5.5, 2.9, 1, 3.2, 3, 1); // west, door in the middle
  wall(-5.5, -2.9, 1, 3.2, 3);
  wall(5.5, 3, 1, 3, 2, 2); // east, window in the middle
  wall(5.5, -3, 1, 3, 2, 2);
  brick([5.5, 0, 0], 1, 3, GREEN);

  // upstairs
  box([-1.8, 3.6, 0], [8.4, 0.6, 11], WHITE, { rough: 0.3 });
  for (const [x, z] of [[-5.4, 4.9], [-2.6, 4.9], [0.6, 4.9], [-5.4, -4.9], [-2.6, -4.9], [0.6, -4.9]])
    brick([x, 4.2, z], 1.2, 1.2, z > 0 ? GREEN : BLUE);
  for (const z of [-2, 2]) brick([-5.4, 4.2, z], 1.2, 1.6, RED);
  // stairs
  for (let i = 0; i < 8; i++) {
    const top = (i + 1) * 0.525;
    box([3.7, 0, 2.35 - i * 0.9], [2.6, top, 0.92], i % 2 ? YELLOW : GREEN, { rough: 0.3 });
  }
  // flag
  can([-5.4, 5.4, -4.9], 0.1, 5, 0xdddddd, { solid: false });
  box([-4, 8.6, -4.9], [2.7, 1.7, 0.08], YELLOW, { solid: false });
}

function letterBlock(x, z, y, yaw, letters, color, size = 2) {
  box([x, y, z], [size, size, size], 0xf3dfb8, { yaw, round: 0.12, tex: 'wood' });
  for (let i = 0; i < 4; i++) {
    const a = yaw + (i * PI) / 2;
    const r = size / 2 + 0.015;
    picture(PICTURES.letter(letters[i % letters.length], color), [x + Math.sin(a) * r, y + size / 2, z + Math.cos(a) * r], [size * 0.86, size * 0.86], [0, a, 0]);
  }
}

function middle() {
  // alphabet blocks
  letterBlock(9.5, -12, 0, 0.3, 'ABC', '#d1352b');
  letterBlock(11.8, -11, 0, -0.2, 'LSJ', '#2c6fd0');
  letterBlock(10.6, -11.6, 2, 0.1, 'XYZ', '#35a04a');
  letterBlock(-10, -10.5, 0, -0.35, 'DEF', '#35a04a');
  letterBlock(10.4, 13.5, 0, 0.6, 'GHK', '#d8962b');
  letterBlock(-9.4, 14.6, 0, 0.2, 'SAB', '#d1352b');
  letterBlock(-7.2, 15.2, 0, -0.3, 'NOP', '#2c6fd0');
  letterBlock(-8.4, 14.8, 2, 0.5, 'QRT', '#35a04a');

  // soda can
  can([-12.2, 0, 1.4], 1.5, 5.6, 0xd42f2f, { metal: 0.55, rough: 0.28 });
  can([-12.2, 5.6, 1.4], 1.3, 0.2, 0xcfd3d6, { metal: 0.9, rough: 0.3, solid: false });
  can([-12.2, 2.2, 1.4], 1.53, 1.1, 0xf6f2ea, { metal: 0.4, rough: 0.3, solid: false });

  // board games by the north wall
  box([-7.5, 0, -19], [7, 1.1, 6], 0x2c7a78, { yaw: 0.25 });
  picture(PICTURES.label('ROBO RALLY-O', '#2c7a78', '#ffe04a'), [-7.5, 1.13, -19], [6.4, 5.2], [-PI / 2, 0.25, 0]);
  box([-7.2, 1.1, -19.2], [5.4, 1, 5], 0xd8962b, { yaw: -0.12 });
  picture(PICTURES.label('SWAMP QUEST', '#d8962b', '#4a1e5c'), [-7.2, 2.13, -19.2], [5, 4.6], [-PI / 2, -0.12, 0]);

  // toy chest
  box([8, 0, -28.6], [13, 5, 6], 0x3f7fb8, { tex: 'wood', round: 0.15 });
  box([8, 5, -28.6], [13.6, 0.8, 6.6], 0xd1432f, { tex: 'wood', round: 0.2 });
  picture(PICTURES.label('TOYS', '#3f7fb8', '#ffe04a'), [8, 2.6, -25.57], [7, 3.4]);

  // dominoes
  for (let i = 0; i < 5; i++) {
    const x = -2.5 + i * 1.5, z = 11.5 + Math.sin(i) * 0.35;
    box([x, 0, z], [0.4, 2.1, 1.1], 0xf4f0e6, { yaw: 0.15 * i - 0.2, rough: 0.3, round: 0.06 });
  }
  // crayons
  for (const [x, z, yaw, c] of [[3, -13, 0.5, 0xd1352b], [1.2, -14.8, -0.2, 0x35a04a], [-12, 20.5, 0.9, 0x7b45c9], [6.5, 9.6, -0.5, 0xf2701d]]) {
    log([x, 0.06, z], 0.42, 4, c, { yaw });
    const tip = [Math.cos(yaw) * 2.4, -Math.sin(yaw) * 2.4];
    piece(new THREE.CylinderGeometry(0.12, 0.38, 0.8, 16), c, { at: [x + tip[0], 0.48, z + tip[1]], rot: [0, yaw, -PI / 2] });
  }
  // rubber ball
  piece(new THREE.SphereGeometry(2.1, 32, 22), 0xe8512e, { at: [12.4, 2.1, 3.5], rough: 0.5 });
  piece(new THREE.CylinderGeometry(2.13, 2.13, 0.5, 40), 0xf4f0e6, { at: [12.4, 2.1, 3.5], rot: [0.5, 0, 0.3], rough: 0.5 });
  addCollider(12.4, 0, 3.5, 0, 4, 0, 0, 1.9);

  dumpTruck(7, 21);
  handheld(-12, -4.5);
  robot(-13, 9.5);

  // sneaker by the door
  const shoe = { yaw: 0.25, tex: 'cloth', rough: 0.9 };
  box([14.4, 0, 23.6], [3.4, 0.7, 8], 0xf4f0e6, { yaw: 0.25, round: 0.3 });
  box([14.4, 0.7, 23.6], [3, 1.5, 7.2], 0x2f5aa8, { ...shoe, round: 0.7 });
  box([15, 2, 25.6], [2.8, 2, 3.2], 0x2f5aa8, { ...shoe, round: 0.8 });
  for (let i = 0; i < 3; i++) box([14 + i * 0.22, 2.12, 21.8 + i * 0.9], [1.9, 0.22, 0.35], 0xffffff, { ...shoe, solid: false });

  // backpack slumped in the corner
  box([-17.5, 0, 27.5], [6, 6.5, 4], 0x3c7d43, { yaw: 0.2, round: 1.2, tex: 'cloth', rough: 1 });
  box([-17, 0.6, 25.4], [4.4, 3, 1.6], 0x2f6436, { yaw: 0.2, round: 0.5, tex: 'cloth', rough: 1, solid: false });

  // toy car track from the floor up to the desk
  const x0 = 4, x1 = 24, y1 = 10, z = -17.6, w = 3.4;
  const len = Math.hypot(x1 - x0, y1), tilt = Math.atan2(y1, x1 - x0);
  const part = (dz, size, c, dy) =>
    piece(new THREE.BoxGeometry(...size), c, { at: [(x0 + x1) / 2, y1 / 2 + dy, z + dz], rot: [0, 0, tilt], rough: 0.35 });
  part(0, [len, 0.25, w], 0xf2701d, -0.05);
  for (const s of [-1, 1]) part((s * w) / 2, [len, 0.65, 0.16], 0xd95a10, 0.12);
  ramp({ axis: 'x', from: x0, to: x1, y0: 0, y1, side: z, width: w, thick: 0.4 });
  for (const [x, h] of [[13, 4.1], [19, 7.1]]) brick([x, 0, z], 2, 2, 0x35a04a, h, { studs: false });
}

function dumpTruck(x, z) {
  const Y = 0xf2c01c;
  box([x, 1.1, z], [8, 0.7, 3.2], INK, { rough: 0.4 });
  box([x + 2.9, 1.8, z], [2.2, 2.5, 3.2], Y, { rough: 0.3, round: 0.25 });
  box([x + 3.4, 2.9, z], [1.35, 1, 2.7], 0x274052, { solid: false, rough: 0.1 });
  box([x - 1.2, 1.8, z], [5.4, 0.3, 3.4], Y, { rough: 0.3 });
  for (const s of [-1, 1]) box([x - 1.2, 2.1, z + s * 1.6], [5.4, 1.5, 0.25], Y, { rough: 0.3 });
  box([x + 1.4, 2.1, z], [0.3, 1.9, 3.2], Y, { rough: 0.3 });
  for (const dx of [-2.7, 2.6])
    for (const s of [-1, 1]) {
      piece(new THREE.CylinderGeometry(1.1, 1.1, 0.8, 22), 0x1b1b1d, { at: [x + dx, 1.1, z + s * 1.7], rot: [PI / 2, 0, 0], rough: 0.8 });
      piece(new THREE.CylinderGeometry(0.5, 0.5, 0.84, 16), 0xd1352b, { at: [x + dx, 1.1, z + s * 1.7], rot: [PI / 2, 0, 0], rough: 0.4 });
    }
  addCollider(x, 0, z, 7.8, 1.1, 3.6);
}

function handheld(x, z) {
  box([x, 0, z], [3.4, 1, 5.6], 0x7d5fc4, { round: 0.3, rough: 0.3 });
  box([x, 1, z - 1.1], [2.8, 0.06, 2.6], INK, { solid: false });
  picture(PICTURES.handheld(), [x, 1.08, z - 1.1], [2, 2], [-PI / 2, 0, 0], 0.8);
  box([x - 0.8, 1, z + 1.2], [1.1, 0.14, 0.36], INK, { solid: false });
  box([x - 0.8, 1, z + 1.2], [0.36, 0.14, 1.1], INK, { solid: false });
  for (const [a, b] of [[0.6, 1.5], [1.15, 1]]) can([x + a, 1, z + b], 0.28, 0.14, 0xd1352b, { solid: false });
}

function robot(x, z) {
  const S = { rough: 0.3, metal: 0.55 };
  for (const s of [-1, 1]) {
    box([x + s * 0.75, 0, z], [1, 2.2, 1.4], 0x8e98a3, { ...S, solid: false });
    box([x + s * 1.75, 2.6, z], [0.6, 2.4, 0.8], 0xd1352b, { ...S, solid: false, round: 0.2 });
  }
  box([x, 2.2, z], [2.8, 3, 1.9], 0xaab4bf, { ...S, solid: false, round: 0.15 });
  box([x, 3, z + 0.95], [1.9, 1.4, 0.12], 0x274052, { solid: false });
  for (let i = 0; i < 3; i++) can([x - 0.6 + i * 0.6, 4.6, z + 0.6], 0.14, 0.02, 0xffd84a, { solid: false });
  box([x, 5.2, z], [1.8, 1.4, 1.5], 0xaab4bf, { ...S, solid: false, round: 0.2 });
  for (const s of [-1, 1]) piece(new THREE.SphereGeometry(0.2, 12, 8), 0xff5a30, { at: [x + s * 0.42, 6, z + 0.76], glow: 2 });
  can([x, 6.6, z], 0.07, 0.8, 0xd1352b, { solid: false });
  addCollider(x, 0, z, 3, 6.6, 1.9);
}

/* ---------- east lane ---------- */
function desk() {
  const o = { tex: 'wood', rough: 0.45 };
  box([33, 9, -5], [18, 1, 30], WOOD, o);
  // drawers at both ends, knee space between them
  for (const [z, d] of [[-16, 8], [7, 6]]) {
    box([34, 0, z], [16, 9, d], WOOD, o);
    for (let i = 0; i < 3; i++) {
      box([25.9, 0.5 + i * 2.8, z], [0.3, 2.5, d - 0.7], 0xc9935e, { ...o, solid: false });
      piece(new THREE.SphereGeometry(0.35, 12, 8), 0x8c8f94, { at: [25.5, 1.75 + i * 2.8, z], metal: 0.9, rough: 0.25 });
    }
  }
  // under the desk: PC tower, power strip, bin
  box([38, 0, 1], [7, 7.6, 3.6], BEIGE, { round: 0.2, rough: 0.5 });
  box([34.45, 5.2, 1], [0.15, 0.7, 2.6], 0xb9ae94, { solid: false });
  box([34.45, 4.1, 1], [0.15, 0.5, 2.6], 0xb9ae94, { solid: false });
  piece(new THREE.SphereGeometry(0.16, 10, 8), 0x5dff6a, { at: [34.4, 2.4, 0.2], glow: 3 });
  box([29, 0, -8], [4.6, 0.9, 1.5], 0xf1ede2, { yaw: 0.3 });
  can([37, 0, -8.5], 2, 4.6, 0x3f4349, { top: 2.5, rough: 0.5 });

  // on top: CRT monitor facing the room
  box([37, 10, -5], [4.4, 0.7, 5], BEIGE, { round: 0.15 });
  box([37.2, 10.7, -5], [6.6, 6.4, 7.6], BEIGE, { round: 0.5, rough: 0.5 });
  box([33.85, 11.2, -5], [0.4, 5.4, 6.6], 0xc9bfa5, { solid: false, round: 0.15 });
  picture(PICTURES.desktop(), [33.62, 13.95, -5], [5.7, 4.5], [0, -PI / 2, 0], 1.1);
  // keyboard you can run along, and a mouse
  box([29.4, 10, -5], [3, 0.35, 8], BEIGE, { round: 0.1 });
  for (let r = 0; r < 4; r++)
    for (let k = 0; k < 12; k++)
      box([28.4 + r * 0.65, 10.35, -8.5 + k * 0.63], [0.5, 0.16, 0.5], 0xf1ead6, { solid: false });
  box([29.2, 10, 1.6], [2.4, 0.8, 1.5], BEIGE, { round: 0.38 });
  // books, pencil cup, lava lamp, cards
  book([39, 10, 6], [4.4, 1.2, 5], 0xb5352c, { yaw: 0.1 });
  book([39, 11.2, 6], [4, 1, 4.6], 0x1f7f86, { yaw: -0.1 });
  can([36, 10, 3], 1.1, 2.8, 0x2c5f9e, { rough: 0.3 });
  for (const [a, b, c, t] of [[0.3, 0.2, 0xf2c01c, 0.12], [-0.4, 0.1, 0xd1352b, -0.14], [0.1, -0.4, 0x35a04a, 0.05]])
    piece(new THREE.CylinderGeometry(0.17, 0.17, 5, 6), c, { at: [36 + a, 13, 3 + b], rot: [t, 0, t] });
  can([38.5, 10, -13], 1.1, 1.6, 0x9fa4ab, { top: 0.75, metal: 0.7, rough: 0.3 });
  piece(new THREE.CylinderGeometry(0.5, 0.8, 4.4, 20), 0xff4fa0, { at: [38.5, 13.8, -13], glow: 1.1 });
  can([38.5, 16, -13], 0.55, 0.9, 0x9fa4ab, { top: 0.35, metal: 0.7, rough: 0.3, solid: false });
  addCollider(38.5, 11.6, -13, 0, 5, 0, 0, 0.8);
  brick([30.5, 10, -15], 4, 2, 0xd1352b);
  brick([27, 10, -11.5], 2, 2, 0x2c6fd0);
  const lamp = new THREE.PointLight(0xff7ab8, 40, 16, 1.8);
  lamp.position.set(36, 14, -13);
  currentGroup().add(lamp);

  // desk chair out in the lane
  can([18, 0, -5], 0.7, 8, 0x6d7278, { metal: 0.7, rough: 0.35 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2 + 0.3;
    box([18 + Math.cos(a) * 2, 0.7, -5 - Math.sin(a) * 2], [4, 0.5, 0.8], INK, { yaw: a });
    piece(new THREE.SphereGeometry(0.5, 14, 10), 0x1b1b1d, { at: [18 + Math.cos(a) * 3.8, 0.5, -5 - Math.sin(a) * 3.8] });
  }
  box([18, 8, -5], [8, 1.6, 8], 0x2f5aa8, { round: 0.7, tex: 'cloth', rough: 0.95 });
  box([14.4, 11, -5], [1.4, 9, 7], 0x2f5aa8, { round: 0.6, tex: 'cloth', rough: 0.95, solid: false });
}

function tvCorner() {
  const o = { tex: 'wood', rough: 0.5 };
  // TV stand, open shelf underneath
  box([33, 4.4, 24], [18, 0.6, 12], DARK_WOOD, o);
  box([33, 0, 18.4], [18, 4.4, 0.8], DARK_WOOD, o);
  box([33, 0, 29.6], [18, 4.4, 0.8], DARK_WOOD, o);
  box([33.5, 0, 24], [0.8, 4.4, 10.4], DARK_WOOD, o);
  box([29, 0, 21.4], [4, 1.1, 3], INK, { round: 0.15, rough: 0.35 });
  // CRT TV
  box([36.6, 5, 24], [9.4, 9, 10.6], 0x3b3e44, { round: 0.5, rough: 0.45 });
  box([31.75, 5.6, 24], [0.4, 7.8, 9.6], 0x26282d, { solid: false, round: 0.15 });
  picture(PICTURES.tv(), [31.52, 9.9, 24], [8.2, 6.2], [0, -PI / 2, 0], 1.15);
  const glow = new THREE.PointLight(0x9a8cff, 50, 18, 1.8);
  glow.position.set(28, 9, 24);
  currentGroup().add(glow);
  // console on top of the stand, controller on the floor
  box([27.2, 5, 28], [3.6, 1, 3], 0xb9bec6, { round: 0.15, rough: 0.35 });
  can([27.2, 6, 28], 1.1, 0.12, 0x7d828a, { solid: false });
  box([14.5, 0, 17.6], [4, 0.9, 2], 0x9aa0a8, { yaw: 0.4, round: 0.4, rough: 0.35 });
  for (const [a, b, c] of [[1, 0.2, 0x35a04a], [1.4, -0.3, 0xd1352b], [-1.2, 0.1, INK]])
    can([14.5 + a, 0.9, 17.6 + b], 0.25, 0.12, c, { solid: false });
  // game cases
  for (let i = 0; i < 4; i++) box([38.6, 0, 13.4 + i * 0.75], [3.4, 4.4, 0.6], [0x2c6fd0, 0x35a04a, 0xd1352b, 0x2a2c31][i], { rough: 0.25 });

  bookStairs({ axis: 'x', from: 15, to: 24, y1: 5, side: 27, width: 3.6 });

  // ruler bridge from the TV stand up to the desk
  const z0 = 20.5, z1 = 9.8, y0 = 5, y1 = 10, x = 26, w = 3.2;
  const len = Math.hypot(z0 - z1, y1 - y0), tilt = Math.atan2(y1 - y0, z0 - z1);
  const at = [x, (y0 + y1) / 2, (z0 + z1) / 2];
  piece(new THREE.BoxGeometry(w, 0.25, len), 0xe3bb33, { at: [at[0], at[1] - 0.1, at[2]], rot: [tilt, 0, 0], rough: 0.4 });
  const top = picture(PICTURES.ruler(), [x, at[1] + 0.05, at[2]], [len, w]);
  top.rotation.set(0, 0, 0);
  top.quaternion
    .setFromEuler(new THREE.Euler(tilt, 0, 0))
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, PI / 2)));
  ramp({ axis: 'z', from: z0, to: z1, y0, y1, side: x, width: w, thick: 0.4 });
}

/* ---------- the stuff a kid leaves on the floor ---------- */
function clutter() {
  const Z = ROOM.z, X = ROOM.x;
  const decor = { solid: false };
  // under the bed: dust bunnies, a lost sock, loose change, a crayon that rolled away
  const fluff = (x, z, r) => {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.7, d = r * 0.45;
      piece(new THREE.IcosahedronGeometry(r * (0.5 + (i % 3) * 0.18), 1), 0xb7b1a7, { at: [x + Math.cos(a) * d, r * 0.35, z + Math.sin(a) * d], tex: 'cloth', rough: 1, scale: 1 });
    }
  };
  fluff(-38, -20, 0.9);
  fluff(-25.5, -12.5, 0.7);
  fluff(-40, 5, 0.8);
  fluff(-21, 9.5, 0.6);
  fluff(9, -29.5, 0.6); // and behind the toy chest
  // a sock: a lumpy tube with a stripe
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    piece(new THREE.SphereGeometry(0.62 - t * 0.08, 14, 10).scale(1, 0.55, 1), i === 1 || i === 2 ? 0xd1352b : 0xf2efe8, { at: [-24 + t * 4.2, 0.32, -24.5 + Math.sin(t * 2.4) * 1.2], tex: 'cloth', rough: 1, scale: 1.5 });
  }
  piece(new THREE.SphereGeometry(0.75, 14, 10).scale(1.2, 0.5, 1), 0xf2efe8, { at: [-19.4, 0.35, -23.3], tex: 'cloth', rough: 1, scale: 1.5 });
  const coin = (x, z, r, color, tilt = 0) => piece(new THREE.CylinderGeometry(r, r, 0.06, 28), color, { at: [x, 0.03 + tilt * r, z], rot: [tilt, 0, 0], metal: 0.85, rough: 0.35 });
  coin(-33, -12, 0.43, 0xc9ccd1);
  coin(-31.8, -11.2, 0.34, 0xc07a4a);
  coin(-20.5, -2.5, 0.43, 0xc9ccd1);
  coin(26, -30, 0.36, 0xc9ccd1);
  coin(-29, 30.2, 0.34, 0xc07a4a);
  const crayon = (x, z, yaw, color) => {
    piece(new THREE.CylinderGeometry(0.28, 0.28, 2.8, 10).rotateZ(PI / 2), color, { at: [x, 0.28, z], rot: [0, yaw, 0], rough: 0.65 });
    piece(new THREE.ConeGeometry(0.28, 0.55, 10).rotateZ(-PI / 2), color, { at: [x + Math.cos(yaw) * 1.67, 0.28, z - Math.sin(yaw) * 1.67], rot: [0, yaw, 0], rough: 0.65 });
    piece(new THREE.CylinderGeometry(0.29, 0.29, 1.6, 10).rotateZ(PI / 2), 0xf3ecd9, { at: [x - Math.cos(yaw) * 0.2, 0.28, z + Math.sin(yaw) * 0.2], rot: [0, yaw, 0], rough: 0.9 });
  };
  crayon(-40, -14.5, PI / 2, 0x2b6fd0);
  crayon(-41, 24.5 - 10, 0.3, 0xe0472c);
  crayon(40, -30, 2.6, 0x37b35a);
  // the sunny strip by the window: bricks that never made it into the fort, a pencil, two marbles
  const looseBrick = (x, z, yaw, color, w = 2, d = 1) => brick([x, 0, z], w * 0.57, d * 0.57, color, 0.41, { yaw, solid: false });
  looseBrick(2.5, -24.2, 0.3, 0xd1352b);
  looseBrick(5.8, -26.8, -0.6, 0xf2c522, 1, 1);
  looseBrick(-6.5, -25.6, 1.1, 0x2c6fd0, 2, 2);
  looseBrick(28, -24.4, 0.2, 0x35a04a);
  piece(new THREE.CylinderGeometry(0.13, 0.13, 6.2, 6).rotateZ(PI / 2), 0xf3c12a, { at: [14, 0.13, -24.6], rot: [0, 0.12, 0], rough: 0.55 });
  piece(new THREE.ConeGeometry(0.13, 0.4, 6).rotateZ(-PI / 2), 0xe8c99a, { at: [17.3, 0.13, -24.99], rot: [0, 0.12, 0], rough: 0.8 });
  piece(new THREE.CylinderGeometry(0.135, 0.135, 0.35, 10).rotateZ(PI / 2), 0xe8838f, { at: [10.7, 0.13, -24.2], rot: [0, 0.12, 0], rough: 0.9 });
  for (const [x, z, c] of [[-10, -24.4, 0x2c8fe0], [-8.6, -23.2, 0xe0472c]]) piece(new THREE.SphereGeometry(0.29, 24, 16), c, { at: [x, 0.29, z], rough: 0.05, metal: 0 });
  // trading cards and a bottle cap
  const card = (x, z, yaw, color) => {
    box([x, 0, z], [2.25, 0.02, 3.14], 0xf4efe4, { ...decor, yaw, cast: false });
    box([x, 0.02, z], [1.9, 0.01, 2.2], color, { ...decor, yaw, cast: false });
  };
  card(30, -27, 0.4, 0x2c6fd0);
  card(32.2, -26.2, -0.2, 0xd1352b);
  card(-28, 7, 1.2, 0x37b35a);
  card(4, 30.6, 0.1, 0xf2c522);
  can([22, 0, -31], 0.55, 0.22, 0xd1352b, { ...decor, metal: 0.6, rough: 0.35, sides: 21 });
  // a pencil along the south wall, and a paper clip
  piece(new THREE.CylinderGeometry(0.13, 0.13, 6.2, 6).rotateZ(PI / 2), 0x2b6fd0, { at: [-8, 0.13, Z - 1.3], rot: [0, -0.05, 0], rough: 0.55 });
  piece(new THREE.TorusGeometry(0.35, 0.035, 6, 20).scale(1, 2.2, 1).rotateX(PI / 2), 0xc9ccd1, { at: [24, 0.04, 30], metal: 0.9, rough: 0.3 });

  // an outlet with a glowing nightlight, a light switch by the door, and this month's calendar
  box([-X + 0.05, 3.2, 22], [0.1, 1.9, 1.2], 0xf4efe4, { solid: false, cast: false });
  box([-X + 0.2, 3.4, 22], [0.35, 1.5, 0.9], 0xfff4c0, { solid: false, glow: 1.6 });
  box([10.5, 15, Z - 0.05], [1.2, 1.9, 0.1], 0xf4efe4, { solid: false, cast: false });
  box([10.5, 15.65, Z - 0.15], [0.3, 0.6, 0.15], 0xf4efe4, { solid: false });
  picture(PICTURES.calendar(), [X - 0.12, 20, 10], [7, 9.8], [0, -PI / 2, -0.02]);
}
