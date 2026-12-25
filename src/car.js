import * as THREE from 'three';
import { buildTaxi } from './carmodel.js';
import { batchGroup } from './batch.js';

export function buildCar(scene, opts = {}) {
  const ramps = opts.ramps || [];
  const bumps = opts.bumps || [];
  const blocked = opts.blocked || null;
  const car = new THREE.Group();
  // modelled Alex-taxi body: profile with real arches, raked screens, roof sign
  const shell = buildTaxi();
  car.add(shell.group);
  const wheels = shell.wheels;
  const steerPivots = shell.steer || [];
  // the taxi is a small curved shell sitting on a 5 cm shadow texel, so its own shadow
  // lands back on the roof and the screens as grey smears - shadow acne. Rendering the
  // car into the shadow map from its back faces keeps its shadow on the road but stops
  // it from shading itself.
  car.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m) { m.shadowSide = THREE.BackSide; m.needsUpdate = true; }
  });

  // visible damage: the bodywork picks up dents on the corners as the bar drops, and
  // a headlamp dies past half. Before this the only sign of damage was the HUD bar and
  // a puff of smoke, so a chase could wreck the taxi without the car looking touched.
  const dents = [];
  let headlamps = [];
  if (opts.damage !== false) {
    const dentM = new THREE.MeshStandardMaterial({ color: 0x5f5b53, roughness: 0.95, flatShading: true });
    // the shell is 1.76 m wide, so anything at |x| < 0.88 is buried inside it: the
    // dents sit just proud of the panels, and the rear pair hangs off the boot where
    // the chase camera can actually see it
    const spots = [
      [0.58, 0.72, -2.13, 0.46, 0.30, 0.12, 0.14],
      [-0.58, 0.72, -2.13, 0.46, 0.30, 0.12, -0.14],
      [0.90, 0.72, -1.28, 0.12, 0.34, 0.60, 0.10],
      [-0.90, 0.72, -1.28, 0.12, 0.34, 0.60, -0.10],
      [0.90, 0.74, 0.30, 0.12, 0.30, 0.66, 0.06],
      [-0.90, 0.74, -0.20, 0.12, 0.28, 0.56, -0.06],
      [0.58, 0.68, 2.13, 0.44, 0.28, 0.12, 0.12],
      [-0.58, 0.68, 2.13, 0.44, 0.28, 0.12, -0.12],
    ];
    for (const [x, y, z, sx, sy, sz, rz] of spots) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), dentM);
      m.position.set(x, y, z);
      m.rotation.z = rz;
      m.visible = false;
      shell.group.add(m);
      dents.push(m);
    }
    // the rear bumper hangs off its mount once the car is wrecked
    const hang = new THREE.Mesh(new THREE.BoxGeometry(1.30, 0.14, 0.20), dentM);
    hang.position.set(0.10, 0.46, -2.12);
    hang.rotation.set(0.34, 0, 0.06);
    hang.visible = false;
    shell.group.add(hang);
    dents.push(hang);
    shell.group.traverse(o => {
      if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xfff6d6) {
        o.userData.lampM = o.material;
        headlamps.push(o);
      }
    });
  }
  const deadLamp = new THREE.MeshStandardMaterial({ color: 0x3a3a34, roughness: 0.8 });
  // the shell is ~30 meshes that all move with the car, so they merge into a few; the
  // wheels spin, the steering pivots turn, the dents appear one by one and the headlamps
  // swap material, so all of those stay separate
  batchGroup(car, [...wheels, ...steerPivots, ...dents, ...headlamps]);
  scene.add(car);

  const st0 = opts.start || [0, 30];
  const state = { x: st0[0], z: st0[1], heading: 0, speed: 0, steer: 0, wheelSpin: 0, nitro: 1, boosting: false, y: 0, vy: 0, air: false, onRamp: false, slope: 0, rampH: 0, land: 0, crash: 0, dmg: 0, broken: false };

  function update(dt, input) {
    const boosting = !!input.nitro && state.nitro > 0.02 && state.speed > 2;
    state.boosting = boosting;
    state.nitro = Math.max(0, Math.min(1, state.nitro + (boosting ? -dt / 3.2 : dt / 9)));
    // a battered car loses top end; a broken one limps
    const wear = state.broken ? 0.30 : 1 - Math.max(0, state.dmg - 0.5) * 0.45;
    const maxSpeed = (boosting ? 40 : 26) * wear, reverseMax = -8 * wear;
    const accel = boosting ? 26 : 9.5, brake = 20, drag = 1.1;
    if (input.gas || boosting) state.speed += accel * dt;
    else if (input.brake) state.speed -= (state.speed > 0 ? brake : accel * 0.7) * dt;
    else state.speed -= Math.sign(state.speed) * Math.min(Math.abs(state.speed), drag * 8 * dt);
    state.speed = Math.max(reverseMax, Math.min(maxSpeed, state.speed));
    // positive is a right turn. The analog pad wins when the thumb is off centre.
    const digital = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const steerInput = Math.abs(input.steerAxis || 0) > 0.02 ? input.steerAxis : digital;
    const grip = Math.min(1, Math.abs(state.speed) / 4);
    state.steer += (steerInput - state.steer) * Math.min(1, dt * 14);
    // the wheel bites less at speed, so a full lock on the phone is a fast lane
    // change at 90 km/h and a tight turn in a car park, not a spin
    const turnScale = 1 / (1 + Math.abs(state.speed) / 15);
    state.heading += state.steer * grip * dt * 1.85 * turnScale * Math.sign(state.speed || 1);
    const fx = Math.sin(state.heading), fz = -Math.cos(state.heading);
    const nx = state.x + fx * state.speed * dt;
    const nz = state.z + fz * state.speed * dt;
    if (blocked && blocked(nx, nz)) {
      // walls stop the car; a hard hit costs most of the speed
      const hitSpeed = Math.abs(state.speed);
      state.speed = -state.speed * 0.22;
      state.crash = Math.min(1, hitSpeed / 22);
      if (hitSpeed > 3.5) {
        state.dmg = Math.min(1, state.dmg + (hitSpeed / 22) * 0.3);
        state.impact = Math.min(1, hitSpeed / 20);
      }
    } else {
      state.x = nx;
      state.z = nz;
    }
    state.crash = Math.max(0, (state.crash || 0) - dt * 1.5);
    state.impact = Math.max(0, (state.impact || 0) - dt * 3.5);
    state.wheelSpin += state.speed * dt / 0.32;

    // speed bumps give a short hop and shake the car, without launching it
    if (!state.air && Math.abs(state.speed) > 6) {
      for (const b of bumps) {
        const dx = state.x - b.x, dz = state.z - b.z;
        const ca = Math.cos(-b.rot), sa = Math.sin(-b.rot);
        const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
        if (Math.abs(lx) < b.w / 2 && Math.abs(lz) < b.d / 2 + Math.abs(state.speed) * dt + 1.2) {
          state.vy = 1.15 + Math.abs(state.speed) * 0.06;
          state.air = true;
          state.crash = Math.max(state.crash, 0.18);
          if (typeof window !== 'undefined') window.__bumpHit = (window.__bumpHit || 0) + 1;
          break;
        }
      }
    }
    // ramps: ride up the slope to the lip, then launch. Before this the car used to
    // drive through the ramp at ground level and launch from its base, which read as
    // a hop out of nowhere; the slope is now part of the driving surface.
    let onRamp = null;
    if (!state.air) {
      for (const r of ramps) {
        const dx = state.x - r.x, dz = state.z - r.z;
        const ca = Math.cos(-r.rot), sa = Math.sin(-r.rot);
        const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
        if (Math.abs(lx) < r.w / 2 && Math.abs(lz) < r.d / 2) { onRamp = { r, lz }; break; }
      }
    }
    if (onRamp) {
      const rh = onRamp.r.h || 1.5;
      const hgt = Math.max(0, Math.min(rh, rh * (onRamp.r.d / 2 - onRamp.lz) / onRamp.r.d));
      state.rampH = hgt; state.rampMax = rh; state.onRamp = true;
      state.y = hgt; state.vy = 0;
      state.slope = Math.atan(rh / onRamp.r.d);
    } else if (state.onRamp) {
      state.onRamp = false; state.slope = 0;
      if ((state.rampH || 0) > (state.rampMax || 1.5) * 0.55 && Math.abs(state.speed) > 9) {
        state.vy = 3.4 + Math.abs(state.speed) * 0.34;
        state.air = true;
      }
      state.rampH = 0;
    }
    if (state.air || state.y > 0) {
      state.vy -= 27 * dt;
      state.y += state.vy * dt;
      if (state.y <= 0) {
        state.land = Math.min(1, Math.abs(state.vy) / 18);
        if (state.land > 0.45) state.dmg = Math.min(1, state.dmg + state.land * 0.07);
        state.y = 0; state.vy = 0; state.air = false;
      }
    } else {
      state.land = Math.max(0, state.land - dt * 3);
    }

    car.position.set(state.x, state.y, state.z);
    car.rotation.y = state.heading;
    car.rotation.z = -state.steer * 0.05 * grip;
    car.rotation.x = state.air ? Math.max(-0.22, Math.min(0.22, -state.vy * 0.012))
      : (state.slope || state.land * 0.06);
    wheels.forEach(w => { w.rotation.x = state.wheelSpin; });
    for (const p of steerPivots) p.rotation.y = state.steer * 0.42;
    state.broken = state.dmg >= 1;
    for (let i = 0; i < dents.length; i++) dents[i].visible = state.dmg > 0.16 + i * 0.13;
    if (headlamps.length) {
      const dead = state.dmg > 0.55;
      for (const h of headlamps) if ((h.material === deadLamp) !== dead) h.material = dead ? deadLamp : h.userData.lampM;
    }
    return state;
  }
  return { car, state, update };
}
