/**
 * Gun models. Each gun is a list of simple parts, merged into one mesh. The barrel points down -Z and the
 * grip sits at the origin. The same model is used in your hands and in everyone else's.
 *
 *   ['box', width, height, depth, x, y, z, shade, tilt]
 *   ['rod', radius, length, x, y, z, shade]        a cylinder along the barrel
 *   ['ring', radius, x, y, z, shade]               a sight ring
 *
 * shade is how light the plastic is: 1 = the gun's color, lower = darker.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GUN_COLORS } from '../game/weapons.js';
import { plastic } from './materials.js';

const D = 0.28; // dark parts
const GUNS = {
  ar: {
    sight: 0.165, muzzle: 0.86, mag: 4,
    parts: [
      ['box', 0.06, 0.1, 0.36, 0, 0.05, -0.1, 1], ['box', 0.065, 0.075, 0.28, 0, 0.055, -0.42, D],
      ['rod', 0.013, 0.28, 0, 0.06, -0.7, 1], ['rod', 0.02, 0.06, 0, 0.06, -0.83, D],
      ['box', 0.045, 0.17, 0.07, 0, -0.08, -0.17, D, 0.2], ['box', 0.045, 0.13, 0.055, 0, -0.05, 0.02, D, -0.35],
      ['box', 0.045, 0.1, 0.2, 0, 0.03, 0.2, 1], ['box', 0.05, 0.14, 0.035, 0, 0.015, 0.31, D],
      ['box', 0.022, 0.035, 0.22, 0, 0.115, -0.1, D], ['ring', 0.024, 0, 0.165, 0, D], ['box', 0.02, 0.03, 0.02, 0, 0.13, 0, D],
      ['box', 0.008, 0.07, 0.012, 0, 0.13, -0.56, D], ['box', 0.03, 0.02, 0.02, 0, 0.1, -0.56, D],
    ],
  },
  smg: {
    sight: 0.135, muzzle: 0.56, mag: 3,
    parts: [
      ['box', 0.06, 0.095, 0.36, 0, 0.045, -0.12, 1], ['rod', 0.022, 0.16, 0, 0.05, -0.38, D], ['rod', 0.012, 0.1, 0, 0.05, -0.5, 1],
      ['box', 0.04, 0.24, 0.05, 0, -0.11, -0.2, D, 0.12], ['box', 0.045, 0.13, 0.055, 0, -0.05, 0.02, D, -0.3],
      ['box', 0.014, 0.014, 0.22, 0.022, 0.06, 0.16, D], ['box', 0.014, 0.014, 0.22, -0.022, 0.06, 0.16, D], ['box', 0.055, 0.12, 0.025, 0, 0.02, 0.27, D],
      ['ring', 0.024, 0, 0.135, 0, D], ['box', 0.018, 0.02, 0.02, 0, 0.1, 0, D], ['box', 0.008, 0.05, 0.012, 0, 0.11, -0.28, D],
      ['box', 0.035, 0.09, 0.035, 0, -0.03, -0.36, D],
    ],
  },
  shotgun: {
    sight: 0.12, muzzle: 0.92, slide: 3,
    parts: [
      ['box', 0.058, 0.09, 0.3, 0, 0.045, -0.08, 1], ['rod', 0.02, 0.62, 0, 0.065, -0.54, 1], ['rod', 0.017, 0.52, 0, 0.025, -0.48, D],
      ['rod', 0.034, 0.2, 0, 0.03, -0.46, D], ['box', 0.045, 0.1, 0.12, 0, 0.005, 0.1, D, -0.35], ['box', 0.045, 0.11, 0.24, 0, -0.02, 0.26, D, -0.1],
      ['box', 0.01, 0.018, 0.5, 0, 0.09, -0.5, 1], ['box', 0.012, 0.03, 0.012, 0, 0.107, -0.82, 2.5],
    ],
  },
  lmg: {
    sight: 0.185, muzzle: 1, mag: 4,
    parts: [
      ['box', 0.08, 0.12, 0.42, 0, 0.05, -0.12, 1], ['box', 0.07, 0.07, 0.2, 0, 0.05, -0.44, D], ['rod', 0.018, 0.46, 0, 0.065, -0.74, 1], ['rod', 0.027, 0.08, 0, 0.065, -0.96, D],
      ['box', 0.13, 0.13, 0.14, -0.06, -0.08, -0.2, D], ['box', 0.045, 0.14, 0.06, 0, -0.05, 0.03, D, -0.3], ['box', 0.05, 0.13, 0.26, 0, 0.02, 0.24, 1],
      ['box', 0.018, 0.018, 0.2, 0, 0.14, -0.34, D], ['ring', 0.026, 0, 0.185, 0, D], ['box', 0.02, 0.05, 0.02, 0, 0.14, 0, D], ['box', 0.008, 0.08, 0.012, 0, 0.145, -0.72, D],
      ['rod', 0.009, 0.3, 0.035, 0, -0.76, D], ['rod', 0.009, 0.3, -0.035, 0, -0.76, D],
    ],
  },
  sniper: {
    sight: 0.15, muzzle: 1.16, mag: 4,
    parts: [
      ['box', 0.055, 0.085, 0.42, 0, 0.04, -0.14, 1], ['box', 0.05, 0.06, 0.3, 0, 0.03, -0.48, 1], ['rod', 0.014, 0.6, 0, 0.055, -0.84, D], ['rod', 0.024, 0.09, 0, 0.055, -1.12, D],
      ['box', 0.04, 0.09, 0.09, 0, -0.04, -0.16, D], ['box', 0.045, 0.13, 0.055, 0, -0.04, 0.03, D, -0.35], ['box', 0.05, 0.13, 0.28, 0, 0.01, 0.25, 1],
      ['rod', 0.028, 0.3, 0, 0.15, -0.1, D], ['rod', 0.038, 0.07, 0, 0.15, -0.27, D], ['rod', 0.035, 0.05, 0, 0.15, 0.06, D], ['box', 0.02, 0.05, 0.16, 0, 0.1, -0.1, D],
    ],
  },
  pistol: {
    sight: 0.1, muzzle: 0.27, slide: 0, spareMag: ['box', 0.03, 0.13, 0.045, 0, -0.05, 0.005, 0.6, -0.25],
    parts: [
      ['box', 0.042, 0.055, 0.27, 0, 0.055, -0.11, 1], ['box', 0.038, 0.03, 0.2, 0, 0.018, -0.09, D], ['box', 0.04, 0.14, 0.06, 0, -0.045, 0.005, D, -0.25],
      ['rod', 0.01, 0.04, 0, 0.055, -0.255, D], ['box', 0.007, 0.02, 0.01, 0, 0.092, -0.23, 2.5], ['box', 0.007, 0.02, 0.01, 0.012, 0.092, 0.01, D], ['box', 0.007, 0.02, 0.01, -0.012, 0.092, 0.01, D],
      ['box', 0.01, 0.035, 0.06, 0, -0.01, -0.055, D],
    ],
  },
};

/** One part of a gun, as geometry. */
function buildPart([kind, ...v]) {
  let g, at, shade, tilt = 0;
  if (kind === 'box') {
    g = new RoundedBoxGeometry(v[0], v[1], v[2], 2, Math.min(v[0], v[1], v[2]) * 0.22);
    at = v.slice(3, 6);
    shade = v[6];
    tilt = v[7] || 0;
  } else if (kind === 'rod') {
    g = new THREE.CylinderGeometry(v[0], v[0], v[1], 16).rotateX(Math.PI / 2);
    at = v.slice(2, 5);
    shade = v[5];
  } else {
    g = new THREE.TorusGeometry(v[0], 0.005, 8, 24);
    at = v.slice(1, 4);
    shade = v[4];
  }
  if (g.index) g = g.toNonIndexed();
  g.rotateX(-tilt).translate(...at);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(shade), 3));
  return g;
}

const geos = {};
export const gunGeometry = (id) => (geos[id] ??= mergeGeometries(GUNS[id].parts.map(buildPart)));

const split = {};
/** The same gun in pieces that can move: body, magazine, and slide (or the shotgun's pump). */
export function gunPieces(id) {
  if (split[id]) return split[id];
  const { parts, mag, slide, spareMag } = GUNS[id];
  return (split[id] = {
    body: mergeGeometries(parts.filter((_, i) => i !== mag && i !== slide).map(buildPart)),
    mag: mag !== undefined ? buildPart(parts[mag]) : spareMag ? buildPart(spareMag) : null,
    slide: slide !== undefined ? buildPart(parts[slide]) : null,
  });
}
export const gunInfo = (id) => GUNS[id];

const mats = {};
export function gunMaterial(colorId, teamColor) {
  const c = GUN_COLORS[colorId];
  const hex = c.hex ?? teamColor;
  const key = `${hex}|${c.metal || 0}`;
  return (mats[key] ??= plastic(hex, { vertexColors: true, metal: c.metal || 0, rough: c.metal ? 0.25 : 0.36 }));
}
