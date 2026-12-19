/**
 * Materials, plus the room's soft shading.
 *
 * bakeShade() works out how much of the room each spot can "see" and stores it in a small 3D texture. Every
 * material reads it, so under the bed is properly dark and corners are soft, for moving soldiers too.
 */
import * as THREE from 'three';
import { colliders, footprintDistance, ROOM } from '../world/collision.js';
import { getTexture } from './textures.js';

const shade = {
  shadeTex: { value: null },
  shadeMin: { value: new THREE.Vector3(-ROOM.x, 0, -ROOM.z) },
  shadeSize: { value: new THREE.Vector3(ROOM.x * 2, 24, ROOM.z * 2) },
};

function addShade(material) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shade);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShadePos; varying vec3 vShadeN;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 shadeP = vec4(transformed, 1.); vec3 shadeN = objectNormal;
        #ifdef USE_INSTANCING
          shadeP = instanceMatrix * shadeP; shadeN = mat3(instanceMatrix) * shadeN;
        #endif
        vShadePos = (modelMatrix * shadeP).xyz; vShadeN = mat3(modelMatrix) * shadeN;`
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        precision highp sampler3D;
        uniform sampler3D shadeTex; uniform vec3 shadeMin, shadeSize; varying vec3 vShadePos; varying vec3 vShadeN;`
      )
      .replace(
        '#include <aomap_fragment>',
        `float shadeV = texture(shadeTex, (vShadePos + normalize(vShadeN) * 1.1 - shadeMin) / shadeSize).r;
        reflectedLight.indirectDiffuse *= shadeV; reflectedLight.indirectSpecular *= shadeV;`
      );
  };
  return material;
}

/** Standard material that takes part in the room shading. */
export function mat(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: o.rough ?? 0.7,
    metalness: o.metal ?? 0,
    emissive: o.emissive ?? 0,
    emissiveIntensity: o.glow ?? 1,
    envMapIntensity: o.env ?? 0.75,
    vertexColors: !!o.vertexColors,
  });
  if (o.map) m.map = o.map;
  if (o.tex) {
    m.map = getTexture(o.tex);
    m.bumpMap = m.map;
    m.bumpScale = o.bump ?? 1;
  }
  return addShade(m);
}

/** Glossy army-man plastic. */
export const plastic = (color, o = {}) => mat(color, { rough: 0.34, env: 1, ...o });

export function bakeShade() {
  const nx = 42, ny = 12, nz = 32, cell = 2;
  // which 1-unit cubes are solid?
  const gx = 84, gy = 30, gz = 64;
  const solid = new Uint8Array(gx * gy * gz);
  for (const c of colliders) {
    const x0 = Math.max(0, Math.floor(c.x - c.reach + ROOM.x)),
      x1 = Math.min(gx - 1, Math.ceil(c.x + c.reach + ROOM.x)),
      z0 = Math.max(0, Math.floor(c.z - c.reach + ROOM.z)),
      z1 = Math.min(gz - 1, Math.ceil(c.z + c.reach + ROOM.z));
    for (let k = z0; k <= z1; k++)
      for (let i = x0; i <= x1; i++) {
        if (footprintDistance(c, i - ROOM.x + 0.5, k - ROOM.z + 0.5) > 0.2) continue;
        const y1 = Math.min(gy, Math.round(c.y1));
        for (let j = Math.max(0, Math.round(c.y0)); j < y1; j++) solid[(j * gz + k) * gx + i] = 1;
      }
  }
  const isSolid = (x, y, z) => {
    const i = Math.floor(x + ROOM.x), j = Math.floor(y), k = Math.floor(z + ROOM.z);
    if (j < 0 || i < 0 || k < 0 || i >= gx || k >= gz) return 2;
    return j >= gy ? 0 : solid[(j * gz + k) * gx + i];
  };

  const rays = [];
  for (let i = 0; i < 26; i++) {
    const y = 1 - (i + 0.5) / 15, // mostly up and sideways
      r = Math.sqrt(Math.max(0, 1 - y * y)),
      a = i * 2.39996;
    rays.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  const value = new Float32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = (i + 0.5) * cell - ROOM.x, y = (j + 0.5) * cell, z = (k + 0.5) * cell - ROOM.z;
        if (isSolid(x, y, z)) continue;
        let open = 0;
        for (const [dx, dy, dz] of rays) {
          let seen = 1;
          for (let t = 1; t < 18; t += 1) {
            const s = isSolid(x + dx * t, y + dy * t, z + dz * t);
            if (s === 2) { seen = 0.75; break; } // walls and floor bounce light back
            if (s) { seen = t / 24; break; }
          }
          open += seen;
        }
        value[(k * ny + j) * nx + i] = open / rays.length;
      }
  const data = new Uint8Array(value.length);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const n = (k * ny + j) * nx + i;
        let v = value[n];
        if (v < 0) {
          // inside something: borrow from the neighbors so surfaces don't go black
          let sum = 0, count = 0;
          for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const I = i + a, J = j + b, K = k + c;
            if (I < 0 || J < 0 || K < 0 || I >= nx || J >= ny || K >= nz) continue;
            const u = value[(K * ny + J) * nx + I];
            if (u >= 0) { sum += u; count++; }
          }
          v = count ? sum / count : 0.5;
        }
        data[n] = Math.round(255 * Math.min(1, 0.16 + v * 1.0));
      }
  const t = new THREE.Data3DTexture(data, nx, ny, nz);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  shade.shadeTex.value = t;
}
