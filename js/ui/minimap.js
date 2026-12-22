/**
 * The minimap. It turns with you. Enemies show up for a moment when they fire, or all at once on each sweep
 * of your team's paper plane.
 */
import { $, clamp } from '../core/util.js';
import { game } from '../core/state.js';
import { colliders, ROOM } from '../world/collision.js';
import { uavActive } from '../game/streaks.js';
import { isEnemy } from '../game/combat.js';
import { getMap } from '../game/match.js';

const PX = 8; // map pixels per unit
const ZOOM = 3.1; // screen pixels per unit
let base = null;

/** Draw the room from above, once: taller things are lighter, things you can walk under are outlines. */
export function drawBaseMap() {
  base = document.createElement('canvas');
  base.width = ROOM.x * 2 * PX;
  base.height = ROOM.z * 2 * PX;
  const x = base.getContext('2d');
  x.fillStyle = '#47513b';
  x.fillRect(0, 0, base.width, base.height);
  x.translate(base.width / 2, base.height / 2);
  x.scale(PX, PX);
  for (const [mx, mz, w, d, color] of getMap()?.floorMarks ?? []) {
    x.fillStyle = color;
    x.fillRect(mx, mz, w, d);
  }
  for (const c of [...colliders].sort((a, b) => a.y1 - b.y1)) {
    if (c.y1 < 0.5) continue;
    const over = c.y0 > 2;
    const v = clamp(128 + c.y1 * 10, 128, 215);
    x.fillStyle = over ? `rgba(${v},${v + 6},${v - 18},.22)` : `rgb(${v},${v + 6},${v - 18})`;
    x.save();
    x.translate(c.x, c.z);
    x.rotate(-c.yaw);
    if (c.hx === 0) {
      x.beginPath();
      x.arc(0, 0, c.r, 0, 7);
      x.fill();
    } else x.fillRect(-c.hx, -c.hz, c.hx * 2, c.hz * 2);
    x.restore();
  }
}

const seen = new Map(); // enemy -> { x, z, until } from the last plane sweep
let sweep = 0;

export function drawMinimap(dt) {
  const me = game.me;
  const el = $('minimap');
  if (!me || !base) return;
  const x = el.getContext('2d'),
    size = el.width,
    h = size / 2,
    z = (ZOOM * size) / 190;
  const uav = uavActive(me.team);
  el.classList.toggle('uav', uav);
  if (uav) {
    sweep += dt / 2;
    if (sweep >= 1) {
      sweep = 0;
      for (const f of game.fighters) if (f.alive && isEnemy(me, f)) seen.set(f, { x: f.pos.x, z: f.pos.z, until: game.time + 1.9 });
    }
  } else sweep = 0.9;

  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = '#171a14';
  x.fillRect(0, 0, size, size);
  x.translate(h, h);
  x.rotate(me.yaw);
  x.scale(z, z);
  x.translate(-me.pos.x, -me.pos.z);
  x.drawImage(base, -ROOM.x, -ROOM.z, ROOM.x * 2, ROOM.z * 2);

  const dot = (px, pz, color, yaw, alpha = 1) => {
    // keep far-away blips on the rim
    const dx = px - me.pos.x, dz = pz - me.pos.z, d = Math.hypot(dx, dz), max = (h - 9) / z;
    const k = d > max ? max / d : 1;
    x.save();
    x.globalAlpha = alpha;
    x.translate(me.pos.x + dx * k, me.pos.z + dz * k);
    x.scale(1 / z, 1 / z);
    x.scale(size / 190, size / 190);
    x.fillStyle = color;
    x.strokeStyle = 'rgba(0,0,0,.7)';
    x.lineWidth = 1.5;
    x.beginPath();
    if (yaw === null) x.arc(0, 0, 4.2, 0, 7);
    else {
      x.rotate(-yaw);
      x.moveTo(0, -7);
      x.lineTo(5, 5.5);
      x.lineTo(0, 2.5);
      x.lineTo(-5, 5.5);
      x.closePath();
    }
    x.stroke();
    x.fill();
    x.restore();
  };
  for (const f of game.fighters) {
    if (!f.alive || f === me) continue;
    if (!isEnemy(me, f)) dot(f.pos.x, f.pos.z, '#8fe36a', f.yaw);
    else if (f.broken) {
      // broken toys show when they're close, or when there are only a few left
      if (f.pos.distanceTo(me.pos) < 20 || uav || (game.match.left || 99) <= 4) dot(f.pos.x, f.pos.z, '#ff4a36', null);
    } else {
      const age = game.time - f.pingAt;
      const s = seen.get(f);
      if (age < 1.4) dot(f.pos.x, f.pos.z, '#ff4a36', null, 1 - age / 1.6);
      else if (s && s.until > game.time) dot(s.x, s.z, '#ff4a36', null, (s.until - game.time) / 1.9);
    }
  }
  if (uav) {
    x.strokeStyle = `rgba(160,255,130,${0.8 * (1 - sweep)})`;
    x.lineWidth = 0.6;
    x.beginPath();
    x.arc(me.pos.x, me.pos.z, sweep * 34, 0, 7);
    x.stroke();
  }
  for (const flag of game.match.flags || []) {
    const r = 7 * (size / 190);
    const dx = flag.x - me.pos.x, dz = flag.z - me.pos.z, d = Math.hypot(dx, dz), max = (h - 12) / z, k = d > max ? max / d : 1;
    x.save();
    x.translate(me.pos.x + dx * k, me.pos.z + dz * k);
    x.scale(1 / z, 1 / z);
    x.rotate(-me.yaw);
    x.fillStyle = flag.owner < 0 ? '#e8e2d2' : flag.owner === me.team ? '#8fe36a' : '#ff6a52';
    x.fillRect(-r, -r, r * 2, r * 2);
    x.fillStyle = '#171c12';
    x.font = `bold ${r * 1.7}px sans-serif`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(flag.id, 0, 1);
    x.restore();
  }
  dot(me.pos.x, me.pos.z, '#fff3c4', me.yaw);
}
