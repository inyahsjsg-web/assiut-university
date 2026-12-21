import * as THREE from 'three';

// Static batching. The campus is built from ~1200 small meshes that share a handful of
// materials (one stone tone covers 79 of them), so the renderer pays a draw call for each
// piece of trim on every building. This pass merges every opaque static mesh into one
// geometry per material per 250 m cell, which cuts the calls by roughly ten times while
// keeping frustum culling useful: a merged cell is skipped whole when it is off screen.
//
// Run it after the world is built and before anything that moves is added (traffic, parked
// cars, the taxi, the chasers). Anything transparent is left alone so its draw order does
// not change.
const CELL = 250;

// two materials that look the same can share a merged mesh: the signature carries every
// property that changes the pixels, so nothing visually distinct is folded together
function matSig(m) {
  const c = m.color ? m.color.getHexString() : '-';
  const e = m.emissive ? m.emissive.getHexString() : '-';
  return [m.type, c, e, m.map ? m.map.uuid : '-', m.roughness, m.metalness,
    m.side, m.flatShading ? 1 : 0, m.vertexColors ? 1 : 0, m.envMapIntensity].join('/');
}

export function batchStatic(scene, cell = CELL) {
  return batchRoot(scene, cell, []);
}

// A vehicle is a group of ~30 meshes that moves as one object, so its static parts can be
// merged inside the group. Everything that is animated on its own (wheels, steering pivots,
// the light bar, the damage dents, the headlamps whose material is swapped) is passed in
// `exclude` and left alone.
export function batchGroup(root, exclude = []) {
  return batchRoot(root, 1e6, exclude);
}

function batchRoot(root, cell, exclude) {
  const skip = new Set();
  for (const o of exclude) if (o && o.traverse) o.traverse(x => skip.add(x));
  const inv = new THREE.Matrix4();
  root.updateWorldMatrix(true, true);
  inv.copy(root.matrixWorld).invert();
  const rel = new THREE.Matrix4();

  const buckets = new Map();
  const victims = [];
  const v = new THREE.Vector3();
  const list = [];
  root.traverse(o => {
    if (skip.has(o)) return;
    if (o.isMesh && !o.isInstancedMesh && o.geometry && o.material && !Array.isArray(o.material)) list.push(o);
  });
  for (const m of list) {
    const mat = m.material;
    if (mat.transparent || (mat.opacity !== undefined && mat.opacity < 1)) continue;
    const g = m.geometry;
    const attrs = g.attributes;
    if (!attrs || !attrs.position || !attrs.position.array) continue;
    if (g.morphAttributes && Object.keys(g.morphAttributes).length) continue;
    m.updateWorldMatrix(true, false);
    v.setFromMatrixPosition(m.matrixWorld);
    const names = Object.keys(attrs).filter(n => n === 'position' || n === 'normal' || n === 'uv').sort().join(',');
    if (!names.includes('position')) continue;
    const key = matSig(mat) + '|' + Math.floor(v.x / cell) + ',' + Math.floor(v.z / cell) + '|' + names;
    let b = buckets.get(key);
    if (!b) { b = { mat, geoms: [], cast: false, receive: false, names }; buckets.set(key, b); }
    rel.copy(inv).multiply(m.matrixWorld);
    b.geoms.push({ mesh: m, g, matrix: rel.clone(), indexed: !!g.index, count: g.attributes.position.count });
    if (m.castShadow) b.cast = true;
    if (m.receiveShadow) b.receive = true;
    victims.push(m);
  }
  let made = 0;
  for (const b of buckets.values()) {
    if (b.geoms.length < 2) continue;   // a single mesh gains nothing from being rebuilt
    const names = b.names.split(',');
    let vTotal = 0, iTotal = 0;
    for (const e of b.geoms) {
      vTotal += e.count;
      iTotal += e.indexed ? e.g.index.count : e.count;
    }
    const out = new THREE.BufferGeometry();
    const arrays = {};
    for (const n of names) {
      const size = b.geoms[0].g.attributes[n].itemSize;
      arrays[n] = { size, arr: new Float32Array(vTotal * size) };
    }
    const idx = new Uint32Array(iTotal);
    let vo = 0, io = 0;
    const nm = new THREE.Matrix3();
    for (const e of b.geoms) {
      nm.getNormalMatrix(e.matrix);
      for (const n of names) {
        const src = e.g.attributes[n];
        const size = arrays[n].size;
        const dst = arrays[n].arr;
        const p = new THREE.Vector3();
        for (let i = 0; i < e.count; i++) {
          if (n === 'position') {
            p.set(src.getX(i), src.getY(i), src.getZ(i)).applyMatrix4(e.matrix);
            dst[(vo + i) * size] = p.x; dst[(vo + i) * size + 1] = p.y; dst[(vo + i) * size + 2] = p.z;
          } else if (n === 'normal') {
            p.set(src.getX(i), src.getY(i), src.getZ(i)).applyMatrix3(nm).normalize();
            dst[(vo + i) * size] = p.x; dst[(vo + i) * size + 1] = p.y; dst[(vo + i) * size + 2] = p.z;
          } else {
            for (let k = 0; k < size; k++) dst[(vo + i) * size + k] = src.array[i * size + k];
          }
        }
      }
      if (e.indexed) {
        const si = e.g.index.array;
        for (let i = 0; i < si.length; i++) idx[io + i] = si[i] + vo;
        io += si.length;
      } else {
        for (let i = 0; i < e.count; i++) idx[io + i] = vo + i;
        io += e.count;
      }
      vo += e.count;
    }
    for (const n of names) out.setAttribute(n, new THREE.BufferAttribute(arrays[n].arr, arrays[n].size));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeBoundingSphere();
    const merged = new THREE.Mesh(out, b.mat);
    merged.castShadow = b.cast;
    merged.receiveShadow = b.receive;
    merged.matrixAutoUpdate = false;
    root.add(merged);
    made++;
    for (const e of b.geoms) { if (e.mesh.parent) e.mesh.parent.remove(e.mesh); }
  }
  return { meshes: victims.length, merged: made, buckets: buckets.size };
}
