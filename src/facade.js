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

// One texture tile per `tile` metres on every face. A box carries uv 0..1 per face, so a
// 0.6 m pier and a 60 m wall both stretched one tile across themselves: the pier got a
// vertical smear and the wall a blotch. Scaling uv by the face's own size keeps the tile
// square whatever the box measures. Set through bandBlock's uvM; 0 leaves geometry alone.
let _uvTile = 0;
function worldUV(g, tile) {
  const p = g.parameters;
  const face = [[p.depth, p.height], [p.depth, p.height], [p.width, p.depth],
    [p.width, p.depth], [p.width, p.height], [p.width, p.height]];
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const su = face[f][0] / tile, sv = face[f][1] / tile;
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * su, uv.getY(k) * sv);
    }
  }
  uv.needsUpdate = true;
  return g;
}

function boxAt(x, y, z, sx, sy, sz, ry = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (_uvTile) worldUV(g, _uvTile);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}


const PLANT_MAT = new THREE.MeshStandardMaterial({ color: 0x8e9498, roughness: 0.9 });
const DARK_MAT = new THREE.MeshStandardMaterial({ color: 0x3c4044, roughness: 0.95 });

function cylAt(x, y, z, r, h, seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1);
  g.translate(x, y, z);
  return g;
}

// Rooftop plant on a modelled block: a stair/lift bulkhead with its door, water
// tanks on plinths and a row of AC condensers. Without it the bespoke roofs read
// as clean cut planes from above, which is how the game is mostly seen.
function roofPlant(w, d, H, seed, stoneG, plantG, darkG) {
  const rnd = (k) => {
    const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const halfW = w / 2 - 2.2, halfD = d / 2 - 2.2;
  if (halfW < 3 || halfD < 2) return;

  // stair / lift bulkhead, offset off centre so the roofline is not symmetrical
  const bw = Math.min(7.0, Math.max(3.4, w * 0.2));
  const bd = Math.min(6.2, Math.max(3.0, d * 0.5));
  const bx = (rnd(1) > 0.5 ? 1 : -1) * Math.max(0, halfW - bw / 2 - 0.6);
  stoneG.push(boxAt(bx, H + 1.45, 0, bw, 2.9, bd));
  stoneG.push(boxAt(bx, H + 3.0, 0, bw + 0.5, 0.25, bd + 0.5));
  darkG.push(boxAt(bx, H + 1.05, bd / 2 + 0.03, Math.min(1.2, bw * 0.35), 2.1, 0.12));

  // water tanks on short plinths
  const nTank = 1 + Math.floor(rnd(2) * 3);
  for (let i = 0; i < nTank; i++) {
    const tx = (rnd(10 + i) * 2 - 1) * Math.max(0, halfW - 2.0);
    const tz = (rnd(20 + i) * 2 - 1) * Math.max(0, halfD - 1.6);
    if (Math.abs(tx - bx) < bw / 2 + 1.6 && Math.abs(tz) < bd / 2 + 1.6) continue;
    const r = 0.75 + rnd(30 + i) * 0.35;
    plantG.push(boxAt(tx, H + 0.35, tz, r * 2.4, 0.7, r * 2.4));
    plantG.push(cylAt(tx, H + 0.7 + r, tz, r, r * 2));
  }

  // AC condensers in a loose row along the roof edge
  const nAC = 2 + Math.floor(rnd(3) * 4);
  for (let i = 0; i < nAC; i++) {
    const side = i % 2 ? 1 : -1;
    const ax = (rnd(40 + i) * 2 - 1) * Math.max(0, halfW - 1.6);
    const az = side * Math.max(0, halfD - 1.4);
    if (Math.abs(ax - bx) < bw / 2 + 1.2 && Math.abs(az) < bd / 2 + 1.2) continue;
    plantG.push(boxAt(ax, H + 0.45, az, 1.7, 0.9, 1.1));
  }
}

// A modelled faculty block: piers, recessed windows, floor bands, cornice,
// entrance steps + canopy. No photo-on-a-box facades.
// A stable draw for one window: the same side, floor and bay always give the same value,
// so a capture taken before and after a change shows the same building.
function hash01(a, b, c, d) {
  let h = Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663) ^ Math.imul(c + 1, 83492791) ^ Math.imul(d + 1, 2654435761);
  h ^= h >>> 13; h = Math.imul(h, 1274126177); h ^= h >>> 16;
  return ((h >>> 0) % 100000) / 100000;
}

export function facultyBlock(opts) {
  const {
    w = 60, d = 20, floors = 4, floorH = 3.6, groundH = 4.4, bay = 3.4,
    wallTh = 0.5, stone, glass, trim, base, roof, name,
  } = opts;
  const H = groundH + (floors - 1) * floorH;
  // the surround was the same stone as the wall, but a projecting white face in sun reads
  // as a picture frame on a cream wall. It is the wall's own tone, a step darker.
  if (stone && !stone.userData.mottled) {
    if (!stone.map) { stone.map = wallMottleTex(); stone.needsUpdate = true; }
    stone.userData.mottled = true;
  }
  const revealMat = stone ? stone.clone() : null;
  if (revealMat) {
    revealMat.color = stone.color.clone().multiplyScalar(0.97);
    revealMat.roughness = Math.min(1, (stone.roughness ?? 0.9) + 0.03);
    // no map on the reveal: its faces are a hand's width wide, and the wall's mottle map
    // box-uv'd onto a face that narrow stretches into vertical grain, which read as timber
    revealMat.map = null;
  }
  const stoneG = [], glassG = [], trimG = [], baseG = [], roofG = [];
  const plantG = [], darkG = [];
  const revealG = [], shadeG = [], curtainG = [], litG = [];
  const curtainMat = new THREE.MeshStandardMaterial({ color: 0xe4dbc6, roughness: 0.96 });
  // the wall's mottle map is box-uv'd, so a 0.55 m pier and a 20 m face both get 0..1 and
  // the noise stretches into vertical grain on the narrow ones. Tiling it finer per face
  // keeps the grain the same size whatever the face is.
  let stoneM = stone;
  if (stone && stone.map) {
    // the faculty wall is one plane: the mottle map box-uv'd onto the 1.1 m strips between
    // openings gives each strip a different slice of the noise, which read as vertical
    // timber. Flat stone, with the relief coming from the courses and the window reveals.
    stoneM = stone.clone();
    stoneM.map = null;
  }

  // core mass, inset so the piers read as depth
  stoneG.push(boxAt(0, H / 2, 0, w - 0.3, H, d - 0.3));

  const sides = [
    { len: w, ry: 0, ox: 0, oz: d / 2, nx: 0, nz: 1 },
    { len: w, ry: Math.PI, ox: 0, oz: -d / 2, nx: 0, nz: -1 },
    { len: d, ry: Math.PI / 2, ox: w / 2, oz: 0, nx: 1, nz: 0 },
    { len: d, ry: -Math.PI / 2, ox: -w / 2, oz: 0, nx: -1, nz: 0 },
  ];

  let si = -1;
  for (const s of sides) {
    si++;
    const bays = Math.max(2, Math.round(s.len / bay));
    // local (along the wall, out of the wall) -> world, for every opening on this side
    const P = (uu, oo) => (s.ry === 0 || s.ry === Math.PI
      ? [s.ox + s.nx * oo + uu * (s.ry === 0 ? 1 : -1), s.oz + s.nz * oo]
      : [s.ox + s.nx * oo, s.oz + s.nz * oo - uu * (s.ry === Math.PI / 2 ? 1 : -1)]);
    const bw = s.len / bays;
    // floor bands + spandrels
    for (let f = 0; f < floors; f++) {
      const y0 = f === 0 ? 0 : groundH + (f - 1) * floorH;
      const fh = f === 0 ? groundH : floorH;
      // sill and head bands, broken per bay so the wall never reads as a ribbon
      for (let b = 0; b < bays; b++) {
        const u = -s.len / 2 + bw * (b + 0.5);
        const ux = (s.ry === 0 || s.ry === Math.PI ? u * (s.ry === 0 ? 1 : -1) : 0);
        const uz = (s.ry === Math.PI / 2 || s.ry === -Math.PI / 2 ? -u * (s.ry === Math.PI / 2 ? 1 : -1) : 0);
        trimG.push(boxAt(s.ox + s.nx * 0.28 + ux, y0 + 0.45, s.oz + s.nz * 0.28 + uz, bw - 0.5, 0.9, 0.44, s.ry));
        trimG.push(boxAt(s.ox + s.nx * 0.24 + ux, y0 + fh - 0.28, s.oz + s.nz * 0.24 + uz, bw - 0.5, 0.56, 0.36, s.ry));
      }
      // windows: a stone reveal stands proud of the wall face and the pane sits behind it,
      // so every opening has a shadow down its jambs and under its head instead of a dark
      // rectangle lying flat on the wall. Nothing is one repeated tile either: a seeded
      // draw per opening decides curtains, an open leaf, a two-pane window, a condenser.
      for (let b = 0; b < bays; b++) {
        const u = -s.len / 2 + bw * (b + 0.5);
        const wh = fh - 1.45, wy = y0 + 0.78 + wh / 2;
        const ww = Math.min(bw - 1.7, 2.3);
        const RD = 0.32;                       // how far the reveal stands off the face
        const r1 = hash01(si, f, b, 1), r2 = hash01(si, f, b, 2);
        const [gx, gz] = P(u, -0.13);          // the pane, set back inside the reveal
        glassG.push(boxAt(gx, wy, gz, ww, wh, 0.08, s.ry));
        for (const sgn of [-1, 1]) {           // jambs
          const [jx, jz] = P(u + sgn * (ww / 2 + 0.10), 0.0);
          revealG.push(boxAt(jx, wy, jz, 0.14, wh + 0.36, RD, s.ry));
        }
        const [hx, hz] = P(u, 0.0);            // head
        revealG.push(boxAt(hx, wy + wh / 2 + 0.09, hz, ww + 0.28, 0.18, RD, s.ry));
        const [sx2, sz2] = P(u, 0.08);         // sill, wider and standing further out
        revealG.push(boxAt(sx2, wy - wh / 2 - 0.10, sz2, ww + 0.40, 0.18, RD + 0.18, s.ry));
        const [shx, shz] = P(u, -0.18);        // the shadow under the head
        shadeG.push(boxAt(shx, wy + wh / 2 - 0.10, shz, ww - 0.02, 0.20, 0.02, s.ry));

        // masonry courses: faint horizontal joints in the wall either side of the opening,
        // nothing vertical standing proud, so no face is narrow enough to read as timber
        for (let cy = y0 + 0.44; cy < y0 + fh - 0.12; cy += 0.86) {
          if (cy > wy - wh / 2 - 0.26 && cy < wy + wh / 2 + 0.26) continue;
          const half = (bw - ww) / 2 - 0.08;
          if (half < 0.14) continue;
          for (const sgn of [-1, 1]) {
            const [kx, kz] = P(u + sgn * (ww / 2 + half / 2 + 0.04), -0.13);
            shadeG.push(boxAt(kx, cy, kz, half, 0.03, 0.02, s.ry));
          }
        }
        if (r1 < 0.20) {                       // curtains drawn behind the glass
          const [cx3, cz3] = P(u, -0.24);
          curtainG.push(boxAt(cx3, wy, cz3, ww - 0.06, wh - 0.04, 0.05, s.ry));
        } else if (r1 < 0.32) {                // one leaf standing open, out of the wall plane
          const [ox3, oz3] = P(u - ww / 2 + 0.20, 0.06);
          glassG.push(boxAt(ox3, wy, oz3, ww * 0.58, wh * 0.88, 0.05, s.ry + 1.15));
        } else if (r1 < 0.41) {                // a mullion down the middle: two panes, not one
          const [mx, mz] = P(u, -0.16);
          trimG.push(boxAt(mx, wy, mz, 0.10, wh, 0.10, s.ry));
        }
        if (f > 0 && r2 < 0.14) {              // a condenser box under an upper window
          const [ax, az] = P(u + 0.5, 0.16);
          darkG.push(boxAt(ax, wy - wh / 2 - 0.36, az, 0.62, 0.44, 0.34, s.ry));
        }
      }
      // no piers stand proud between the bays: a narrow projecting face is what read as a
      // timber batten. The wall is one plane and its relief comes from the courses.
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

  // entrance: a portal that stands out of the wall, doors set back under it
  const ez = d / 2 + 0.1;
  baseG.push(boxAt(0, 0.12, ez + 1.4, 12, 0.24, 2.8));
  baseG.push(boxAt(0, 0.36, ez + 0.6, 10, 0.48, 1.6));
  for (const sx of [-4.6, 4.6]) {
    stoneG.push(boxAt(sx, 3.1, ez + 0.55, 1.5, 6.2, 1.5));
    // a plinth and a capital: a bare square pier reads as a box, these two make it a column
    stoneG.push(boxAt(sx, 0.22, ez + 0.55, 1.86, 0.44, 1.86));
    revealG.push(boxAt(sx, 5.86, ez + 0.55, 1.80, 0.30, 1.80));
    revealG.push(boxAt(sx, 5.66, ez + 0.55, 1.66, 0.14, 1.66));
  }
  stoneG.push(boxAt(0, 6.05, ez + 0.55, 10.7, 1.7, 1.5));
  revealG.push(boxAt(0, 2.05, ez - 0.05, 8.2, 4.1, 0.30));
  glassG.push(boxAt(0, 2.0, ez - 0.22, 6.4, 3.4, 0.16));
  // a lobby behind the glass: the entrance read as a black hole, so there is something lit
  // on the far side of the doors
  litG.push(boxAt(0, 2.05, ez - 0.78, 7.6, 3.5, 0.08));
  // the doors themselves: four leaves in stone frames, with a transom over them
  for (const dx of [-3.2, -1.6, 0, 1.6, 3.2]) trimG.push(boxAt(dx, 2.0, ez - 0.14, 0.14, 3.4, 0.22));
  trimG.push(boxAt(0, 3.34, ez - 0.14, 6.6, 0.14, 0.24));
  trimG.push(boxAt(0, 0.70, ez - 0.14, 6.6, 0.14, 0.24));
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
  roofPlant(w, d, H, Math.round(w * 3 + H * 7), stoneG, plantG, darkG);
  mk(stoneG, stoneM); mk(plantG, PLANT_MAT); mk(darkG, DARK_MAT);
  mk(revealG, revealMat); mk(shadeG, SHADE_MAT); mk(curtainG, curtainMat);
  mk(litG, new THREE.MeshStandardMaterial({ color: 0xd8c9a6, emissive: 0x9c8552, emissiveIntensity: 0.7, roughness: 0.95 }));
  // name band over the entrance, same treatment as the banded blocks, so the oldest
  // faculty carries its name like the newer ones do
  if (name) {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 128;
    const c = cv.getContext('2d');
    // gold on beige did not read at 390 px. The gate board is the one that worked: a dark
    // panel with light letters and a thin gold rule.
    c.fillStyle = '#123a5e'; c.fillRect(0, 0, 1024, 128);
    c.strokeStyle = '#c9a24a'; c.lineWidth = 7; c.strokeRect(8, 8, 1008, 112);
    c.fillStyle = '#f6f3ea';
    c.font = 'bold 74px "Noto Naskh Arabic", "Amiri", serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(name, 512, 68);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    const plateM = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.2),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    plateM.position.set(0, 3.55, d / 2 + 0.62);
    grp.add(plateM);
  }
  grp.userData.block = { w: opts.w, d: opts.d };
  return grp;
}

// Banded facade in the style of the real Assiut faculties: continuous window
// strips, brick spandrels between floors, cream pilasters, flat cornice, and a
// name band over the entrance. Still modelled geometry, no photos.
// the shadow inside a window opening: a translucent dark strip laid on the glass under
// the head, so the opening has depth without cutting a hole in the wall
const SHADE_MAT = new THREE.MeshBasicMaterial({
  color: 0x0d1116, transparent: true, opacity: 0.34, depthWrite: false,
});


// Large-scale variation for a wall: not a visible texture, just a slow drift in tone and
// roughness across the face, so a 100 m block is not one flat colour from the driver's
// seat. Near-white so it multiplies the stone tone instead of replacing it.
let _mottleTex = null;
function wallMottleTex() {
  if (_mottleTex) return _mottleTex;
  const s = 256, c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 46; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 40 + Math.random() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() > 0.45;
    g.addColorStop(0, dark ? 'rgba(120,112,96,0.10)' : 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 2);
  t.colorSpace = THREE.SRGBColorSpace;
  _mottleTex = t;
  return t;
}

export function bandBlock(opts) {
  const {
    w = 60, d = 20, floors = 5, floorH = 3.4, groundH = 4.2,
    pierEvery = 7.0, stone, glass, trim, base, roof, spandrel, name,
    towers = true, arcade = true, punched = false, uvM = 3.6, farBand = false,
  } = opts;
  const H = groundH + (floors - 1) * floorH;
  // the surround was the same stone as the wall, but a projecting white face in sun reads
  // as a picture frame on a cream wall. It is the wall's own tone, a step darker.
  if (stone && !stone.userData.mottled) {
    if (!stone.map) { stone.map = wallMottleTex(); stone.needsUpdate = true; }
    stone.userData.mottled = true;
  }
  // a block built on a world-scaled uv (uvM) gets its own copy of the stone and its map at
  // one tile per repeat, so the tile size comes from the geometry and not from the box
  let stoneM = stone;
  if (uvM && stone) {
    stoneM = stone.clone();
    if (stone.map) { stoneM.map = stone.map.clone(); stoneM.map.repeat.set(1, 1); stoneM.map.needsUpdate = true; }
  }
  const revealMat = stoneM ? stoneM.clone() : null;
  if (revealMat) {
    // a punched opening's jambs are inside the hole and out of the sun, so they are darker
    // than the wall; the surround on a flat wall is a projecting face and only a step darker
    revealMat.color = stoneM.color.clone().multiplyScalar(punched ? 0.55 : 0.90);
    revealMat.roughness = Math.min(1, (stoneM.roughness ?? 0.9) + 0.03);
    if (!revealMat.map) revealMat.map = wallMottleTex();
  }
  const stoneG = [], glassG = [], trimG = [], baseG = [], roofG = [], spurG = [];
  const plantG = [], darkG = [], shadeG = [], revealG = [];
  const prevTile = _uvTile;
  if (uvM) _uvTile = uvM;

  // punched mode builds the wall out of panels around each opening instead of one solid
  // box, so the panes can sit inside a real hole; a dark inner shell closes the building
  // so an opening shows a shaded interior rather than the sky through the far wall
  if (punched) {
    darkG.push(boxAt(0, H / 2, 0, w - 1.3, H - 0.2, d - 1.3));
  } else {
    stoneG.push(boxAt(0, H / 2, 0, w - 0.4, H, d - 0.4));
  }

  const sides = [
    { len: w, ry: 0, ox: 0, oz: d / 2, nx: 0, nz: 1, axis: 'x' },
    { len: w, ry: Math.PI, ox: 0, oz: -d / 2, nx: 0, nz: -1, axis: 'x' },
    { len: d, ry: Math.PI / 2, ox: w / 2, oz: 0, nx: 1, nz: 0, axis: 'z' },
    { len: d, ry: -Math.PI / 2, ox: -w / 2, oz: 0, nx: -1, nz: 0, axis: 'z' },
  ];
  const place = (s, u, off) => (s.axis === 'x'
    ? [s.ox + s.nx * off + u * (s.ry === 0 ? 1 : -1), s.oz + s.nz * off]
    : [s.ox + s.nx * off, s.oz + s.nz * off - u * (s.ry === Math.PI / 2 ? 1 : -1)]);

  for (const s of sides) {
    const inner = s.len - 2.4;
    for (let f = 0; f < floors; f++) {
      const y0 = f === 0 ? 0 : groundH + (f - 1) * floorH;
      const fh = f === 0 ? groundH : floorH;
      const winH = Math.min(2.0, fh - 1.5);
      const piers = Math.max(2, Math.round(s.len / pierEvery));
      const step = s.len / piers;
      // punched windows between the pilasters, not one glass band
      const winW = Math.max(1.2, Math.min(step - 1.9, 3.4));
      if (farBand) {
        // one band per floor instead of individual panes. Past about 150 m a pane is one or
        // two pixels, so a wall of them reads as speckle, while a continuous band still
        // reads as a floor of windows; the pilasters stay, so the wall keeps its rhythm.
        const [fx0, fz0] = place(s, 0, 0.02);
        glassG.push(boxAt(fx0, y0 + 0.75 + winH / 2, fz0, s.len - 1.4, winH, 0.12, s.ry));
      } else
      for (let bq = 0; bq < piers; bq++) {
        const u = -s.len / 2 + step * (bq + 0.5);
        // the pane sits at the wall face, and a stone surround stands proud of it on all
        // four sides. The pane is then behind the surround plane, which is what reads as
        // a window set into the wall rather than a dark rectangle painted on it.
        const paneOff = punched ? -0.42 : 0.02;
        const [gx, gz] = place(s, u, paneOff);
        glassG.push(boxAt(gx, y0 + 0.75 + winH / 2, gz, winW, winH, punched ? 0.06 : 0.10, s.ry));
        // a sill standing proud under the opening: past about 80 m the pane is a couple of
        // pixels of dark, and the bright line under it is what still reads as a window
        // instead of a dot on the wall
        const [sx0, sz0] = place(s, u, 0.02);
        trimG.push(boxAt(sx0, y0 + 0.68, sz0, winW + 0.36, 0.20, 0.24, s.ry));
        if (punched) {
          // the four returns that line the opening, from the wall face back to the pane
          const [rx0, rz0] = place(s, u, -0.21);
          revealG.push(boxAt(rx0, y0 + 0.75 + winH - 0.03, rz0, winW, 0.06, 0.44, s.ry));
          revealG.push(boxAt(rx0, y0 + 0.78, rz0, winW, 0.06, 0.44, s.ry));
          const [rx1, rz1] = place(s, u - winW / 2 + 0.03, -0.21);
          revealG.push(boxAt(rx1, y0 + 0.75 + winH / 2, rz1, 0.06, winH, 0.44, s.ry));
          const [rx2, rz2] = place(s, u + winW / 2 - 0.03, -0.21);
          revealG.push(boxAt(rx2, y0 + 0.75 + winH / 2, rz2, 0.06, winH, 0.44, s.ry));
        }
        // on a punched wall the edge of the hole is the frame, so no surround stands proud
        // of the face; only the flat-wall blocks get the projecting jambs and head
        if (!punched) {
          const [jx1, jz1] = place(s, u - (winW / 2 + 0.10), 0.22);
          revealG.push(boxAt(jx1, y0 + 0.75 + winH / 2, jz1, 0.20, winH + 0.44, 0.34, s.ry));
          const [jx2, jz2] = place(s, u + (winW / 2 + 0.10), 0.22);
          revealG.push(boxAt(jx2, y0 + 0.75 + winH / 2, jz2, 0.20, winH + 0.44, 0.34, s.ry));
          const [hx2, hz2] = place(s, u, 0.24);
          revealG.push(boxAt(hx2, y0 + 0.75 + winH + 0.13, hz2, winW + 0.60, 0.26, 0.40, s.ry));
          revealG.push(boxAt(hx2, y0 + 0.62, hz2, winW + 0.60, 0.26, 0.40, s.ry));
        }
        // the shadow the head and jambs throw into the opening: at the face of a flat wall,
        // just inside the hole on a punched one
        // on a punched opening the head shadow is the only thing that still reads past
        // about 80 m, where a 0.3 m reveal is a pixel or two: a deeper, wider dark lip on
        // the inside edge gives the opening a readable outline at any distance
        const shOff = punched ? -0.02 : 0.095;
        const shHead = punched ? 0.42 : 0.22, shJamb = punched ? 0.18 : 0.09;
        const [shx, shz] = place(s, u, shOff);
        shadeG.push(boxAt(shx, y0 + 0.75 + winH - shHead / 2, shz, winW - 0.02, shHead, 0.02, s.ry));
        shadeG.push(boxAt(place(s, u - winW / 2 + 0.04, shOff)[0], y0 + 0.75 + winH / 2, place(s, u - winW / 2 + 0.04, shOff)[1], shJamb, winH - 0.02, 0.02, s.ry));
        shadeG.push(boxAt(place(s, u + winW / 2 - 0.04, shOff)[0], y0 + 0.75 + winH / 2, place(s, u + winW / 2 - 0.04, shOff)[1], shJamb, winH - 0.02, 0.02, s.ry));
      }
      if (punched) {
        // the wall itself: a sill band under the openings and a head band over them, then
        // a pier between each pair of openings and a half pier at each end
        const [bx0, bz0] = place(s, 0, -0.2);
        stoneG.push(boxAt(bx0, y0 + 0.375, bz0, s.len, 0.75, 0.4, s.ry));
        const headH = fh - 0.75 - winH;
        if (headH > 0.04) {
          stoneG.push(boxAt(bx0, y0 + 0.75 + winH + headH / 2, bz0, s.len, headH, 0.4, s.ry));
        }
        for (let bq2 = 0; bq2 <= piers; bq2++) {
          const uL = bq2 === 0 ? -s.len / 2 : (-s.len / 2 + step * (bq2 - 0.5) + winW / 2);
          const uR = bq2 === piers ? s.len / 2 : (-s.len / 2 + step * (bq2 + 0.5) - winW / 2);
          const wSt = uR - uL;
          if (wSt > 0.03) {
            const [px0, pz0] = place(s, (uL + uR) / 2, -0.2);
            stoneG.push(boxAt(px0, y0 + fh / 2, pz0, wSt, fh, 0.38, s.ry));
          }
        }
      }
      // brick spandrel band between floors
      if (f < floors - 1) {
        const [bx, bz] = place(s, 0, 0.12);
        spurG.push(boxAt(bx, y0 + fh - 0.5, bz, s.len - 0.5, 0.95, 0.3, s.ry));
      }
      // cream pilasters at a wide rhythm
      for (let p = 0; p <= piers; p++) {
        const u = -s.len / 2 + step * p;
        const [px, pz] = place(s, u, 0.3);
        stoneG.push(boxAt(px, y0 + fh / 2, pz, 0.62, fh, 0.6, s.ry));
      }
    }
    const [cx2, cz2] = place(s, 0, 0.34);
    trimG.push(boxAt(cx2, H + 0.2, cz2, s.len + 0.8, 0.42, 0.75, s.ry));
    // the cornice throws a shadow down the wall under it; without it the band reads as a
    // strip glued to a flat face rather than something standing off the building
    const [ccx, ccz] = place(s, 0, 0.36);
    shadeG.push(boxAt(ccx, H - 0.28, ccz, s.len + 0.6, 0.62, 0.02, s.ry));
  }

  baseG.push(boxAt(0, 0.3, 0, w + 0.7, 0.6, d + 0.7));
  roofG.push(boxAt(0, H + 0.85, d / 2 - 0.25, w, 1.1, 0.5));
  roofG.push(boxAt(0, H + 0.85, -d / 2 + 0.25, w, 1.1, 0.5));
  roofG.push(boxAt(w / 2 - 0.25, H + 0.85, 0, 0.5, 1.1, d));
  roofG.push(boxAt(-w / 2 + 0.25, H + 0.85, 0, 0.5, 1.1, d));

  // vertical stair towers break a 100 m wing into readable bays and give the
  // roofline a silhouette instead of one endless slab
  if (towers && w > 46) {
    for (const tx of [-w / 2 + 9, w / 2 - 9]) {
      stoneG.push(boxAt(tx, (H + 2.6) / 2, d / 2 + 1.1, 7.2, H + 2.6, 3.4));
      stoneG.push(boxAt(tx, (H + 2.6) / 2, -d / 2 - 1.1, 7.2, H + 2.6, 3.4));
      for (const zz of [d / 2 + 2.82, -d / 2 - 2.82]) {
        // full-height stair window, one pane per floor
        for (let f = 0; f < floors; f++) {
          const y0 = f === 0 ? 0.9 : groundH + (f - 1) * floorH;
          glassG.push(boxAt(tx, y0 + 1.0, zz, 2.4, 1.9, 0.12));
        }
        trimG.push(boxAt(tx, H + 2.5, zz, 8.0, 0.42, 0.5));
      }
    }
  }

  // ground-floor arcade: columns standing proud of the wall with a lintel over,
  // so the base of the building has a shadow line instead of meeting the lawn flat
  if (arcade) {
    const span = 3.6;
    const n = Math.floor((w - 6) / span);
    for (let i = 0; i <= n; i++) {
      const cx3 = -((n * span) / 2) + i * span;
      if (Math.abs(cx3) < 9.5) continue; // leave the entrance clear
      stoneG.push(boxAt(cx3, (groundH - 0.7) / 2, d / 2 + 0.75, 0.72, groundH - 0.7, 0.8));
    }
    trimG.push(boxAt(0, groundH - 0.45, d / 2 + 0.85, w - 2.0, 0.5, 1.1));
  }

  // entrance: wide steps, glass doors, flat canopy with the faculty name
  const ez = d / 2 + 0.05;
  baseG.push(boxAt(0, 0.1, ez + 2.2, 16, 0.2, 4.4));
  baseG.push(boxAt(0, 0.3, ez + 1.1, 14, 0.4, 2.2));
  glassG.push(boxAt(0, 1.9, ez + 0.02, 7.0, 3.2, 0.16));
  trimG.push(boxAt(0, 3.75, ez + 0.15, 17, 0.5, 0.6));
  trimG.push(boxAt(0, 4.35, ez + 2.6, 17, 0.34, 5.4));
  for (const sx of [-7.2, 7.2]) stoneG.push(boxAt(sx, 2.1, ez + 2.6, 0.45, 4.2, 0.45));

  const grp = new THREE.Group();
  const mk = (geos, mat) => {
    if (!geos.length || !mat) return;
    const m = new THREE.Mesh(mergeGeoms(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    grp.add(m);
  };
  mk(stoneG, stoneM); mk(glassG, glass); mk(trimG, trim); mk(baseG, base || stoneM);
  mk(shadeG, SHADE_MAT); mk(revealG, revealMat);
  mk(roofG, roof || trim); mk(spurG, spandrel || stoneM);
  roofPlant(w, d, H, Math.round(w * 5 + H * 11), stoneG, plantG, darkG);
  mk(stoneG, stoneM); mk(plantG, PLANT_MAT); mk(darkG, DARK_MAT);
  _uvTile = prevTile;

  if (name) {
    const plate = namePlateMesh(name);
    plate.position.set(0, 6.05, ez + 1.32);
    grp.add(plate);
  }
  grp.userData.block = { w: opts.w, d: opts.d };
  return grp;
}

// the faculty name board: one canvas, one plane. Pulled out of bandBlock so a second
// board can hang where the wall-mounted one cannot be read from the road.
export function namePlateMesh(name, w = 9.6, h = 1.2) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#efe8d8'; c.fillRect(0, 0, 1024, 128);
  c.fillStyle = '#8a6a1f';
  c.font = 'bold 74px "Noto Naskh Arabic", "Amiri", serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(name, 512, 68);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
}
