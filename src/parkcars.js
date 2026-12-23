import * as THREE from 'three';
import { mergeGeoms } from './facade.js';
import { buildParkedRow, parkedCarTemplate } from './parked.js';

// Cars parked along the avenue kerbs. Three instanced meshes for the whole row
// (paint, glass, wheels) so a dozen cars cost three draw calls, and each car
// reports a collision box so the taxi cannot drive through it.
export function buildParkedCars(scene, opts = {}) {
  const AX = opts.x ?? -16;
  const spots = opts.spots || [
    [-7.0, 8, 0], [7.0, -14, Math.PI], [-7.0, -46, 0], [7.0, -78, Math.PI],
    [-7.0, -112, 0], [7.0, -150, Math.PI], [-7.0, -196, 0], [7.0, -238, Math.PI],
    [-7.0, -286, 0], [7.0, -330, Math.PI], [-7.0, -376, 0], [7.0, -420, Math.PI],
  ];

  // modelled CC0 saloon shells (parked.js) instead of boxes on cylinders; the
  // collision boxes below are unchanged, so the taxi still cannot drive through them
  const boxes = [];
  const rowSpots = spots.map(([off, z, rot]) => {
    const x = AX + off;
    boxes.push([x - 1.1, z - 2.3, x + 1.1, z + 2.3]);
    return { x, z, ry: rot };
  });
  buildParkedRow(scene, rowSpots);

  // the four cars that drive the avenue keep the simple shell: their matrices are
  // rewritten every frame, so they cannot ride the static parked-car template
  const paintG = new THREE.BoxGeometry(1.72, 0.62, 4.0);
  paintG.translate(0, 0.62, 0);
  const glassG = new THREE.BoxGeometry(1.66, 0.44, 1.9);
  glassG.translate(0, 1.2, -0.15);
  const wheelParts = [];
  for (const [sx, sz] of [[-0.82, 1.25], [0.82, 1.25], [-0.82, -1.3], [0.82, -1.3]]) {
    const w = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10);
    w.rotateZ(Math.PI / 2);
    w.translate(sx, 0.34, sz);
    wheelParts.push(w);
  }
  const wheelG = mergeGeoms(wheelParts);
  const paintM = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.35 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x22303a, roughness: 0.1, metalness: 0.6 });
  const wheelM = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });

  // ---- traffic on the avenue itself: right-hand lanes, looping --------------
  // Two lanes, four cars. They collide with the taxi through movingBoxes, which
  // main.js re-reads every frame, so a moving car is solid rather than a ghost.
  const lanes = [
    { x: AX + 4.0, dir: -1, speed: 18.0 },   // northbound (the player's side)
    { x: AX - 4.0, dir: 1, speed: 13.0 },    // southbound
  ];
  const movers = [];
  const Z0 = 70, Z1 = -620;
  lanes.forEach((lane, li) => {
    for (let k = 0; k < 2; k++) {
      movers.push({ lane, z: Z0 + (Z1 - Z0) * ((k + 0.35 + li * 0.3) / 2) });
    }
  });
  // the moving cars get the same modelled shell as the parked ones; only their
  // matrices are rewritten every frame, so the geometry is shared, not rebuilt
  const ct = parkedCarTemplate();
  const mp = new THREE.InstancedMesh(ct ? ct.bodyG : paintG, ct ? ct.bodyM : paintM, movers.length);
  const mg = ct && ct.glassG ? new THREE.InstancedMesh(ct.glassG, ct.glassM, movers.length) : null;
  const mw = ct && ct.trimG ? new THREE.InstancedMesh(ct.trimG, ct.trimM, movers.length) : null;
  mp.castShadow = true; mp.receiveShadow = true;
  if (mg) { mg.castShadow = true; mg.receiveShadow = true; }
  if (mw) { mw.castShadow = true; mw.receiveShadow = true; }
  mp.frustumCulled = false;
  if (mg) mg.frustumCulled = false;
  if (mw) mw.frustumCulled = false;
  const mCols = [0xd8d2c4, 0x2f3a44, 0x8a8f93, 0xc9a03a];
  const mm = new THREE.Matrix4(), mq = new THREE.Quaternion(), mup = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1), vv = new THREE.Vector3();
  const c2 = new THREE.Color();
  const movingBoxes = [];
  function syncMovers() {
    movingBoxes.length = 0;
    movers.forEach((m, i) => {
      mq.setFromAxisAngle(mup, m.lane.dir > 0 ? Math.PI : 0);
      vv.set(m.lane.x, 0, m.z);
      mm.compose(vv, mq, one);
      mp.setMatrixAt(i, mm);
      if (mg) mg.setMatrixAt(i, mm);
      if (mw) mw.setMatrixAt(i, mm);
      c2.setHex(mCols[i % mCols.length]);
      mp.setColorAt(i, c2);
      movingBoxes.push([m.lane.x - 1.1, m.z - 2.3, m.lane.x + 1.1, m.z + 2.3]);
    });
    mp.instanceMatrix.needsUpdate = true;
    if (mg) mg.instanceMatrix.needsUpdate = true;
    if (mw) mw.instanceMatrix.needsUpdate = true;
    if (mp.instanceColor) mp.instanceColor.needsUpdate = true;
  }
  syncMovers();
  scene.add(mp); if (mg) scene.add(mg); if (mw) scene.add(mw);

  function update(dt, player) {
    for (const m of movers) {
      let v = m.lane.speed;
      // brake for the taxi sitting in this lane instead of driving through it
      if (player && Math.abs(player.x - m.lane.x) < 3.2) {
        const ahead = (player.z - m.z) * m.lane.dir;
        if (ahead > 0 && ahead < 16) v = Math.min(v, Math.max(0, (ahead - 5) * 1.1));
      }
      // and for the car ahead in the same lane
      for (const o of movers) {
        if (o === m || o.lane !== m.lane) continue;
        const gap = (o.z - m.z) * m.lane.dir;
        if (gap > 0 && gap < 12) v = Math.min(v, Math.max(0, (gap - 6) * 1.6));
      }
      m.z += m.lane.dir * v * dt;
      if (m.lane.dir < 0 && m.z < Z1) m.z = Z0;
      if (m.lane.dir > 0 && m.z > Z0) m.z = Z1;
    }
    syncMovers();
  }

  return { boxes, movingBoxes, update };
}
