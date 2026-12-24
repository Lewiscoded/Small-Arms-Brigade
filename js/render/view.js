/**
 * Where the camera is: first person, death cam, RC car, spectator, or the menu shot.
 */
import * as THREE from 'three';
import { V3, clamp, damp, dirFrom, lerp, on } from '../core/util.js';
import { game, save } from '../core/state.js';
import { rayWorld } from '../world/collision.js';
import { WEAPONS } from '../game/weapons.js';
import { rc } from '../game/streaks.js';
import { camera, lensFocus, scene } from './renderer.js';
import { shake } from './fx.js';
import { buildSoldier, poseSoldier } from './soldiers.js';
import { gunGeometry, gunMaterial } from './guns.js';

const look = new V3(), want = new V3(), dir = new V3();
let fov = 80, deathAt = new V3(), killer = null, watching = null, diedAt = 0;

on('kill', ({ target, by }) => {
  if (target === game.me) {
    deathAt.copy(target.pos);
    killer = by;
    diedAt = game.time;
    watching = null;
  }
  if (target === watching && by !== target) watching = by;
});
on('matchStart', () => (watching = null));
export const watched = () => watching;
export function watchNext() {
  const alive = game.fighters.filter((f) => f.alive && !f.broken);
  watching = alive[(alive.indexOf(watching) + 1) % alive.length] || null;
}

/** Third-person chase camera that doesn't go through walls. */
function chase(target, yaw, pitch, dist, height, dt, speed = 10) {
  look.copy(target);
  look.y += height;
  dirFrom(yaw, pitch, dir).negate();
  const hit = rayWorld(look, dir, dist + 0.3);
  want.copy(look).addScaledVector(dir, Math.max(0.5, Math.min(dist, (hit ? hit.t : 99) - 0.3)));
  if (camera.position.distanceTo(want) > 14) camera.position.copy(want);
  else camera.position.lerp(want, damp(speed, dt));
  camera.lookAt(look);
}

function setFov(v, dt, rate = 16) {
  fov = lerp(fov, v, damp(rate, dt));
  // `fov` is horizontal-ish at 16:9, so wide and narrow windows both feel right
  const vertical = (2 * Math.atan(Math.tan((fov * Math.PI) / 360) / Math.max(1.2, Math.min(camera.aspect, 1.78))) * 180) / Math.PI;
  if (Math.abs(camera.fov - vertical) > 0.01) {
    camera.fov = vertical;
    camera.updateProjectionMatrix();
  }
}

/** Returns the fighter whose eyes we're using, or null. */
export function updateView(dt) {
  const who = aim(dt);
  focusLens(dt, who);
  return who;
}

/** Point the close-up lens at whatever is in the middle of the screen (or your soldier, in the menu). */
const fwd = new V3();
function focusLens(dt, me) {
  let d, ads = 0;
  if (game.screen === 'menu' && model) {
    d = camera.position.distanceTo(model.root.position) - 0.2;
    ads = 1.2;
  } else {
    camera.getWorldDirection(fwd);
    const hit = rayWorld(camera.position, fwd, 120);
    d = hit ? hit.t : 120;
    for (const f of game.fighters) {
      if (!f.alive || f === me) continue;
      const to = f.pos.clone().setY(f.pos.y + 1).sub(camera.position);
      const along = to.dot(fwd);
      if (along > 0.5 && along < d && to.addScaledVector(fwd, -along).length() < 0.9) d = along;
    }
    ads = me?.ads ?? 0;
  }
  lensFocus.distance = lerp(lensFocus.distance, Math.max(1.5, d), damp(d < lensFocus.distance ? 9 : 5, dt));
  lensFocus.ads = ads;
}

function aim(dt) {
  if (model) model.root.visible = game.screen === 'menu';
  if (game.screen === 'menu') return menuShot(dt);
  const me = game.me;
  if (rc && me) {
    setFov(88, dt);
    chase(rc.pos, rc.yaw, -0.28, 3.4, 0.7, dt, 9);
    return camera.position.distanceTo(me.pos) < 3.6 ? me : null; // don't film the back of your own head
  }
  if (me?.alive) {
    const w = WEAPONS[me.weapons[me.slot].id];
    setFov(lerp(save.fov + (me.tacOn ? 8 : me.sprinting || me.slide > 0 ? 4 : 0), w.adsFov, me.ads * me.ads), dt, me.ads > 0 ? 30 : 12);
    camera.position.set(me.pos.x + (me.leanX || 0), me.viewY + me.eye + (me.rise || 0), me.pos.z + (me.leanZ || 0));
    const j = shake * shake * 0.05;
    camera.rotation.set(
      clamp(me.pitch + me.recoilPitch, -1.55, 1.55) + (Math.random() - 0.5) * j,
      me.yaw + me.recoilYaw + (Math.random() - 0.5) * j,
      (me.slide > 0 ? 0.05 : 0) - (me.lean || 0) * 0.16 + (Math.random() - 0.5) * j +
        (me.dodge > 0 ? Math.sin((me.dodge / 0.34) * Math.PI) * 0.16 * -Math.sign(me.dodgeDir.x * Math.cos(me.yaw) - me.dodgeDir.z * Math.sin(me.yaw)) : 0)
    );
    return me;
  }
  if (me && game.match.info.coop && game.time - diedAt > 3) {
    // down until the next wave: watch a friend
    if (!watching?.alive || watching.broken) watchNext();
    if (watching) {
      setFov(78, dt);
      chase(watching.pos, watching.yaw - 0.12, watching.pitch * 0.5 - 0.16, 3.4, 1.75, dt, 7);
      return null;
    }
  }
  if (me) {
    // look at whoever got you
    setFov(70, dt, 5);
    const at = killer?.alive && killer !== me ? killer.pos : deathAt;
    const yaw = at === deathAt ? game.time * 0.3 : Math.atan2(-(at.x - deathAt.x), -(at.z - deathAt.z));
    chase(deathAt, yaw, -0.22, 3.6, 1.5, dt, 5);
    return null;
  }
  if (!watching?.alive) watchNext();
  if (watching) {
    setFov(78, dt);
    chase(watching.pos, watching.yaw - 0.12, watching.pitch * 0.5 - 0.16, 3.4, 1.75, dt, 7);
  }
  return null;
}

/* ---------- the menu: your soldier on the rug ---------- */
let model = null, key = '', time = 0;
export function showModel(color) {
  const next = [save.gun, save.color].join();
  if (key === next) return;
  key = next;
  if (!model) {
    model = buildSoldier(color, save.gun, save.color);
    model.root.position.set(1.2, 0.07, 20.6);
    model.root.rotation.y = Math.PI - 0.5;
    scene.add(model.root);
    // molded base, like the ones in the bag
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.54, 0.07, 36).scale(1.15, 1, 0.8), model.body.material);
    base.castShadow = base.receiveShadow = true;
    base.position.y = 0.03;
    model.root.add(base);
  }
  model.gun.geometry = gunGeometry(save.gun);
  model.gun.material = gunMaterial(save.color, color);
}

function menuShot(dt) {
  time += dt;
  if (model) {
    poseSoldier(model, { crouch: false, speed: 0, stride: 0, pitch: Math.sin(time * 0.7) * 0.03 }, dt);
    model.hips.position.y += 0.05;
  }
  setFov(52, dt);
  const tall = camera.aspect < 1;
  const sway = Math.sin(time * 0.22) * 0.25;
  if (tall) {
    camera.position.set(0.5 + sway, 1.25, 25.6);
    camera.lookAt(1.1, 0.35, 20.6);
  } else {
    camera.position.set(0.2 + sway, 1.3, 26);
    camera.lookAt(-0.15, 1.25, 20.6);
  }
  return null;
}
