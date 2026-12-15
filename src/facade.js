import * as THREE from 'three';

export function mergeGeoms(list) {
  let vc = 0, ic = 0;
  for (const g of list) { vc += g.attributes.position.count; ic += g.index ? g.index.count : 0; }
  const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
  const idx = new Uint32Array(ic);
  let vo = 0, io = 0;
  for (const g of list) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    pos.set(p.array, vo * 3); nor.set(n.array, vo * 3);
    if (u) uv.set(u.array, vo * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += p.count; io += gi.length;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

function boxAt(x, y, z, sx, sy, sz, ry = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

// A modelled faculty block: piers, recessed windows, floor bands, cornice,
// entrance steps + canopy. No photo-on-a-box facades.
export function facultyBlock(opts) {
  const {
    w = 60, d = 20, floors = 4, floorH = 3.6, groundH = 4.4, bay = 3.4,
    wallTh = 0.5, stone, glass, trim, base, roof,
  } = opts;
  const H = groundH + (floors - 1) * floorH;
  const stoneG = [], glassG = [], trimG = [], baseG = [], roofG = [];

  // core mass, inset so the piers read as depth
  stoneG.push(boxAt(0, H / 2, 0, w - 0.3, H, d - 0.3));

  const sides = [
    { len: w, ry: 0, ox: 0, oz: d / 2, nx: 0, nz: 1 },
    { len: w, ry: Math.PI, ox: 0, oz: -d / 2, nx: 0, nz: -1 },
    { len: d, ry: Math.PI / 2, ox: w / 2, oz: 0, nx: 1, nz: 0 },
    { len: d, ry: -Math.PI / 2, ox: -w / 2, oz: 0, nx: -1, nz: 0 },
  ];

  for (const s of sides) {
    const bays = Math.max(2, Math.round(s.len / bay));
    const bw = s.len / bays;
    // floor bands + spandrels
    for (let f = 0; f < floors; f++) {
      const y0 = f === 0 ? 0 : groundH + (f - 1) * floorH;
      const fh = f === 0 ? groundH : floorH;
      // sill band under the windows
      trimG.push(boxAt(s.ox + s.nx * 0.28, y0 + 0.45, s.oz + s.nz * 0.28, s.len, 0.9, 0.42, s.ry));
      // head band over the windows
      trimG.push(boxAt(s.ox + s.nx * 0.24, y0 + fh - 0.28, s.oz + s.nz * 0.24, s.len, 0.56, 0.34, s.ry));
      // windows
      for (let b = 0; b < bays; b++) {
        const u = -s.len / 2 + bw * (b + 0.5);
        const wx = s.ox + s.nx * 0.06 + Math.cos(s.ry) * u * 0 + (s.ry === 0 || s.ry === Math.PI ? u : 0) * (s.ry === 0 ? 1 : -1);
        const wz = s.oz + s.nz * 0.06 + (s.ry === Math.PI / 2 || s.ry === -Math.PI / 2 ? -u * (s.ry === Math.PI / 2 ? 1 : -1) : 0);
        const wh = fh - 1.9, wy = y0 + 0.9 + wh / 2;
        glassG.push(boxAt(wx, wy, wz, Math.min(bw - 1.0, 2.3), wh, 0.12, s.ry));
        // window frame
        trimG.push(boxAt(wx, wy + wh / 2 + 0.06, wz + s.nz * 0.05, Math.min(bw - 0.9, 2.4), 0.12, 0.2, s.ry));
      }
      // piers between bays
      for (let b = 0; b <= bays; b++) {
        const u = -s.len / 2 + bw * b;
        const px = s.ox + s.nx * 0.2 + (s.ry === 0 || s.ry === Math.PI ? u * (s.ry === 0 ? 1 : -1) : 0);
        const pz = s.oz + s.nz * 0.2 + (s.ry === Math.PI / 2 || s.ry === -Math.PI / 2 ? -u * (s.ry === Math.PI / 2 ? 1 : -1) : 0);
        stoneG.push(boxAt(px, y0 + fh / 2, pz, 0.55, fh, 0.42, s.ry));
      }
    }
    // cornice
    trimG.push(boxAt(s.ox + s.nx * 0.3, H + 0.18, s.oz + s.nz * 0.3, s.len + 0.6, 0.36, 0.6, s.ry));
  }

  // plinth
  baseG.push(boxAt(0, 0.35, 0, w + 0.6, 0.7, d + 0.6));
  // parapet
  roofG.push(boxAt(0, H + 0.75, d / 2 - 0.2, w, 0.9, 0.4));
  roofG.push(boxAt(0, H + 0.75, -d / 2 + 0.2, w, 0.9, 0.4));
  roofG.push(boxAt(w / 2 - 0.2, H + 0.75, 0, 0.4, 0.9, d));
  roofG.push(boxAt(-w / 2 + 0.2, H + 0.75, 0, 0.4, 0.9, d));

  // entrance: steps, portal, canopy on two columns
  const ez = d / 2 + 0.1;
  baseG.push(boxAt(0, 0.12, ez + 1.4, 12, 0.24, 2.8));
  baseG.push(boxAt(0, 0.36, ez + 0.6, 10, 0.48, 1.6));
  glassG.push(boxAt(0, 2.0, ez + 0.02, 6.4, 3.4, 0.16));
  trimG.push(boxAt(0, 3.9, ez + 0.1, 7.6, 0.4, 0.5));
  for (const sx of [-3.2, 3.2]) {
    stoneG.push(boxAt(sx, 2.0, ez + 2.6, 0.5, 4.0, 0.5));
  }
  trimG.push(boxAt(0, 4.2, ez + 2.6, 8.4, 0.34, 2.4));

  const grp = new THREE.Group();
  const mk = (geos, mat) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeoms(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    grp.add(m);
  };
  mk(stoneG, stone);
  mk(glassG, glass);
  mk(trimG, trim);
  mk(baseG, base || stone);
  mk(roofG, roof || trim);
  return grp;
}
