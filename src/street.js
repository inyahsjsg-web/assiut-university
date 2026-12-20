import * as THREE from 'three';
import { mergeGeoms } from './facade.js';

// The street in front of the gate: shopfronts, kerbside furniture, parked cars
// and a little moving traffic. Everything is modelled geometry, no photo facades.

const SHOPS = [
  ['بقالة الأمانة', 0xd8cfbe, 0x8d3b2f],
  ['صيدلية النور', 0xcfd6d8, 0x1f6f5c],
  ['كافيه الجامعة', 0x3f3a35, 0xd9a63a],
  ['مخبز الفطير', 0xe0d3b8, 0xa8492c],
  ['كشري التحرير', 0xd6c39a, 0x8a2f2a],
  ['عصير مانجو', 0xdad4c4, 0xc98a1e],
  ['موبايلات السلام', 0xc9c9c4, 0x2b4a7a],
  ['حلاق النيل', 0xd3c6b4, 0x374a3f],
  ['مكتبة الطلبة', 0xcdd2c6, 0x6b3f2a],
  ['فرن التوفيق', 0xdccfb6, 0x9c4a1f],
  ['جزارة الرحمة', 0xd2c4b0, 0x7a2b2b],
  ['مطعم الكبدة', 0xd9c9a8, 0x2f5a3a],
];

function signTexture(text, bg, fg) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#' + bg.toString(16).padStart(6, '0');
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(0, cv.height - 8, cv.width, 8);
  g.fillStyle = '#' + fg.toString(16).padStart(6, '0');
  g.font = 'bold 52px "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, cv.width / 2, cv.height / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  return tex;
}

function boxAt(x, y, z, sx, sy, sz, ry = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi)) c = !c;
  }
  return c;
}

function distToNet(x, z, segs) {
  let best = Infinity;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const dx = s[2] - s[0], dz = s[3] - s[1];
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - s[0]) * dx + (z - s[1]) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = s[0] + dx * t - x, pz = s[1] + dz * t - z;
    const d = px * px + pz * pz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

function carMesh(color, glassM, tyreM) {
  const g = new THREE.Group();
  const bodyM = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.62, 4.0), bodyM);
  b.position.y = 0.62; g.add(b);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.6, 2.0), bodyM);
  cab.position.set(0, 1.18, -0.15); g.add(cab);
  const gl = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.42, 1.86), glassM);
  gl.position.set(0, 1.2, -0.15); g.add(gl);
  for (const [sx, sz] of [[-0.82, 1.25], [0.82, 1.25], [-0.82, -1.3], [0.82, -1.3]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10), tyreM);
    w.rotation.z = Math.PI / 2;
    w.position.set(sx, 0.34, sz);
    g.add(w);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

export function buildStreet(scene, data) {
  const root = new THREE.Group();
  scene.add(root);

  const segs = [];
  for (const r of data.roads) for (let i = 0; i < r.p.length - 1; i++) segs.push([r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1]]);
  for (const r of (data.paths || [])) for (let i = 0; i < r.p.length - 1; i++) segs.push([r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1]]);

  const glassM = new THREE.MeshStandardMaterial({ color: 0x2f3f47, roughness: 0.22, metalness: 0.5 });
  const trimM = new THREE.MeshStandardMaterial({ color: 0xe9e3d4, roughness: 0.9 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x35342f, roughness: 0.95 });
  const metalM = new THREE.MeshStandardMaterial({ color: 0x5a5f61, roughness: 0.55, metalness: 0.55 });
  const tyreM = new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.95 });
  const shopGlassM = new THREE.MeshStandardMaterial({ color: 0x8fa6ad, roughness: 0.12, metalness: 0.4, transparent: true, opacity: 0.5 });
  const litM = new THREE.MeshStandardMaterial({ color: 0xf2d6a8, emissive: 0xffb45c, emissiveIntensity: 0.55, roughness: 0.9 });

  const wallGeo = [], glassGeo = [], shopGlassGeo = [], trimGeo = [], darkGeo = [], metalGeo = [];
  const paveGeo = [], kerbGeo = [], litGeo = [];
  const footprints = [];
  const signs = [];

  // ---- shop rows -------------------------------------------------------
  // one row facing the cross road south of the gate, one facing the avenue
  const rows = [
    { ax: -152, az: 68, bx: 152, bz: 68, face: -1, start: 0 },
    { ax: 52, az: 46, bx: 210, bz: 46, face: 1, start: 5 },
  ];

  // the row south of the road sat on bare sand with nothing between it and the tarmac:
  // a paved forecourt and a kerb, so the shops read as a street rather than boxes in a field
  {
    const pave = new THREE.MeshStandardMaterial({ color: 0xb6afa1, roughness: 0.97 });
    const fore = new THREE.Mesh(new THREE.BoxGeometry(304, 0.1, 20.6), pave);
    fore.position.set(0, 0.05, 57.9);
    fore.receiveShadow = true; root.add(fore);
    const kerbM = new THREE.MeshStandardMaterial({ color: 0xdad5c8, roughness: 0.9 });
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(304, 0.24, 0.7), kerbM);
    kerb.position.set(0, 0.12, 47.6); kerb.receiveShadow = true; root.add(kerb);
  }

  for (const row of rows) {
    const along = row.face === -1 ? 'x' : 'z';
    const len = along === 'x' ? row.bx - row.ax : row.bz - row.az;
    let t = 0;
    let si = row.start;
    while (t < len) {
      const w = 9 + ((si * 37) % 5) * 1.6;
      if (t + w > len) break;
      const cx = along === 'x' ? row.ax + t + w / 2 : row.ax;
      const cz = along === 'x' ? row.az : row.az + t + w / 2;
      const clear = distToNet(cx, cz, segs);
      if (clear < 15 || inPoly(cx, cz, data.campus)) { t += 4; si++; continue; }
      const [name, wallCol, signCol] = SHOPS[si % SHOPS.length];
      const floors = 2 + (si % 2);
      const H = 3.6 + floors * 3.1;
      const d = 11 + (si % 3) * 1.6;
      // the row sits south of the road and faces north (row.face === -1)
      const off = d / 2;
      const px = row.face === -1 ? cx : cx;
      const pz = row.face === 1 ? cz - off : cz + off;
      const ww = w;
      const dd = d;

      const wallM = new THREE.MeshStandardMaterial({ color: wallCol, roughness: 0.94 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(ww, H, dd), wallM);
      body.position.set(px, H / 2, pz);
      body.castShadow = true; body.receiveShadow = true;
      root.add(body);

      // parapet
      trimGeo.push(boxAt(px, H + 0.28, pz, ww + 0.4, 0.56, dd + 0.4, 0));
      // ground floor glazing + door, on the road-facing side
      const sgn = row.face;            // -1 faces north, +1 faces south
      const front = pz + sgn * dd / 2;
      const gz = front + sgn * 0.02;
      const gx = px;
      const gw = ww - 2.4;
      const gd = 0.12;
      shopGlassGeo.push(boxAt(gx, 1.75, gz, gw, 2.9, gd, 0));
      // a lit interior behind the glass so the shop reads as open
      litGeo.push(boxAt(px, 1.9, front - sgn * 1.1, gw - 0.6, 2.5, 0.2, 0));
      // shop piers either side of the glazing
      for (const s of [-1, 1]) {
        trimGeo.push(boxAt(px + s * (ww / 2 - 0.35), 1.75, front + sgn * 0.2, 0.7, 3.5, 0.4, 0));
      }
      // fascia with the shop name
      const tex = signTexture(name, wallCol, signCol);
      const sm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, emissive: new THREE.Color(signCol).multiplyScalar(0.45) });
      const sign = new THREE.Mesh(new THREE.BoxGeometry(ww - 1.2, 1.05, 0.16), sm);
      sign.position.set(px, 3.95, front + sgn * 0.28);
      root.add(sign);
      // awning over the glazing
      const awning = new THREE.Mesh(new THREE.BoxGeometry(ww - 1.6, 0.16, 1.9), darkM);
      awning.position.set(px, 3.25, front + sgn * 0.95);
      awning.rotation.x = -sgn * 0.16;
      awning.castShadow = true;
      root.add(awning);
      // pavement in front of the shop, with a kerb at the road edge
      paveGeo.push(boxAt(px, 0.07, front + sgn * 3.0, ww, 0.14, 6.0, 0));

      // upper floors: punched windows with sills
      const bays = Math.max(2, Math.round(w / 3.2));
      for (let f = 0; f < floors; f++) {
        const y0 = 4.7 + f * 3.1;
        for (let bq = 0; bq < bays; bq++) {
          const u = -ww / 2 + (ww / bays) * (bq + 0.5);
          glassGeo.push(boxAt(px + u, y0 + 0.85, front + sgn * 0.02, 1.5, 1.5, 0.14, 0));
          trimGeo.push(boxAt(px + u, y0 + 0.05, front + sgn * 0.16, 1.8, 0.16, 0.3, 0));
        }
      }
      // rooftop tank and a couple of AC units, so the row does not read as blank boxes
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.3, 10), metalM);
      tank.position.set(px + (si % 3 - 1) * 2.2, H + 1.15, pz + (si % 2 ? 1.6 : -1.6));
      tank.castShadow = true;
      root.add(tank);
      for (let k = 0; k < 2; k++) {
        const ax = px + (k ? 1 : -1) * (ww / 2 - 1.4);
        const ay = 5.6 + k * 2.4;
        darkGeo.push(boxAt(ax, ay, front + sgn * 0.34, 1.0, 0.62, 0.5, 0));
      }
      footprints.push([px - ww / 2, pz - dd / 2, px + ww / 2, pz + dd / 2]);
      t += w + 1.6;
      si++;
    }
    // kerb along the row, broken where a road crosses
    for (let kx = row.ax; kx < row.bx; kx += 4) {
      const kz = row.az + row.face * 6.1;
      if (distToNet(kx + 2, kz, segs) < 9) continue;
      kerbGeo.push(boxAt(kx + 2, 0.1, kz, 3.9, 0.2, 0.35, 0));
    }
  }

  // zebra crossing over the avenue in front of the gate
  for (let i = 0; i < 7; i++) {
    const zx = 44.5;
    trimGeo.push(boxAt(-16 - 7 + i * 2.0, 0.035, zx, 1.1, 0.07, 4.6, 0));
  }
  for (let i = 0; i < 9; i++) {
    trimGeo.push(boxAt(-40 + i * 2.0, 0.035, 57.0, 1.1, 0.07, 3.2, 0));
  }

  // ---- apartment blocks behind the shop rows ---------------------------
  {
    const tones = [0xd7cdb9, 0xcfc3ad, 0xdcd3c1, 0xc8bfae, 0xe0d8c8];
    let ai = 0;
    for (let rowZ of [104, 142]) {
      for (let x = -150; x <= 210; x += 26) {
        const jx = x + ((ai * 13) % 7) - 3;
        const jz = rowZ + ((ai * 11) % 9) - 4;
        if (inPoly(jx, jz, data.campus) || distToNet(jx, jz, segs) < 16) { ai++; continue; }
        const w = 18 + (ai % 3) * 3, d = 13 + (ai % 2) * 2;
        const floors = 3 + (ai % 3);
        const H = 3.2 + floors * 3.0;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, H, d),
          new THREE.MeshStandardMaterial({ color: tones[ai % tones.length], roughness: 0.95 }));
        body.position.set(jx, H / 2, jz);
        body.castShadow = true; body.receiveShadow = true;
        root.add(body);
        trimGeo.push(boxAt(jx, H + 0.25, jz, w + 0.5, 0.5, d + 0.5, 0));
        // windows on all four faces
        for (const [fx, fz, fw, faxis] of [[0, -d / 2, w, 'x'], [0, d / 2, w, 'x'], [-w / 2, 0, d, 'z'], [w / 2, 0, d, 'z']]) {
          const nb = Math.max(2, Math.round(fw / 3.6));
          for (let f = 0; f < floors; f++) {
            const y = 3.4 + f * 3.0;
            for (let b2 = 0; b2 < nb; b2++) {
              const u = -fw / 2 + (fw / nb) * (b2 + 0.5);
              if (faxis === 'x') {
                glassGeo.push(boxAt(jx + u, y + 0.8, jz + fz + Math.sign(fz) * 0.02, 1.3, 1.4, 0.12, 0));
                trimGeo.push(boxAt(jx + u, y, jz + fz + Math.sign(fz) * 0.14, 1.6, 0.14, 0.26, 0));
              } else {
                glassGeo.push(boxAt(jx + fx + Math.sign(fx) * 0.02, y + 0.8, jz + u, 0.12, 1.4, 1.3, 0));
                trimGeo.push(boxAt(jx + fx + Math.sign(fx) * 0.14, y, jz + u, 0.26, 0.14, 1.6, 0));
              }
            }
          }
          // one balcony per face on the second floor
          if (faxis === 'x') {
            trimGeo.push(boxAt(jx, 6.1, jz + fz + Math.sign(fz) * 0.55, w * 0.55, 0.14, 1.1, 0));
            trimGeo.push(boxAt(jx, 6.7, jz + fz + Math.sign(fz) * 1.05, w * 0.55, 0.9, 0.1, 0));
          }
        }
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.3, 10), metalM);
        tank.position.set(jx + (ai % 2 ? 3 : -3), H + 1.1, jz + 2);
        tank.castShadow = true;
        root.add(tank);
        footprints.push([jx - w / 2, jz - d / 2, jx + w / 2, jz + d / 2]);
        ai++;
      }
    }
  }

  // ---- kerbside furniture ---------------------------------------------
  const furn = (x, z) => distToNet(x, z, segs) > 9;
  for (let x = -140; x <= 140; x += 16) {
    const z = 64.5;
    if (!furn(x, z)) continue;
    // lamp post
    metalGeo.push(boxAt(x, 3.4, z, 0.16, 6.8, 0.16, 0));
    metalGeo.push(boxAt(x, 6.7, z - 0.5, 0.14, 0.14, 1.1, 0));
    darkGeo.push(boxAt(x, 6.6, z - 1.0, 0.5, 0.2, 0.7, 0));
    // bin
    darkGeo.push(boxAt(x + 3.2, 0.5, z + 0.4, 0.5, 1.0, 0.5, 0));
    // planter with a shrub
    trimGeo.push(boxAt(x - 3.4, 0.35, z + 0.3, 1.4, 0.7, 1.4, 0));
    const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), new THREE.MeshStandardMaterial({ color: 0x3f6b32, roughness: 0.95 }));
    shrub.position.set(x - 3.4, 1.25, z + 0.3);
    shrub.castShadow = true;
    root.add(shrub);
  }

  // parked cars along the kerb, angled with the street
  const parked = [
    [-96, 60.6, 0.06], [-64, 60.4, -0.04], [-28, 60.8, 0.02], [16, 60.5, 0.03],
    [52, 60.7, -0.02], [88, 60.6, 0.05], [120, 60.4, 0.0],
  ];
  const carCols = [0xb8bcc0, 0x2f3a44, 0xd8d2c4, 0x6d2f2c, 0x2c4a3a, 0xc9a03a, 0x8a8f93];
  parked.forEach(([x, z, r], i) => {
    if (!furn(x, z)) return;
    const c = carMesh(carCols[i % carCols.length], glassM, tyreM);
    c.position.set(x, 0, z);
    c.rotation.y = r;
    root.add(c);
  });

  // ---- bus shelter, traffic lights, billboard, petrol station -----------
  {
    const bx = 44, bz = 64.5;
    if (distToNet(bx, bz, segs) > 9) {
      // shelter: two side panels, a roof, a bench and a sign board
      for (const s of [-1, 1]) glassGeo.push(boxAt(bx + s * 2.4, 1.35, bz + 0.4, 0.12, 2.4, 1.6, 0));
      trimGeo.push(boxAt(bx, 2.62, bz + 0.4, 5.4, 0.16, 2.0, 0));
      trimGeo.push(boxAt(bx, 2.72, bz + 1.35, 5.4, 0.22, 0.2, 0));
      trimGeo.push(boxAt(bx, 0.46, bz + 0.9, 3.6, 0.12, 0.5, 0));
      for (const s of [-1, 1]) trimGeo.push(boxAt(bx + s * 1.6, 0.23, bz + 0.9, 0.16, 0.46, 0.46, 0));
      const busTex = signTexture('موقف أتوبيس', 0x2b4a7a, 0xffffff);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 1.5), new THREE.MeshStandardMaterial({ map: busTex, roughness: 0.7, emissive: 0x1a2c48, emissiveIntensity: 0.4 }));
      bm.position.set(bx - 2.55, 2.0, bz + 0.4);
      root.add(bm);
    }

    // traffic lights on the junction corners
    const lights = [[-26, 46], [-6, 46], [-26, 66], [-6, 66]];
    for (const [lx, lz] of lights) {
      if (distToNet(lx, lz, segs) < 7) continue;
      metalGeo.push(boxAt(lx, 2.4, lz, 0.16, 4.8, 0.16, 0));
      darkGeo.push(boxAt(lx, 4.55, lz, 0.42, 1.1, 0.42, 0));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0x2a2a2a, emissive: 0xff3b30, emissiveIntensity: 1.4 }));
      lamp.position.set(lx, 4.9, lz + 0.24);
      root.add(lamp);
    }

    // billboard facing the gate
    const px2 = 96, pz2 = 34;
    if (distToNet(px2, pz2, segs) > 12 && !inPoly(px2, pz2, data.campus)) {
      for (const s of [-1, 1]) metalGeo.push(boxAt(px2 + s * 3.2, 3.2, pz2, 0.22, 6.4, 0.22, 0));
      const bbTex = signTexture('جامعة أسيوط', 0xf2efe6, 0x1f4f8f);
      const bb = new THREE.Mesh(new THREE.BoxGeometry(9.0, 3.6, 0.3),
        new THREE.MeshStandardMaterial({ map: bbTex, roughness: 0.8, emissive: 0x2b3f63, emissiveIntensity: 0.25 }));
      bb.position.set(px2, 6.6, pz2);
      bb.castShadow = true;
      root.add(bb);
    }

    // petrol station on the corner: canopy on four columns, two pumps, a kiosk
    const gx2 = -186, gz2 = 74;
    if (distToNet(gx2, gz2, segs) > 16) {
      for (const [ox, oz] of [[-5, -3.4], [5, -3.4], [-5, 3.4], [5, 3.4]]) {
        trimGeo.push(boxAt(gx2 + ox, 2.6, gz2 + oz, 0.5, 5.2, 0.5, 0));
      }
      trimGeo.push(boxAt(gx2, 5.4, gz2, 13.0, 0.5, 9.0, 0));
      trimGeo.push(boxAt(gx2, 5.75, gz2, 13.6, 0.3, 9.6, 0));
      for (const ox of [-2.6, 2.6]) {
        darkGeo.push(boxAt(gx2 + ox, 0.55, gz2, 0.9, 1.1, 0.6, 0));
        metalGeo.push(boxAt(gx2 + ox, 1.5, gz2, 0.7, 0.8, 0.4, 0));
      }
      const kiosk = new THREE.Mesh(new THREE.BoxGeometry(6.5, 3.4, 5.0),
        new THREE.MeshStandardMaterial({ color: 0xd9d3c4, roughness: 0.92 }));
      kiosk.position.set(gx2 + 11.5, 1.7, gz2 + 4.0);
      kiosk.castShadow = true; kiosk.receiveShadow = true;
      root.add(kiosk);
      glassGeo.push(boxAt(gx2 + 11.5, 1.9, gz2 + 1.44, 5.4, 2.2, 0.14, 0));
      const pTex = signTexture('محطة بنزين', 0x1f6f5c, 0xffffff);
      const ps = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 0.2),
        new THREE.MeshStandardMaterial({ map: pTex, roughness: 0.7, emissive: 0x1c4a3e, emissiveIntensity: 0.5 }));
      ps.position.set(gx2, 5.9, gz2 - 4.9);
      root.add(ps);
      footprints.push([gx2 - 7, gz2 - 5, gx2 + 15, gz2 + 7]);
      paveGeo.push(boxAt(gx2 + 2, 0.06, gz2, 26, 0.12, 20, 0));
      // driveway apron linking the forecourt to the road
      paveGeo.push(boxAt(gx2, 0.05, gz2 - 14, 16, 0.1, 10, 0));
    }
  }

  // ---- a few moving cars along the front road --------------------------
  const movers = [];
  const lanes = [
    { z: 55.4, dir: 1, from: -190, to: 190, speed: 9 },
    { z: 49.6, dir: -1, from: 190, to: -190, speed: 11 },
  ];
  for (const lane of lanes) {
    for (let k = 0; k < 3; k++) {
      const c = carMesh(carCols[(k + 2) % carCols.length], glassM, tyreM);
      c.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const startX = lane.from + (lane.to - lane.from) * (k / 3);
      c.position.set(startX, 0, lane.z);
      root.add(c);
      movers.push({ mesh: c, lane, x: startX });
    }
  }

  const mk = (geos, mat) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeoms(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
  };
  mk(wallGeo, new THREE.MeshStandardMaterial({ color: 0xd8cfbe, roughness: 0.95 }));
  mk(glassGeo, glassM);
  mk(shopGlassGeo, shopGlassM);
  mk(litGeo, litM);
  mk(trimGeo, trimM);
  mk(darkGeo, darkM);
  mk(metalGeo, metalM);
  mk(paveGeo, new THREE.MeshStandardMaterial({ color: 0x9c988f, roughness: 0.97 }));
  mk(kerbGeo, new THREE.MeshStandardMaterial({ color: 0xe2ddd0, roughness: 0.9 }));

  scene.userData.streetFootprints = footprints;

  function update(dt) {
    for (const m of movers) {
      m.x += m.lane.dir * m.lane.speed * dt;
      const span = m.lane.to - m.lane.from;
      if (m.lane.dir > 0 && m.x > m.lane.to) m.x = m.lane.from;
      if (m.lane.dir < 0 && m.x < m.lane.to) m.x = m.lane.from;
      m.mesh.position.x = m.x;
    }
  }

  return { update, footprints };
}
