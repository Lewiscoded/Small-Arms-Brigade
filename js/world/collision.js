/**
 * Collision. Every solid thing is an upright box that can be turned (yaw) and rounded (r).
 * A cylinder is a box with zero width and a radius.
 *
 * moveBody()  slides a standing body around the world, with step-up, ground and ceilings
 * rayWorld()  first solid hit along a ray
 * findLedge() the ledge a body could climb in front of it
 */
import { V3, clamp } from '../core/util.js';

export const ROOM = { x: 42, z: 32, h: 44 }; // half width, half depth, height
export const STEP = 0.56; // walk up anything lower than this
export const GRAVITY = 21;

export const colliders = [];

export function addCollider(x, y0, z, w, h, d, yaw = 0, r = 0) {
  const c = { x, z, y0, y1: y0 + h, hx: w / 2, hz: d / 2, cos: Math.cos(yaw), sin: Math.sin(yaw), r, yaw };
  c.reach = Math.hypot(c.hx, c.hz) + r; // quick reject distance
  colliders.push(c);
  return c;
}

/** Distance from a point to a collider's footprint (0 when inside). */
export function footprintDistance(c, x, z) {
  const dx = x - c.x,
    dz = z - c.z;
  const lx = Math.abs(dx * c.cos - dz * c.sin) - c.hx,
    lz = Math.abs(dx * c.sin + dz * c.cos) - c.hz;
  return Math.max(0, Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) - c.r);
}

/** True if nothing solid is inside a standing cylinder at this spot. */
export function isClear(x, y, z, radius, height) {
  if (Math.abs(x) > ROOM.x - radius || Math.abs(z) > ROOM.z - radius) return false;
  for (const c of colliders) {
    if (c.y0 >= y + height || c.y1 <= y) continue;
    if (footprintDistance(c, x, z) < radius) return false;
  }
  return true;
}

function pushOut(p, radius, c) {
  const dx = p.x - c.x,
    dz = p.z - c.z;
  const R = radius + c.r;
  if (Math.abs(dx) > c.reach + radius || Math.abs(dz) > c.reach + radius) return;
  let lx = dx * c.cos - dz * c.sin,
    lz = dx * c.sin + dz * c.cos;
  const qx = clamp(lx, -c.hx, c.hx),
    qz = clamp(lz, -c.hz, c.hz);
  const ex = lx - qx,
    ez = lz - qz;
  const d = Math.hypot(ex, ez);
  if (d >= R) return;
  if (d > 1e-6) {
    lx = qx + (ex / d) * R;
    lz = qz + (ez / d) * R;
  } else {
    // center is inside the box: leave through the nearest side
    const px = c.hx - Math.abs(lx),
      pz = c.hz - Math.abs(lz);
    if (px < pz) lx = (lx < 0 ? -1 : 1) * (c.hx + R);
    else lz = (lz < 0 ? -1 : 1) * (c.hz + R);
  }
  p.x = c.x + lx * c.cos + lz * c.sin;
  p.z = c.z - lx * c.sin + lz * c.cos;
}

/** body: { pos (feet), vel, radius, height, grounded } */
export function moveBody(body, dt) {
  const p = body.pos,
    v = body.vel;
  const step = body.grounded ? STEP : 0.12;
  const n = Math.max(1, Math.ceil((Math.hypot(v.x, v.z) * dt) / 0.2));
  for (let i = 0; i < n; i++) {
    p.x += (v.x * dt) / n;
    p.z += (v.z * dt) / n;
    for (const c of colliders) {
      if (c.y1 <= p.y + step || c.y0 >= p.y + body.height) continue;
      pushOut(p, body.radius, c);
    }
    p.x = clamp(p.x, -ROOM.x + body.radius, ROOM.x - body.radius);
    p.z = clamp(p.z, -ROOM.z + body.radius, ROOM.z - body.radius);
  }

  // highest surface under the feet, and lowest one over the head
  let ground = 0,
    ceiling = ROOM.h;
  for (const c of colliders) {
    if (footprintDistance(c, p.x, p.z) > body.radius * 0.6) continue;
    if (c.y1 <= p.y + step) ground = Math.max(ground, c.y1);
    else if (c.y0 >= p.y + body.height - 0.05) ceiling = Math.min(ceiling, c.y0);
  }

  v.y -= GRAVITY * dt;
  p.y += v.y * dt;
  if (p.y + body.height > ceiling && v.y > 0) {
    p.y = ceiling - body.height;
    v.y = 0;
  }
  const snap = body.grounded && v.y <= 0 ? STEP : 0; // stick to stairs on the way down
  body.landed = 0;
  if (p.y <= ground + snap) {
    if (!body.grounded) body.landed = -v.y;
    p.y = ground;
    v.y = 0;
    body.grounded = true;
  } else body.grounded = false;
}

const hit = { t: 0, normal: new V3(), collider: null };

/** Nearest solid hit along origin + dir * t, or null. The result object is reused between calls. */
export function rayWorld(o, d, max) {
  let best = max,
    nx = 0, ny = 0, nz = 0,
    who = null,
    found = false;
  // floor, ceiling and walls
  const plane = (t, x, y, z) => {
    if (t >= 0 && t < best) {
      best = t; nx = x; ny = y; nz = z;
      found = true;
    }
  };
  if (d.y < 0) plane(-o.y / d.y, 0, 1, 0);
  if (d.y > 0) plane((ROOM.h - o.y) / d.y, 0, -1, 0);
  if (d.x) plane(((d.x > 0 ? ROOM.x : -ROOM.x) - o.x) / d.x, -Math.sign(d.x), 0, 0);
  if (d.z) plane(((d.z > 0 ? ROOM.z : -ROOM.z) - o.z) / d.z, 0, 0, -Math.sign(d.z));

  for (const c of colliders) {
    const dx = o.x - c.x,
      dz = o.z - c.z;
    const ox = dx * c.cos - dz * c.sin,
      oz = dx * c.sin + dz * c.cos;
    const rx = d.x * c.cos - d.z * c.sin,
      rz = d.x * c.sin + d.z * c.cos;
    // height slab
    let t0 = 0,
      t1 = best,
      axis = -1,
      sign = 0;
    if (Math.abs(d.y) < 1e-9) {
      if (o.y < c.y0 || o.y > c.y1) continue;
    } else {
      const a = (c.y0 - o.y) / d.y,
        b = (c.y1 - o.y) / d.y;
      if (Math.min(a, b) > t0) { t0 = Math.min(a, b); axis = 1; sign = d.y > 0 ? -1 : 1; }
      t1 = Math.min(t1, Math.max(a, b));
      if (t0 > t1) continue;
    }
    if (c.hx === 0) {
      // cylinder
      const A = rx * rx + rz * rz,
        B = ox * rx + oz * rz,
        C = ox * ox + oz * oz - c.r * c.r;
      if (A < 1e-9) {
        if (C > 0) continue;
      } else {
        const D = B * B - A * C;
        if (D < 0) continue;
        const s = Math.sqrt(D);
        if ((-B - s) / A > t0) { t0 = (-B - s) / A; axis = 3; }
        t1 = Math.min(t1, (-B + s) / A);
        if (t0 > t1) continue;
      }
    } else {
      const hx = c.hx + c.r,
        hz = c.hz + c.r;
      if (Math.abs(rx) < 1e-9) { if (Math.abs(ox) > hx) continue; }
      else {
        const a = (-hx - ox) / rx, b = (hx - ox) / rx;
        if (Math.min(a, b) > t0) { t0 = Math.min(a, b); axis = 0; sign = rx > 0 ? -1 : 1; }
        t1 = Math.min(t1, Math.max(a, b));
        if (t0 > t1) continue;
      }
      if (Math.abs(rz) < 1e-9) { if (Math.abs(oz) > hz) continue; }
      else {
        const a = (-hz - oz) / rz, b = (hz - oz) / rz;
        if (Math.min(a, b) > t0) { t0 = Math.min(a, b); axis = 2; sign = rz > 0 ? -1 : 1; }
        t1 = Math.min(t1, Math.max(a, b));
        if (t0 > t1) continue;
      }
    }
    if (axis < 0 || t0 >= best) continue; // started inside, or something is closer
    best = t0;
    who = c;
    found = true;
    nx = ny = nz = 0;
    if (axis === 1) ny = sign;
    else if (axis === 0) { nx = sign * c.cos; nz = -sign * c.sin; }
    else if (axis === 2) { nx = sign * c.sin; nz = sign * c.cos; }
    else { nx = (ox + rx * t0) / c.r; nz = (oz + rz * t0) / c.r; }
  }
  if (!found) return null;
  hit.t = best;
  hit.normal.set(nx, ny, nz);
  hit.collider = who;
  return hit;
}

const tmp = new V3();
export function canSee(a, b) {
  tmp.subVectors(b, a);
  const dist = tmp.length();
  tmp.multiplyScalar(1 / dist);
  return !rayWorld(a, tmp, dist - 0.05);
}

/** A ledge in front of the body that it can climb onto, or null. */
export function findLedge(body, dirX, dirZ, maxRise = 2.3) {
  const x = body.pos.x + dirX * (body.radius + 0.45),
    z = body.pos.z + dirZ * (body.radius + 0.45);
  const y = body.pos.y;
  const tops = [];
  for (const c of colliders)
    if (c.y1 > y + 0.4 && c.y1 < y + maxRise && footprintDistance(c, x, z) === 0) tops.push(c.y1);
  tops.sort((a, b) => a - b);
  for (const top of tops)
    if (isClear(x, top + 0.02, z, body.radius * 0.9, 1.75) && isClear(body.pos.x, y + 0.6, body.pos.z, 0.2, top - y + 1))
      return new V3(x, top, z);
  return null;
}
