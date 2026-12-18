import * as THREE from 'three';

// Modelled campus people: body, head, two legs, two arms. They walk between
// points on campus, keep out of buildings, and scatter when a car comes near.
const SKIN = [0xd7a77b, 0xc08a5e, 0xe6bb95, 0xa9744a, 0xf0c9a6];
const SHIRT = [0xdfe3ea, 0x8c2f39, 0x2f6b5f, 0xe8e2d4, 0x5a6a8f, 0xb0752f, 0x1f8fae, 0x9c4a8a, 0xf0f0f2, 0x394a6b];
const PANTS = [0x232a3a, 0x1a1a1e, 0x33405c, 0x3a3a3a];

function inPoly(x, z, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) ins = !ins;
  }
  return ins;
}

function segHitsPoly(ax, az, bx, bz, poly) {
  // sample the segment; cheap and good enough to keep walkers off buildings
  for (let t = 0.15; t < 1; t += 0.15) {
    if (inPoly(ax + (bx - ax) * t, az + (bz - az) * t, poly)) return true;
  }
  return false;
}

function makePerson(rnd) {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: SKIN[(rnd() * SKIN.length) | 0], roughness: 0.85 });
  const shirt = new THREE.MeshStandardMaterial({ color: SHIRT[(rnd() * SHIRT.length) | 0], roughness: 0.9 });
  const pants = new THREE.MeshStandardMaterial({ color: PANTS[(rnd() * PANTS.length) | 0], roughness: 0.95 });
  const h = 1.62 + rnd() * 0.22;          // height
  const scale = h / 1.72;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.24), shirt);
  torso.position.y = 1.18; g.add(torso);
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.22), pants);
  hips.position.y = 0.86; g.add(hips);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 6), skin);
  neck.position.y = 1.53; g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), skin);
  head.position.y = 1.66; head.scale.set(0.92, 1.06, 1); g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1 }));
  hair.position.y = 1.68; g.add(hair);

  const legs = [], arms = [];
  for (const sx of [-0.11, 0.11]) {
    const pivot = new THREE.Group(); pivot.position.set(sx, 0.82, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.8, 0.17), pants);
    leg.position.y = -0.4; pivot.add(leg);
    g.add(pivot); legs.push(pivot);
  }
  for (const sx of [-0.26, 0.26]) {
    const pivot = new THREE.Group(); pivot.position.set(sx, 1.44, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.6, 0.13), shirt);
    arm.position.y = -0.3; pivot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), skin);
    hand.position.y = -0.62; pivot.add(hand);
    g.add(pivot); arms.push(pivot);
  }
  g.scale.setScalar(scale);
  return { group: g, legs, arms };
}

export function createPeople(scene, opts) {
  const campus = opts.campus || [];
  const buildings = (opts.buildings || []).map(b => b.p).filter(p => p && p.length > 2);
  const count = opts.count || 34;
  const rnd = opts.rnd || Math.random;
  const people = [];
  const extra = opts.extra || [];
  const inExtra = (x, z) => {
    for (const r of extra) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return true;
    return false;
  };

  const minx = Math.min(...campus.map(p => p[0])), maxx = Math.max(...campus.map(p => p[0]));
  const minz = Math.min(...campus.map(p => p[1])), maxz = Math.max(...campus.map(p => p[1]));

  // most people stay near the gate and the main road, where the driving happens
  const focus = opts.focus || [0, 30];
  const walks = opts.walks || [];
  window.__peopleWalks = walks.length;
  const freePoint = (nearGate) => {
    for (let i = 0; i < 40; i++) {
      let x, z;
      if (nearGate) {
        const a = rnd() * Math.PI * 2, r = 25 + rnd() * 190;
        x = focus[0] + Math.cos(a) * r; z = focus[1] + Math.sin(a) * r;
      } else {
        x = minx + rnd() * (maxx - minx); z = minz + rnd() * (maxz - minz);
      }
      if (!inPoly(x, z, campus) && !inExtra(x, z)) continue;
      let bad = false;
      for (const p of buildings) if (inPoly(x, z, p)) { bad = true; break; }
      if (!bad) return [x, z];
    }
    return null;
  };

  const roadWalkers = Math.round(count * 0.34);
  for (let i = 0; i < count; i++) {
    let p0;
    if (i < roadWalkers) {
      const side = i % 2 ? 1 : -1;
      const zz = 44 - (i / roadWalkers) * 300 + (rnd() - 0.5) * 22;
      const xx = side * (10.5 + rnd() * 4.5);
      if (inPoly(xx, zz, campus)) p0 = [xx, zz];
    }
    if (!p0 && extra.length && i % 4 === 1) {
      const r = extra[(i / 4 | 0) % extra.length];
      p0 = [r[0] + rnd() * (r[2] - r[0]), r[1] + rnd() * (r[3] - r[1])];
    }
    if (!p0) p0 = freePoint(i % 5 !== 4);
    if (!p0) continue;
    const person = makePerson(rnd);
    person.x = p0[0]; person.z = p0[1];
    person.heading = rnd() * Math.PI * 2;
    person.phase = rnd() * 10;
    person.speed = 1.15 + rnd() * 0.45;
    person.target = null;
    person.panic = 0;
    person.group.position.set(person.x, 0, person.z);
    person.group.rotation.y = person.heading;
    scene.add(person.group);
    people.push(person);
  }
  // give everyone a first target through the same picker, so a share of them are
  // heading along the paved walks from the first second instead of drifting
  for (const person of people) retarget(person);

  function retarget(p) {
    // people prefer the paved walks: pick a point on a walk near them, so the
    // campus footpaths are where the pedestrians actually are
    if (walks.length && rnd() < 0.62) {
      const near = [];
      for (const w of walks) {
        const mx = (w[0][0] + w[1][0]) / 2, mz = (w[0][1] + w[1][1]) / 2;
        if (Math.hypot(mx - p.x, mz - p.z) < 100) near.push(w);
      }
      for (let i = 0; i < 4 && near.length; i++) {
        const w = near[(rnd() * near.length) | 0];
        const t = 0.1 + rnd() * 0.8;
        const tx = w[0][0] + (w[1][0] - w[0][0]) * t, tz = w[0][1] + (w[1][1] - w[0][1]) * t;
        let bad = false;
        for (const bp of buildings) if (inPoly(tx, tz, bp)) { bad = true; break; }
        if (bad) continue;
        p.target = [tx, tz];
        window.__walkOk = (window.__walkOk || 0) + 1;
        return;
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2, r = 18 + rnd() * 45;
      const tx = p.x + Math.cos(a) * r, tz = p.z + Math.sin(a) * r;
      if (!inPoly(tx, tz, campus)) continue;
      let bad = false;
      for (const bp of buildings) if (inPoly(tx, tz, bp) || segHitsPoly(p.x, p.z, tx, tz, bp)) { bad = true; break; }
      if (bad) continue;
      p.target = [tx, tz];
      return;
    }
    p.target = [p.x, p.z];
  }

  function update(dt, threats) {
    for (const p of people) {
      let near = null, nd = Infinity;
      for (const t of threats) {
        const d = Math.hypot(t.x - p.x, t.z - p.z);
        if (d < 17 && d < nd) { nd = d; near = t; }
      }
      if (near) p.panic = 2.6; else p.panic = Math.max(0, p.panic - dt);

      let tx, tz, speed;
      if (p.panic > 0 && near) {
        // run away from the car, arms up
        const ax = p.x - near.x, az = p.z - near.z;
        const al = Math.hypot(ax, az) || 1;
        tx = p.x + (ax / al) * 30; tz = p.z + (az / al) * 30;
        speed = 4.6;
      } else {
        if (!p.target) retarget(p);
        tx = p.target[0]; tz = p.target[1];
        speed = p.speed;
        if (Math.hypot(tx - p.x, tz - p.z) < 2.5) { retarget(p); tx = p.target[0]; tz = p.target[1]; }
      }

      const want = Math.atan2(tx - p.x, -(tz - p.z));
      let diff = want - p.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = p.panic > 0 ? 6 : 3;
      p.heading += Math.max(-turn * dt, Math.min(turn * dt, diff));

      const nx = p.x + Math.sin(p.heading) * speed * dt;
      const nz = p.z - Math.cos(p.heading) * speed * dt;
      let blocked = !inPoly(nx, nz, campus) && !inExtra(nx, nz);
      if (!blocked) for (const bp of buildings) if (inPoly(nx, nz, bp)) { blocked = true; break; }
      if (blocked) {
        p.heading += (rnd() - 0.5) * 2.4;
        p.target = null;
      } else { p.x = nx; p.z = nz; }

      p.phase += dt * (p.panic > 0 ? 12 : 6.5) * (speed / 1.4);
      const swing = Math.sin(p.phase) * (p.panic > 0 ? 0.85 : 0.5);
      p.legs[0].rotation.x = swing; p.legs[1].rotation.x = -swing;
      if (p.panic > 0) {
        p.arms[0].rotation.x = -2.2 + Math.sin(p.phase) * 0.25;
        p.arms[1].rotation.x = -2.2 - Math.sin(p.phase) * 0.25;
      } else {
        p.arms[0].rotation.x = -swing * 0.8; p.arms[1].rotation.x = swing * 0.8;
      }
      p.group.position.set(p.x, 0, p.z);
      p.group.rotation.y = p.heading;
    }
  }

  return { update, get count() { return people.length; }, people };
}
