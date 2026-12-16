import * as THREE from 'three';

export function buildCar(scene, opts = {}) {
  const ramps = opts.ramps || [];
  const bumps = opts.bumps || [];
  const blocked = opts.blocked || null;
  const car = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xece9e0, roughness: 0.32, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x22303a, roughness: 0.1, metalness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc2c8cc, roughness: 0.25, metalness: 0.9 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.46, 3.9), white);
  body.position.y = 0.72; car.add(body);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.3, 3.92), dark);
  lower.position.y = 0.47; car.add(lower);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 1.15), white);
  hood.position.set(0, 0.98, 1.28); car.add(hood);
  const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.95), white);
  trunk.position.set(0, 0.99, -1.42); car.add(trunk);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.58, 1.95), white);
  cabin.position.set(0, 1.2, -0.16); car.add(cabin);
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.36, 1.75), glass);
  sideWin.position.set(0, 1.28, -0.16); car.add(sideWin);
  const rearWin = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.34, 0.06), glass);
  rearWin.position.set(0, 1.26, -1.14); car.add(rearWin);
  const frontWin = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.34, 0.06), glass);
  frontWin.position.set(0, 1.26, 0.82); car.add(frontWin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.09, 1.8), white);
  roof.position.set(0, 1.51, -0.16); car.add(roof);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.2, 0.26),
    new THREE.MeshStandardMaterial({ color: 0xf0c53e, emissive: 0x4a3600, roughness: 0.5 }));
  sign.position.set(0, 1.66, 0.05); car.add(sign);
  for (const z of [1.97, -1.92]) {
    const bmp = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.12), chrome);
    bmp.position.set(0, 0.55, z); car.add(bmp);
  }
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff0b0, emissiveIntensity: 0.5 }));
    hl.position.set(s * 0.55, 0.86, 1.96); car.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xa11b1b, emissive: 0x5a0000, emissiveIntensity: 0.4 }));
    tl.position.set(s * 0.6, 0.88, -1.92); car.add(tl);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xf5f2e6 }));
    plate.position.set(0, 0.68, -1.95); car.add(plate);
  }
  const wheelG = new THREE.CylinderGeometry(0.32, 0.32, 0.2, 18);
  const rimG = new THREE.CylinderGeometry(0.17, 0.17, 0.21, 12);
  const wheels = [];
  for (const [x, z] of [[-0.8, 1.28], [0.8, 1.28], [-0.8, -1.3], [0.8, -1.3]]) {
    const grp = new THREE.Group();
    const w = new THREE.Mesh(wheelG, dark);
    const rim = new THREE.Mesh(rimG, chrome);
    grp.add(w); grp.add(rim);
    grp.rotation.z = Math.PI / 2;
    grp.position.set(x, 0.32, z);
    car.add(grp); wheels.push(grp);
  }
  car.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(car);

  const st0 = opts.start || [0, 30];
  const state = { x: st0[0], z: st0[1], heading: 0, speed: 0, steer: 0, wheelSpin: 0, nitro: 1, boosting: false, y: 0, vy: 0, air: false, land: 0, crash: 0 };

  function update(dt, input) {
    const boosting = !!input.nitro && state.nitro > 0.02 && state.speed > 2;
    state.boosting = boosting;
    state.nitro = Math.max(0, Math.min(1, state.nitro + (boosting ? -dt / 3.2 : dt / 9)));
    const maxSpeed = boosting ? 40 : 26, reverseMax = -8;
    const accel = boosting ? 26 : 9.5, brake = 20, drag = 1.1;
    if (input.gas || boosting) state.speed += accel * dt;
    else if (input.brake) state.speed -= (state.speed > 0 ? brake : accel * 0.7) * dt;
    else state.speed -= Math.sign(state.speed) * Math.min(Math.abs(state.speed), drag * 8 * dt);
    state.speed = Math.max(reverseMax, Math.min(maxSpeed, state.speed));
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const grip = Math.min(1, Math.abs(state.speed) / 6);
    state.steer += (steerInput - state.steer) * Math.min(1, dt * 8);
    state.heading += state.steer * grip * dt * 1.5 * Math.sign(state.speed || 1);
    const fx = Math.sin(state.heading), fz = -Math.cos(state.heading);
    const nx = state.x + fx * state.speed * dt;
    const nz = state.z + fz * state.speed * dt;
    if (blocked && blocked(nx, nz)) {
      // walls stop the car; a hard hit costs most of the speed
      const hitSpeed = Math.abs(state.speed);
      state.speed = -state.speed * 0.22;
      state.crash = Math.min(1, hitSpeed / 22);
    } else {
      state.x = nx;
      state.z = nz;
    }
    state.crash = Math.max(0, (state.crash || 0) - dt * 1.5);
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
    // ramps launch the car, gravity brings it back down
    if (!state.air && Math.abs(state.speed) > 9) {
      for (const r of ramps) {
        const dx = state.x - r.x, dz = state.z - r.z;
        const ca = Math.cos(-r.rot), sa = Math.sin(-r.rot);
        const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
        if (Math.abs(lx) < r.w / 2 && Math.abs(lz) < r.d / 2) {
          state.vy = 3.4 + Math.abs(state.speed) * 0.32;
          state.air = true;
          break;
        }
      }
    }
    if (state.air || state.y > 0) {
      state.vy -= 27 * dt;
      state.y += state.vy * dt;
      if (state.y <= 0) {
        state.land = Math.min(1, Math.abs(state.vy) / 18);
        state.y = 0; state.vy = 0; state.air = false;
      }
    } else {
      state.land = Math.max(0, state.land - dt * 3);
    }

    car.position.set(state.x, state.y, state.z);
    car.rotation.y = state.heading;
    car.rotation.z = -state.steer * 0.05 * grip;
    car.rotation.x = state.air ? Math.max(-0.22, Math.min(0.22, -state.vy * 0.012)) : state.land * 0.06;
    wheels.forEach(w => { w.rotation.x = state.wheelSpin; });
    return state;
  }
  return { car, state, update };
}
