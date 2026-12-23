/**
 * The gun in your hands: sway, bob, recoil, aiming, reloading, sprinting and melee.
 *
 * It's drawn small and very close to the camera, so it never pokes through walls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, on } from '../core/util.js';
import { game } from '../core/state.js';
import { weaponOf } from '../game/fighter.js';
import { rc } from '../game/streaks.js';
import { camera } from './renderer.js';
import { bladeGeometry, gunInfo, gunMaterial, gunPieces } from './guns.js';
import { MELEE, WEAPONS } from '../game/weapons.js';
import { flashTex } from './fx.js';
import { FX_LAYER } from './renderer.js';
import { plastic } from './materials.js';
import { reloadPose } from './reload.js';
import { lidMat, limb, paneMat, soldierMaterial } from './soldiers.js';

const SCALE = 0.3;
const rig = new THREE.Group();
rig.scale.setScalar(SCALE);
camera.add(rig);

const gun = new THREE.Mesh(), // the parts of the gun that stay put
  mag = new THREE.Mesh(),
  slide = new THREE.Mesh(),
  shell = new THREE.Group();
rig.add(gun, mag, slide, shell);
{
  const tube = (color, r, h, y) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 14), plastic(color));
    m.position.y = y;
    shell.add(m);
  };
  tube(0xd1261c, 0.022, 0.07, 0.015);
  tube(0xe0a92c, 0.0235, 0.028, -0.034);
  shell.rotation.x = Math.PI / 2;
}
const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(0xffd8a0).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
flash.layers.set(FX_LAYER);
rig.add(flash);

const fist = (x, y, z) => new THREE.SphereGeometry(0.052, 16, 12).scale(1, 0.9, 1.15).toNonIndexed().translate(x, y, z);
const handR = new THREE.Mesh(mergeGeometries([limb([0.015, -0.045, 0.03], [0.17, -0.3, 0.42], 0.045, 0.065), fist(0.008, -0.03, 0.02)]));
const handL = new THREE.Mesh(mergeGeometries([limb([-0.02, -0.03, 0], [-0.26, -0.3, 0.5], 0.043, 0.065), fist(-0.005, -0.01, 0)]));
rig.add(handR, handL);

// the lunchbox lid, held up on the left (sizes in arm lengths, like the rest of the rig)
const lid = new THREE.Group();
{
  const frame = (w, h, x, y) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), lidMat);
    m.position.set(x, y, 0);
    lid.add(m);
  };
  frame(0.8, 0.09, 0, 0.32);
  frame(0.8, 0.09, 0, -0.32);
  frame(0.09, 0.73, 0.36, 0);
  frame(0.09, 0.73, -0.36, 0);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.56), paneMat);
  lid.add(pane);
  lid.visible = false;
  lid.scale.setScalar(SCALE);
  camera.add(lid);
}
let lidUp = 0, lidHit = 0;
on('shot', ({ ends }) => {
  const me = game.me;
  if (me?.shieldUp && ends.some((e) => e.fighter === me)) lidHit = 1; // took one on the lid
});
const LEFT_HAND = { ar: -0.42, smg: -0.36, shotgun: -0.46, lmg: -0.4, sniper: -0.46, pistol: 0.0, burst: -0.44, dmr: -0.5, foam: -0.4, dbl: -0.38, rocket: -0.32, cork: -0.4, crossbow: -0.36, soaker: -0.42, revolver: 0.0, slingshot: 0.0 };
const KICK = { ar: 0.45, smg: 0.32, shotgun: 1.3, lmg: 0.5, sniper: 1.4, pistol: 0.6, burst: 0.4, dmr: 0.9, foam: 0.22, dbl: 1.4, rocket: 1.2, cork: 0.9, crossbow: 0.7, soaker: 0.05, revolver: 1.1, slingshot: 0.5 };

// melee weapons come up in the left hand for the swing
const blade = new THREE.Mesh();
blade.visible = false;
blade.scale.setScalar(SCALE * 1.8);
camera.add(blade);
// a pale streak that follows the edge through the cut
const streak = new THREE.Mesh(
  new THREE.RingGeometry(0.2, 0.235, 32, 1, 0, Math.PI * 0.7),
  new THREE.MeshBasicMaterial({ color: 0xfff6df, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
);
streak.position.set(0, -0.1, -0.42);
streak.rotation.set(-1.2, 0, 2.1);
streak.layers.set(FX_LAYER);
camera.add(streak);

let kick = 0, flashT = 0, swayX = 0, swayY = 0, lastYaw = 0, lastPitch = 0, dip = 0;
on('shot', ({ f, id }) => {
  if (f !== game.me) return;
  kick = Math.min(1.4, kick + (KICK[id] ?? 0.5));
  const w = WEAPONS[id];
  flashT = w.stream || (w.proj && w.proj.look !== 'rocket') ? 0 : 0.045;
});
on('land', (f) => { if (f === game.me) dip = 1; });

export function updateViewmodel(f, dt, visible) {
  const w = f && f.alive && f.weapons.length ? weaponOf(f) : null;
  rig.visible = !!w && visible && !rc && !(w.scope && f.ads > 0.85);
  if (!w) return;
  const id = f.weapons[f.slot].id,
    info = gunInfo(id);
  const pieces = gunPieces(id);
  gun.geometry = pieces.body;
  if (pieces.mag) mag.geometry = pieces.mag;
  if (pieces.slide) slide.geometry = pieces.slide;
  gun.material = mag.material = slide.material = gunMaterial(f.gunColor, f.color);
  mag.visible = !!pieces.mag;
  slide.visible = !!pieces.slide;
  handR.material = handL.material = soldierMaterial(f.color);

  kick = lerp(kick, 0, damp(13, dt));
  dip = lerp(dip, 0, damp(8, dt));
  flashT -= dt;
  const dy = f.yaw - lastYaw, dp = f.pitch - lastPitch;
  lastYaw = f.yaw;
  lastPitch = f.pitch;
  swayX = lerp(swayX, clamp(dy * 1.6, -0.09, 0.09), damp(10, dt));
  swayY = lerp(swayY, clamp(-dp * 1.6, -0.09, 0.09), damp(10, dt));

  const aim = f.ads * f.ads * (3 - 2 * f.ads),
    hip = 1 - aim;
  const speed = Math.hypot(f.vel.x, f.vel.z),
    step = f.stride * 1.45,
    bob = clamp(speed / 8, 0, 1) * (f.grounded && f.slide <= 0 ? 1 : 0) * (0.12 + 0.88 * hip);

  // in rig units (a soldier's arm is about 0.6 long)
  let x = lerp(0.25, 0, aim) + Math.cos(step) * 0.022 * bob + swayX * hip,
    y = lerp(-0.25, -info.sight, aim) + Math.abs(Math.sin(step)) * -0.026 * bob + swayY * hip - dip * 0.06,
    z = lerp(-0.42, -0.3, aim) + kick * lerp(0.07, 0.035, aim);
  let rx = kick * lerp(0.1, 0.012, aim), ry = hip * 0.04 + swayX * 1.4, rz = swayX * 1.2;
  y += Math.sin(game.time * 1.4) * 0.003;

  // running with the gun turned aside; less so while reloading, so you can see it
  rig.userData.run = lerp(rig.userData.run || 0, f.sprinting ? (f.reloading > 0 ? 0.3 : 1) : 0, damp(11, dt));
  const run = rig.userData.run;
  x -= run * 0.1;
  y -= run * (f.tacOn ? -0.04 : 0.05);
  ry += run * 0.75;
  rx += run * (f.tacOn ? 0.6 : -0.1);
  if (f.slide > 0) rz += 0.25;

  // reloading: every moving part follows the keyframes in reload.js
  const rest = LEFT_HAND[id] ?? -0.4;
  handL.position.set(0, 0, rest);
  mag.position.set(0, 0, 0);
  mag.rotation.x = 0;
  slide.position.z = id === 'pistol' ? Math.min(1, kick * 1.6) * 0.06 : id === 'soaker' ? -Math.min(1, kick * 8) * 0.05 : 0;
  shell.visible = false;
  if (f.reloading > 0) {
    const t = 1 - f.reloading / w.reload;
    const p = reloadPose(id, t, rest);
    // keep the gun low and to the right so it doesn't cover the middle of the screen:
    // a softer version of the keyframed swing, pushed down and away
    const k = 0.5, out = Math.sin(Math.min(1, t / 0.15, (1 - t) / 0.15) * Math.PI * 0.5);
    x += p.gun.x * k + out * 0.06;
    y += p.gun.y * k - out * 0.045;
    z += p.gun.z * k - out * 0.04;
    rx += p.gun.rx * k;
    ry += p.gun.ry * k;
    rz += p.gun.rz * k;
    handL.position.set(p.hand[0], p.hand[1], p.hand[2] + rest);
    if (p.mag) {
      mag.position.set(...p.mag.off);
      mag.rotation.x = p.mag.tip;
    }
    slide.position.z = p.slide + p.pump * 0.14;
    if (p.shell) {
      shell.visible = true;
      shell.position.set(...p.shell);
    }
  }
  if (f.swapping > 0) {
    y -= clamp(f.swapping / 0.4, 0, 1) * 0.45;
    rx -= clamp(f.swapping / 0.4, 0, 1) * 0.6;
  }
  blade.visible = f.meleeing > 0 && f.slash && !!MELEE[f.melee];
  if (!blade.visible) streak.material.opacity = 0;
  if (blade.visible) {
    // the gun dips out of the way and the left hand slashes across
    const m = MELEE[f.melee], k = 1 - clamp(f.meleeing / m.time, 0, 1);
    // the gun drops away to the right while the blade comes up from the left and slashes across
    const out = Math.sin(clamp(k / 0.9, 0, 1) * Math.PI);
    y -= out * 0.3;
    x += out * 0.08;
    rx -= out * 0.5;
    blade.geometry = bladeGeometry(f.melee);
    blade.material = gun.material;
    const raise = clamp(k / 0.25, 0, 1); // wind-up
    const cut = clamp((k - 0.25) / 0.35, 0, 1); // the slash itself
    const ease = cut * cut * (3 - 2 * cut);
    const back = clamp((k - 0.7) / 0.3, 0, 1); // tuck it away
    blade.position.set(
      lerp(-0.16, 0.12, ease) - back * 0.1,
      lerp(-0.2, -0.05, raise) - ease * 0.06 - back * 0.15,
      -0.34 - Math.sin(cut * Math.PI) * 0.08,
    );
    blade.rotation.set(-0.35 + ease * 0.25, lerp(0.9, -0.9, ease), lerp(-0.9, 0.6, ease));
    streak.material.opacity = Math.sin(cut * Math.PI) * 0.55;
    streak.rotation.z = 2.1 - ease * 0.6;
  } else if (f.meleeing > 0) {
    const t = Math.sin(clamp(f.meleeing / 0.5, 0, 1) * Math.PI);
    z -= t * 0.3;
    x -= t * 0.16;
    ry += t * 0.9;
  }
  if (f.mantle) y -= 0.35;

  lidUp = lerp(lidUp, f.shieldUp ? 1 : 0, damp(16, dt));
  lidHit = lerp(lidHit, 0, damp(10, dt));
  lid.visible = lidUp > 0.02;
  if (lid.visible) {
    // gun drops down and right, the lid comes up across the left of the screen
    y -= lidUp * 0.22;
    x += lidUp * 0.06;
    rx -= lidUp * 0.3;
    lid.position.set(-0.085, -0.05 - (1 - lidUp) * 0.3, -0.3 + lidHit * 0.025);
    lid.rotation.set(lidHit * 0.12, 0.3, 0.06);
  }
  if (f.dodge > 0) {
    const t = Math.sin((f.dodge / 0.34) * Math.PI);
    y -= t * 0.12;
    rz += t * 0.4 * Math.sign(-(f.dodgeDir.x * Math.cos(f.yaw) - f.dodgeDir.z * Math.sin(f.yaw)) || 1);
  }

  rig.position.set(x * SCALE, y * SCALE, z * SCALE);
  rig.rotation.set(rx, ry, rz);
  flash.visible = flashT > 0;
  flash.position.set(0, 0.06, -info.muzzle - 0.04);
  flash.scale.setScalar(0.32 + Math.random() * 0.14);
  flash.material.rotation = Math.random() * 6.3;
}
