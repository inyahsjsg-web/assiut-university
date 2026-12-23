import * as THREE from 'three';
import { getAsset } from './assets.js';
import { mergeGeoms } from './facade.js';

// Parked cars used to be a box with a smaller box on top and four cylinders for
// wheels. The CC0 saloon the taxi already uses is a proper modelled car, so the same
// shell is reused here as a civilian car: the painted panels are one instanced mesh
// with a per-instance colour, the glass and the dark trim are two more. Three draw
// calls for a whole row of parked cars, whatever the row length.

function indexed(g) {
  if (g.index) return g;
  const n = g.attributes.position.count;
  const idx = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

let _tpl = null;

export function parkedCarTemplate(opts = {}) {
  if (_tpl) return _tpl;
  const gltf = getAsset(opts.asset || 'taxi');
  if (!gltf) return null;
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const body = [], glass = [], trim = [];
  root.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    indexed(g);
    const name = (o.material && o.material.name) || '';
    if (/window|glass/i.test(name)) glass.push(g);
    else if (/^(blue|white|paint|body)$/i.test(name)) body.push(g);
    else trim.push(g);
  });
  if (!body.length) return null;

  const bodyG = mergeGeoms(body);
  const glassG = glass.length ? mergeGeoms(glass) : null;
  const trimG = trim.length ? mergeGeoms(trim) : null;

  // the model faces +z with its length on z; make sure the long axis really is z, then
  // scale the whole shell to the length the caller asked for and sit it on the ground
  const box = new THREE.Box3().setFromBufferAttribute(bodyG.attributes.position);
  const size = box.getSize(new THREE.Vector3());
  const geos = [bodyG, glassG, trimG].filter(Boolean);
  const flip = size.x > size.z;
  const length = opts.length || 4.15;
  const s = length / (flip ? size.x : size.z);
  const all = new THREE.Box3();
  for (const g of geos) {
    if (flip) g.rotateY(Math.PI / 2);
    g.scale(s, s, s);
    g.computeBoundingBox();
    all.union(g.boundingBox);
  }
  const dy = -all.min.y;
  for (const g of geos) g.translate(0, dy, 0);

  const bodyM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.12 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x1d262e, roughness: 0.12, metalness: 0.55 });
  const trimM = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.78, metalness: 0.1 });

  _tpl = { bodyG, glassG, trimG, bodyM, glassM, trimM, length, height: all.max.y };
  return _tpl;
}

// spots: [{ x, z, ry }]. Returns the instanced meshes it added so a caller can hide them.
export function buildParkedRow(scene, spots, opts = {}) {
  const t = parkedCarTemplate(opts);
  if (!t || !spots.length) return null;
  const n = spots.length;
  const body = new THREE.InstancedMesh(t.bodyG, t.bodyM, n);
  const glass = t.glassG ? new THREE.InstancedMesh(t.glassG, t.glassM, n) : null;
  const trim = t.trimG ? new THREE.InstancedMesh(t.trimG, t.trimM, n) : null;
  body.castShadow = true; body.receiveShadow = true;
  if (glass) { glass.castShadow = true; glass.receiveShadow = true; }
  if (trim) { trim.castShadow = true; trim.receiveShadow = true; }
  body.frustumCulled = false;
  if (glass) glass.frustumCulled = false;
  if (trim) trim.frustumCulled = false;

  const tones = opts.tones || [0xb8bcc0, 0x2f3a44, 0xd8d2c4, 0x6d2f2c, 0x2c4a3a, 0xc9a03a, 0x8a8f93, 0xe8e6df];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  spots.forEach((sp, i) => {
    q.setFromAxisAngle(up, sp.ry || 0);
    m.compose(new THREE.Vector3(sp.x, sp.y || 0, sp.z), q, new THREE.Vector3(1, 1, 1));
    body.setMatrixAt(i, m);
    if (glass) glass.setMatrixAt(i, m);
    if (trim) trim.setMatrixAt(i, m);
    col.setHex(tones[i % tones.length]);
    body.setColorAt(i, col);
  });
  if (body.instanceColor) body.instanceColor.needsUpdate = true;
  scene.add(body);
  if (glass) scene.add(glass);
  if (trim) scene.add(trim);
  return { body, glass, trim, height: t.height, length: t.length };
}
