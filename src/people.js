import * as THREE from 'three';
import { clone as skClone } from '../vendor/SkeletonUtils.js';
import { getAsset } from './assets.js';
import { makeMovingBlobs } from './shadowblob.js';

// Modelled campus people: body, head, two legs, two arms. They walk between
// points on campus, keep out of buildings, and scatter when a car comes near.
//
// Every walker used to be eleven separate meshes: 78 people were 858 draw calls, more
// than half of what the frame was doing, for 650 triangles each. All eleven parts are
// now one InstancedMesh per part (eleven draw calls in total) with per-instance colour
// and a matrix written each frame from the same walk cycle.
const SKIN = [0xd7a77b, 0xc08a5e, 0xe6bb95, 0xa9744a, 0xf0c9a6];
const SHIRT = [0xdfe3ea, 0x8c2f39, 0x2f6b5f, 0xe8e2d4, 0x5a6a8f, 0xb0752f, 0x1f8fae, 0x9c4a8a, 0xf0f0f2, 0x394a6b];
const PANTS = [0x232a3a, 0x1a1a1e, 0x33405c, 0x3a3a3a];
const HAIR = 0x1a1410;

const PART_DEFS = [
  { n: 'torso', geo: () => new THREE.BoxGeometry(0.42, 0.6, 0.24), slot: 'shirt', pos: [0, 1.18, 0] },
  { n: 'hips', geo: () => new THREE.BoxGeometry(0.38, 0.16, 0.22), slot: 'pants', pos: [0, 0.86, 0] },
  { n: 'neck', geo: () => new THREE.CylinderGeometry(0.07, 0.07, 0.1, 6), slot: 'skin', pos: [0, 1.53, 0] },
  { n: 'head', geo: () => new THREE.SphereGeometry(0.135, 12, 10), slot: 'skin', pos: [0, 1.66, 0], scl: [0.92, 1.06, 1] },
  { n: 'hair', geo: () => new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), slot: 'hair', pos: [0, 1.68, 0] },
  { n: 'legL', geo: () => new THREE.BoxGeometry(0.15, 0.8, 0.17), slot: 'pants', pivot: [-0.11, 0.82, 0], off: [0, -0.4, 0], limb: 'legL' },
  { n: 'legR', geo: () => new THREE.BoxGeometry(0.15, 0.8, 0.17), slot: 'pants', pivot: [0.11, 0.82, 0], off: [0, -0.4, 0], limb: 'legR' },
  { n: 'armL', geo: () => new THREE.BoxGeometry(0.11, 0.6, 0.13), slot: 'shirt', pivot: [-0.26, 1.44, 0], off: [0, -0.3, 0], limb: 'armL' },
  { n: 'armR', geo: () => new THREE.BoxGeometry(0.11, 0.6, 0.13), slot: 'shirt', pivot: [0.26, 1.44, 0], off: [0, -0.3, 0], limb: 'armR' },
  { n: 'handL', geo: () => new THREE.SphereGeometry(0.055, 8, 6), slot: 'skin', pivot: [-0.26, 1.44, 0], off: [0, -0.62, 0], limb: 'armL' },
  { n: 'handR', geo: () => new THREE.SphereGeometry(0.055, 8, 6), slot: 'skin', pivot: [0.26, 1.44, 0], off: [0, -0.62, 0], limb: 'armR' },
];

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

function buildParts(scene, n) {
  // one shared material: the per-instance colour carries skin, shirt and trousers
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  const parts = [];
  for (const d of PART_DEFS) {
    const im = new THREE.InstancedMesh(d.geo(), mat, Math.max(n, 1));
    im.frustumCulled = false;              // instance matrices are written each frame
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.count = n;
    scene.add(im);
    const local = new THREE.Matrix4();
    if (!d.limb) {
      local.compose(
        new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]),
        new THREE.Quaternion(),
        new THREE.Vector3(d.scl ? d.scl[0] : 1, d.scl ? d.scl[1] : 1, d.scl ? d.scl[2] : 1),
      );
    }
    parts.push({ def: d, im, local });
  }
  return parts;
}

// scratch matrices, reused every frame
const _root = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _piv = new THREE.Matrix4();
const _rot = new THREE.Matrix4();
const _off = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();
const YAXIS = new THREE.Vector3(0, 1, 0);


// ---------------------------------------------------------------------------
// Real figures
//
// The box-and-sphere walkers below were the cheap version: at phone size they read as
// cardboard. When the CC0 rigged person (assets/person.glb, CREDITS.md) is loaded, every
// walker is a clone of it with its own animation mixer, walking on the same paths and
// running when a car comes near. The instanced boxes stay as the fallback.

// person2 ("Animated Human") is left out on purpose: its whole body is one baked atlas
// with no clothing material, so recolouring only shifts brightness and it renders as a
// naked pale mannequin standing on the lawn. Three models that can be dressed beat four.
const PERSON_SETS = ['person', 'person3', 'person4'];
const SHIRTS = [0xb33a3a, 0x2f6b5f, 0x2f4a8f, 0xd8b23a, 0x8c4a9c, 0xdcdcd4, 0x3d7a3d, 0x8a5a2b];
const TROUSERS = [0x232a3a, 0x1a1a1e, 0x33405c, 0x4a4238];

function buildFigures(scene, people, rnd) {
  // four CC0 Quaternius humans (CREDITS.md), not one model cloned: a campus of 56 copies
  // of the same person is what read as an army of toys
  const sets = [];
  for (const key of PERSON_SETS) {
    const gltf = getAsset(key);
    if (!gltf) continue;
    const clip = (re) => gltf.animations.find(a => re.test(a.name));
    const walk = clip(/walk/i), run = clip(/run/i);
    if (!walk) continue;
    // Box3.setFromObject on a rigged glTF reads the bind-space mesh boxes, not the posed
    // figure: on these four models it reported 107 units for a figure that renders about
    // five, which normalised everyone to 8 cm tall and made them invisible on the road.
    // The skeleton is what actually spans the body, so measure feet-to-head bone span.
    const v = new THREE.Vector3();
    let lo = Infinity, hi = -Infinity;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(n => {
      if (!n.isBone) return;
      v.setFromMatrixPosition(n.matrixWorld);
      if (v.y < lo) lo = v.y;
      if (v.y > hi) hi = v.y;
    });
    let h = (hi > lo && hi - lo > 0.01) ? (hi - lo) * 1.06 : 0;   // top bone sits just under the crown
    if (!h) {
      const box = new THREE.Box3().setFromObject(gltf.scene);
      h = Math.max(0.001, box.max.y - box.min.y);
    }
    sets.push({ gltf, walk, run, h });
  }
  if (!sets.length) return null;
  const figs = [];
  const blob = makeMovingBlobs(scene, people.length, 0.34);
  people.forEach((p, i) => {
    const set = sets[i % sets.length];
    const o = skClone(set.gltf.scene);
    const shirt = new THREE.Color(SHIRTS[(i * 3 + (i >> 2)) % SHIRTS.length]);
    const pants = new THREE.Color(TROUSERS[i % TROUSERS.length]);
    const tint = 0.9 + rnd() * 0.18;
    o.traverse(n => {
      if (!n.isMesh) return;
      n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false;
      n.material = n.material.clone();
      const nm = (n.material.name || '').toLowerCase();
      // models with split materials get their own clothes; the single-texture one only
      // gets a brightness shift, because tinting its atlas would recolour the face too
      if (/pant|trouser|jean|short|skirt|grey/.test(nm)) n.material.color.copy(pants);
      else if (/shirt|top|cloth|hoodie|jacket|white/.test(nm)) n.material.color.copy(shirt).multiplyScalar(tint);
      else if (/hair/.test(nm)) n.material.color.multiplyScalar(0.7 + tint * 0.3);
      else n.material.color.multiplyScalar(tint);
      n.material.metalness = 0;
      n.material.roughness = 0.85;
    });
    // normalised to 1.72 m so four differently-scaled models stand the same height
    o.scale.setScalar((1.72 / set.h) * p.scale);
    o.rotation.y = Math.PI;
    const wrap = new THREE.Group();
    wrap.add(o);
    scene.add(wrap);
    const mx = new THREE.AnimationMixer(o);
    const aWalk = mx.clipAction(set.walk);
    aWalk.play();
    let aRun = null;
    if (set.run) { aRun = mx.clipAction(set.run); aRun.play(); aRun.setEffectiveWeight(0); }
    figs.push({ p, wrap, mx, aWalk, aRun });
  });
  return {
    figs,
    update(dt) {
      for (let i = 0; i < figs.length; i++) {
        const f = figs[i], p = f.p;
        f.wrap.position.set(p.x, 0, p.z);
        f.wrap.rotation.y = p.heading;
        const panic = p.panic > 0;
        if (f.aRun) {
          f.aWalk.setEffectiveWeight(panic ? 0 : 1);
          f.aRun.setEffectiveWeight(panic ? 1 : 0);
        }
        f.mx.timeScale = panic ? 1.25 : Math.max(0.65, p.speed / 1.35);
        f.mx.update(dt);
        blob.userData.set(i, p.x, p.z, 0.34 * p.scale);
      }
      blob.userData.flush();
    },
  };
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
    const h = 1.62 + rnd() * 0.22;          // height
    people.push({
      x: p0[0], z: p0[1],
      heading: rnd() * Math.PI * 2,
      phase: rnd() * 10,
      speed: 1.15 + rnd() * 0.45,
      scale: h / 1.72,
      target: null,
      panic: 0,
      col: {
        skin: SKIN[(rnd() * SKIN.length) | 0],
        shirt: SHIRT[(rnd() * SHIRT.length) | 0],
        pants: PANTS[(rnd() * PANTS.length) | 0],
        hair: HAIR,
      },
    });
  }

  const figures = buildFigures(scene, people, rnd);
  const parts = figures ? [] : buildParts(scene, people.length);
  const c = new THREE.Color();
  for (const part of parts) {
    for (let i = 0; i < people.length; i++) {
      c.setHex(people[i].col[part.def.slot]);
      part.im.setColorAt(i, c);
    }
    if (part.im.instanceColor) part.im.instanceColor.needsUpdate = true;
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

  function writePose(i, p, legSwing, armL, armR) {
    _quat.setFromAxisAngle(YAXIS, p.heading);
    _pos.set(p.x, 0, p.z);
    _scl.setScalar(p.scale);
    _root.compose(_pos, _quat, _scl);
    for (const part of parts) {
      const d = part.def;
      if (d.limb) {
        const ang = d.limb === 'legL' ? legSwing
          : d.limb === 'legR' ? -legSwing
            : d.limb === 'armL' ? armL : armR;
        _piv.makeTranslation(d.pivot[0], d.pivot[1], d.pivot[2]);
        _rot.makeRotationX(ang);
        _off.makeTranslation(d.off[0], d.off[1], d.off[2]);
        part.local.multiplyMatrices(_piv, _rot).multiply(_off);
      }
      _m.multiplyMatrices(_root, part.local);
      part.im.setMatrixAt(i, _m);
    }
  }

  function update(dt, threats) {
    for (let pi = 0; pi < people.length; pi++) {
      const p = people[pi];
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
      let armL, armR;
      if (p.panic > 0) {
        armL = -2.2 + Math.sin(p.phase) * 0.25;
        armR = -2.2 - Math.sin(p.phase) * 0.25;
      } else {
        armL = -swing * 0.8; armR = swing * 0.8;
      }
      if (!figures) writePose(pi, p, swing, armL, armR);
    }
    if (figures) figures.update(dt);
    else for (const part of parts) part.im.instanceMatrix.needsUpdate = true;
  }

  // keep the first frame correct even before update() has run
  if (figures) figures.update(0);
  else {
    for (let i = 0; i < people.length; i++) writePose(i, people[i], 0, 0, 0);
    for (const part of parts) part.im.instanceMatrix.needsUpdate = true;
  }

  return { update, get count() { return people.length; }, people, parts, figures: !!figures };
}
