import * as THREE from 'three';
import { TEX } from './tex.js';
import { addDapple } from './world.js';

// Campus footpaths: every building gets a paved walk from its front door to the
// nearest road, so the ground between the blocks reads as a campus instead of
// lawn with buildings standing on it. Paths are 2.4 m wide, laid at y 0.15 -
// under the roads (0.16) so a junction does not z-fight, over the ground (0.12).

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

function nearestOnRoads(roads, x, z) {
  let best = null, bd = Infinity;
  for (const r of roads) {
    const p = r.p;
    for (let i = 0; i < p.length - 1; i++) {
      const [x1, z1] = p[i], [x2, z2] = p[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const L2 = dx * dx + dz * dz;
      if (L2 < 1e-6) continue;
      let t = ((x - x1) * dx + (z - z1) * dz) / L2;
      t = Math.max(0, Math.min(1, t));
      const qx = x1 + dx * t, qz = z1 + dz * t;
      const d = Math.hypot(qx - x, qz - z);
      if (d < bd) { bd = d; best = [qx, qz]; }
    }
  }
  return best ? { x: best[0], z: best[1], d: bd } : null;
}

function mergeGeos(list) {
  const gs = list.map(g => (g.index ? g.toNonIndexed() : g));
  let n = 0;
  for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of gs) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

// A park or roadside tree crown was a single icosahedron, which reads as one dark
// faceted lump the moment you are close to it. A ring of smaller leaf clumps around
// the crown breaks the silhouette from any angle. One instanced mesh for the whole
// scatter, so this costs a draw call and no per-tree geometry.
function addCrownClumps(scene, list) {
  if (!list.length) return;
  const g = new THREE.IcosahedronGeometry(1, 1);   // 80 faces, not 20: up close the 20-face
  // clump read as a green polyhedron next to the lens, which is the one thing not to show
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, vertexColors: false });
  const im = new THREE.InstancedMesh(g, m, list.length);
  im.frustumCulled = false;   // instances are everywhere; the origin-sphere test would cull them
  im.castShadow = false; im.receiveShadow = true;
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  list.forEach((p, i) => {
    q.setFromAxisAngle(up, p.rot);
    mm.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.s, p.s * 0.92, p.s));
    im.setMatrixAt(i, mm);
    im.setColorAt(i, c.setHSL(p.hue, p.sat, p.lit));
  });
  scene.add(im);
}

function crownClumpList(spots, cyFn, rFn, scFn, hueFn, satFn, litFn, per) {
  const out = [];
  let seed = 0x2c1b93;
  const rr = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  spots.forEach((sp, i) => {
    const x = sp[0], z = sp[1], cy = cyFn(i), r = rFn(i), sc = scFn(i);
    for (let k = 0; k < per; k++) {
      const a = (k / per) * Math.PI * 2 + rr() * 0.8;
      const rad = r * (0.62 + rr() * 0.42);
      out.push({
        x: x + Math.cos(a) * rad,
        y: cy + (rr() - 0.35) * r * 0.75,
        z: z + Math.sin(a) * rad,
        s: r * (0.34 + rr() * 0.20),
        rot: rr() * Math.PI * 2,
        hue: hueFn(i), sat: satFn(i), lit: litFn(i) + (rr() - 0.5) * 0.05,
      });
    }
  });
  return out;
}

export function addPaths(scene, data) {
  const roads = data.roads || [];
  const builds = (data.buildings || []).filter(b => b.p && b.p.length > 2);
  if (!roads.length || !builds.length) return;

  const pos = [], nor = [], uv = [];
  const walks = [];
  const quad = (ax, az, bx, bz, cx, cz, dx, dz) => {
    const y = 0.15;
    const v = [
      [ax, y, az], [bx, y, bz], [cx, y, cz],
      [ax, y, az], [cx, y, cz], [dx, y, dz],
    ];
    for (const p of v) { pos.push(p[0], p[1], p[2]); nor.push(0, 1, 0); uv.push(p[0] / 6, p[2] / 6); }
  };

  let made = 0;
  for (const b of builds) {
    const poly = b.p;
    const xs = poly.map(q => q[0]), zs = poly.map(q => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const near = nearestOnRoads(roads, cx, cz);
    if (!near || near.d > 75) continue;

    let dx = near.x - cx, dz = near.z - cz;
    const L = Math.hypot(dx, dz);
    if (L < 3) continue;
    dx /= L; dz /= L;

    // walk out from the centre until we leave the footprint: that is the front edge
    let t = 0;
    while (t < 40 && pointInPoly(cx + dx * t, cz + dz * t, poly)) t += 0.5;
    if (t >= 40) continue;
    const sx = cx + dx * (t + 0.4), sz = cz + dz * (t + 0.4);

    // the walk must not cut through another building
    let blocked = false;
    const segLen = Math.hypot(near.x - sx, near.z - sz);
    for (const o of builds) {
      if (o === b) continue;
      const oxs = o.p.map(q => q[0]), ozs = o.p.map(q => q[1]);
      const minx = Math.min(...oxs) - 1, maxx = Math.max(...oxs) + 1;
      const minz = Math.min(...ozs) - 1, maxz = Math.max(...ozs) + 1;
      for (let s = 0; s <= segLen; s += 3) {
        const px = sx + (near.x - sx) * (s / segLen), pz = sz + (near.z - sz) * (s / segLen);
        if (px > minx && px < maxx && pz > minz && pz < maxz && pointInPoly(px, pz, o.p)) { blocked = true; break; }
      }
      if (blocked) break;
    }
    if (blocked) continue;

    // paved forecourt at the door: a light pad that reads from the air even when
    // the walk to the road is only a few metres
    {
      // the plaza scales with the building, so the faculties get a real forecourt
      let area = 0;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        area += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
      }
      area = Math.abs(area) / 2;
      const aw = Math.min(13, Math.max(4.5, area / 220));
      const ad = 6.5 + Math.min(7, area / 500);
      const pnx = dz, pnz = -dx;
      quad(sx + pnx * aw, sz + pnz * aw,
           sx + pnx * aw + dx * ad, sz + pnz * aw + dz * ad,
           sx - pnx * aw + dx * ad, sz - pnz * aw + dz * ad,
           sx - pnx * aw, sz - pnz * aw);
    }

    // strip along the walk
    walks.push([[sx, sz], [near.x, near.z]]);
    const nx = dz * 1.5, nz = -dx * 1.5;
    for (let s = 0; s < segLen; s += 4) {
      const t0 = s / segLen, t1 = Math.min(1, (s + 4) / segLen);
      const x0 = sx + (near.x - sx) * t0, z0 = sz + (near.z - sz) * t0;
      const x1 = sx + (near.x - sx) * t1, z1 = sz + (near.z - sz) * t1;
      quad(x0 + nx, z0 + nz, x1 + nx, z1 + nz, x1 - nx, z1 - nz, x0 - nx, z0 - nz);
    }
    made++;
  }

  // desire paths: each building also links to its nearest neighbour, so the lawns
  // between blocks carry the walks people actually take instead of only the
  // building-to-road spur. One pair is drawn once, and only when the line is clear
  // of buildings.
  {
    const seen = new Set();
    const edge = (b) => {
      const xs = b.p.map(q => q[0]), zs = b.p.map(q => q[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
    };
    const centres = builds.map(edge);
    const clear = (ax, az, bx, bz, skipA, skipB) => {
      const L = Math.hypot(bx - ax, bz - az);
      for (const o of builds) {
        if (o === skipA || o === skipB) continue;
        const oxs = o.p.map(q => q[0]), ozs = o.p.map(q => q[1]);
        const minx = Math.min(...oxs) - 1, maxx = Math.max(...oxs) + 1;
        const minz = Math.min(...ozs) - 1, maxz = Math.max(...ozs) + 1;
        for (let t = 0; t <= L; t += 3) {
          const px = ax + (bx - ax) * (t / L), pz = az + (bz - az) * (t / L);
          if (px > minx && px < maxx && pz > minz && pz < maxz && pointInPoly(px, pz, o.p)) return false;
        }
      }
      return true;
    };
    const fromEdge = (b, tx, tz) => {
      const [cx, cz] = edge(b);
      let dx = tx - cx, dz = tz - cz;
      const L = Math.hypot(dx, dz);
      if (L < 1) return null;
      dx /= L; dz /= L;
      let t = 0;
      while (t < 45 && pointInPoly(cx + dx * t, cz + dz * t, b.p)) t += 0.5;
      if (t >= 45) return null;
      return [cx + dx * (t + 0.4), cz + dz * (t + 0.4)];
    };
    for (let i = 0; i < builds.length; i++) {
      let bestJ = -1, bd = Infinity;
      for (let j = 0; j < builds.length; j++) {
        if (j === i) continue;
        const d = Math.hypot(centres[i][0] - centres[j][0], centres[i][1] - centres[j][1]);
        if (d < bd) { bd = d; bestJ = j; }
      }
      if (bestJ < 0 || bd > 135) continue;
      const key = i < bestJ ? i + ':' + bestJ : bestJ + ':' + i;
      if (seen.has(key)) continue;
      seen.add(key);
      const a = fromEdge(builds[i], centres[bestJ][0], centres[bestJ][1]);
      const b2 = fromEdge(builds[bestJ], centres[i][0], centres[i][1]);
      if (!a || !b2) continue;
      if (!clear(a[0], a[1], b2[0], b2[1], builds[i], builds[bestJ])) continue;
      const L = Math.hypot(b2[0] - a[0], b2[1] - a[1]);
      if (L < 6) continue;
      const dx = (b2[0] - a[0]) / L, dz = (b2[1] - a[1]) / L;
      walks.push([a, b2]);
      const nx = dz * 1.2, nz = -dx * 1.2;
      for (let s = 0; s < L; s += 4) {
        const t0 = s / L, t1 = Math.min(1, (s + 4) / L);
        const x0 = a[0] + (b2[0] - a[0]) * t0, z0 = a[1] + (b2[1] - a[1]) * t0;
        const x1 = a[0] + (b2[0] - a[0]) * t1, z1 = a[1] + (b2[1] - a[1]) * t1;
        quad(x0 + nx, z0 + nz, x1 + nx, z1 + nz, x1 - nx, z1 - nz, x0 - nx, z0 - nz);
      }
      made++;
    }
  }

  if (!pos.length) return [];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // the walks were one flat beige slab with no surface at all, which is what made the
  // plazas read as untextured geometry; a paving texture over the metres-scale UVs the
  // quads already carry gives them joints and wear
  const pave = TEX.tile ? TEX.tile.clone() : null;
  if (pave) {
    pave.wrapS = pave.wrapT = THREE.RepeatWrapping;
    pave.repeat.set(2.4, 2.4);
    pave.needsUpdate = true;
  }
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    map: pave, color: pave ? 0xd8d2c4 : 0xbdb6a6, roughness: 0.98,
  }));
  m.receiveShadow = true;
  scene.add(m);

  // trees on alternate sides of each walk, with benches and lamp posts on the
  // other side, so the paths read as planted campus avenues
  const okSpot = (px, pz) => {
    for (const b of builds) if (pointInPoly(px, pz, b.p)) return false;
    for (const r of roads) {
      const rp = r.p;
      for (let i = 0; i < rp.length - 1; i++) {
        const [x1, z1] = rp[i], [x2, z2] = rp[i + 1];
        const vx = x2 - x1, vz = z2 - z1;
        const L2 = vx * vx + vz * vz;
        let u = L2 > 1e-6 ? ((px - x1) * vx + (pz - z1) * vz) / L2 : 0;
        u = Math.max(0, Math.min(1, u));
        if (Math.hypot(x1 + vx * u - px, z1 + vz * u - pz) < (r.w || 3) / 2 + 3) return false;
      }
    }
    return true;
  };
  const treeSpots = [], benchSpots = [], lampSpots = [];
  for (const w of walks) {
    const L = Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]);
    if (L < 11) continue;
    const dx = (w[1][0] - w[0][0]) / L, dz = (w[1][1] - w[0][1]) / L;
    let k = 0;
    for (let t = 6; t < L - 3; t += 12) {
      k++;
      const side = k % 2 ? 1 : -1;
      const nx = dz * side, nz = -dx * side;
      const px = w[0][0] + dx * t + nx * 5.4, pz = w[0][1] + dz * t + nz * 5.4;
      const nr = nearestOnRoads(roads, px, pz);
      // no round crown within 22 m of a carriageway: the strip the player drives past is
      // palms, and a faceted blob belongs deeper in the campus
      if (okSpot(px, pz) && (!nr || nr.d > 22)) treeSpots.push([px, pz]);
      if (k % 3 === 0) {
        const bx = w[0][0] + dx * t - nx * 5.0, bz = w[0][1] + dz * t - nz * 5.0;
        if (okSpot(bx, bz)) benchSpots.push([bx, bz, Math.atan2(-nx, -nz)]);
      }
      if (k % 5 === 3) {
        const lx = w[0][0] + dx * t - nx * 6.4, lz = w[0][1] + dz * t - nz * 6.4;
        if (okSpot(lx, lz)) lampSpots.push([lx, lz]);
      }
    }
  }

  const place = (spots, parts) => {
    for (const part of parts) {
      const im = new THREE.InstancedMesh(part.g, part.m, spots.length);
      im.castShadow = part.shadow !== false;
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      spots.forEach((sp, i) => {
        e.set(0, sp[2] || 0, 0); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(sp[0], 0, sp[1]), q, new THREE.Vector3(1, 1, 1));
        im.setMatrixAt(i, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      scene.add(im);
    }
  };

  if (treeSpots.length) {
    const trunkG = new THREE.CylinderGeometry(0.17, 0.24, 3.0, 6);
    trunkG.translate(0, 1.5, 0);
    const crownG = new THREE.IcosahedronGeometry(1.8, 0);
    const trunkM = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 1 });
    const crownM = new THREE.MeshStandardMaterial({ color: 0x4a7a34, roughness: 1, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkG, trunkM, treeSpots.length);
    const crowns = new THREE.InstancedMesh(crownG, crownM, treeSpots.length);
    // a solid icosahedron crown throws a solid hexagonal shadow, and on grass that
    // shadow came out near black, so the lawn looked like it had holes punched in it.
    // The crown stops casting; a dappled card casts the broken shade instead, which is
    // the same treatment the campus trees and the palms already use.
    crowns.castShadow = false;
    const treeDapple = [];
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    treeSpots.forEach(([x, z], i) => {
      const sc = 0.8 + ((i * 37) % 11) / 22;
      treeDapple.push({ x, z, r: 4.6 * sc, y: 3.1 * sc + 0.5, h: 3.1 * sc + 1.8 * sc });
      m4.makeTranslation(x, 0, z); m4.scale(new THREE.Vector3(sc, sc, sc));
      trunks.setMatrixAt(i, m4);
      const m2 = new THREE.Matrix4().makeTranslation(x, 3.1 * sc, z);
      m2.scale(new THREE.Vector3(sc * 0.95, sc * 0.9, sc * 0.95));
      crowns.setMatrixAt(i, m2);
      col.setHSL(0.24 + ((i * 13) % 7) / 90, 0.4, 0.24 + ((i * 29) % 9) / 60);
      crowns.setColorAt(i, col);
    });
    scene.add(trunks); scene.add(crowns);
    addDapple(scene, treeDapple);
    addCrownClumps(scene, crownClumpList(treeSpots,
      (i) => 3.1 * (0.8 + ((i * 37) % 11) / 22),
      (i) => 1.7 * (0.8 + ((i * 37) % 11) / 22),
      () => 1,
      (i) => 0.24 + ((i * 13) % 7) / 90,
      () => 0.4,
      (i) => 0.26 + ((i * 29) % 9) / 60, 7));
  }

  if (benchSpots.length) {
    const woodM = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.85 });
    const metalM = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.7 });
    const seatG = new THREE.BoxGeometry(1.9, 0.09, 0.55); seatG.translate(0, 0.45, 0.15);
    const backG = new THREE.BoxGeometry(1.9, 0.42, 0.07); backG.translate(0, 0.79, 0.40);
    const legG = new THREE.BoxGeometry(0.1, 0.45, 0.5); legG.translate(0, 0.22, 0.15);
    const legG2 = legG.clone(); legG2.translate(0.78, 0, 0);
    const legG3 = legG.clone(); legG3.translate(-0.78, 0, 0);
    place(benchSpots, [
      { g: seatG, m: woodM }, { g: backG, m: woodM },
      { g: legG2, m: metalM }, { g: legG3, m: metalM },
    ]);
  }

  if (lampSpots.length) {
    const poleG = new THREE.CylinderGeometry(0.085, 0.11, 4.6, 6); poleG.translate(0, 2.3, 0);
    const headG = new THREE.BoxGeometry(0.52, 0.14, 0.26); headG.translate(0, 4.6, 0);
    const metalM = new THREE.MeshStandardMaterial({ color: 0x394049, roughness: 0.6 });
    const glassM = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.35, emissive: 0x22252a });
    place(lampSpots, [{ g: poleG, m: metalM }, { g: headG, m: glassM }]);
  }

  // ---- roadside planting --------------------------------------------------
  // From the driver's seat the lawns between the blocks were bare green and the
  // road edges were empty kerb. A tree every 17 m along every road, staggered
  // side to side, and a row of palms down the avenue: it gives the eye something
  // to measure speed against and makes the drives between faculties read planted.
  const nearWalk = (px, pz) => {
    for (const w of walks) {
      const [x1, z1] = w[0], [x2, z2] = w[1];
      const vx = x2 - x1, vz = z2 - z1;
      const L2 = vx * vx + vz * vz;
      let u = L2 > 1e-6 ? ((px - x1) * vx + (pz - z1) * vz) / L2 : 0;
      u = Math.max(0, Math.min(1, u));
      if (Math.hypot(x1 + vx * u - px, z1 + vz * u - pz) < 2.6) return true;
    }
    return false;
  };
  const roadTrees = [];
  for (const r of roads) {
    const rp = r.p, half = (r.w || 3) / 2;
    for (let i = 0; i < rp.length - 1; i++) {
      const [x1, z1] = rp[i], [x2, z2] = rp[i + 1];
      const L = Math.hypot(x2 - x1, z2 - z1);
      if (L < 1e-3) continue;
      const dx = (x2 - x1) / L, dz = (z2 - z1) / L;
      let k = i;
      for (let t = 8; t < L - 4; t += 17) {
        k++;
        const side = k % 2 ? 1 : -1;
        const nx = dz * side, nz = -dx * side;
        const off = half + 6.0 + ((k * 7) % 5) * 0.35;
        const px = x1 + dx * t + nx * off, pz = z1 + dz * t + nz * off;
        if (okSpot(px, pz) && !nearWalk(px, pz)) roadTrees.push([px, pz, (k * 2.1) % 6.283]);
      }
    }
  }
  const avRoad = roads.find(r => (r.w || 0) >= 16);
  const avX = avRoad ? avRoad.p[0][0] : -16;
  // palms sit on the avenue lawns, closer to the kerb than a street tree would,
  // so they get their own clearance test instead of the 3 m road buffer
  const okPalm = (px, pz) => {
    for (const b of builds) if (pointInPoly(px, pz, b.p)) return false;
    for (const r of roads) {
      const rp = r.p;
      for (let i = 0; i < rp.length - 1; i++) {
        const [x1, z1] = rp[i], [x2, z2] = rp[i + 1];
        const vx = x2 - x1, vz = z2 - z1;
        const L2 = vx * vx + vz * vz;
        let u = L2 > 1e-6 ? ((px - x1) * vx + (pz - z1) * vz) / L2 : 0;
        u = Math.max(0, Math.min(1, u));
        if (Math.hypot(x1 + vx * u - px, z1 + vz * u - pz) < (r.w || 3) / 2 + 2.6) return false;
      }
    }
    return true;
  };
  const palmSpots = [];
  for (let z = -8; z > -196; z -= 13) {
    for (const s of [-1, 1]) {
      for (const off of [12.0, 15.2]) {
        const px = avX + s * off, pz = z + (s > 0 ? 0 : 6);
        if (okPalm(px, pz)) { palmSpots.push([px, pz, (z * 0.7) % 6.283]); break; }
      }
    }
  }

  // planted belt around the built campus. The lawn stops at the desert in a hard
  // line; a double row of trees on the built-area hull makes that edge read as a
  // planted boundary instead of mown grass giving up.
  const hullPts = [];
  for (const b of builds) for (const q of b.p) hullPts.push(q);
  hullPts.sort((a, c) => a[0] - c[0] || a[1] - c[1]);
  const cross = (o, a, c) => (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]);
  const lower = [], upper = [];
  for (const q of hullPts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (let i = hullPts.length - 1; i >= 0; i--) {
    const q = hullPts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  if (hull.length > 2) {
    let hx = 0, hz = 0;
    for (const q of hull) { hx += q[0]; hz += q[1]; }
    hx /= hull.length; hz /= hull.length;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], c = hull[(i + 1) % hull.length];
      const ex = c[0] - a[0], ez = c[1] - a[1];
      const L = Math.hypot(ex, ez);
      if (L < 4) continue;
      const nx = ez / L, nz = -ex / L;
      // outward normal: whichever way points away from the campus centre
      const mx = (a[0] + c[0]) / 2 - hx, mz = (a[1] + c[1]) / 2 - hz;
      const sgn = nx * mx + nz * mz > 0 ? 1 : -1;
      let k = i;
      for (let t = 4; t < L; t += 11) {
        k++;
        // round trees are pushed back off the carriageway: the strip along the road is palms
        // only, and a round crown belongs deeper in the campus, not three metres from the lens
        for (const off of [26, 34]) {
          const px = a[0] + (ex / L) * t + nx * sgn * off;
          const pz = a[1] + (ez / L) * t + nz * sgn * off;
          if (okSpot(px, pz) && !nearWalk(px, pz)) roadTrees.push([px, pz, (k * 1.7 + off) % 6.283]);
        }
      }
    }
  }

  if (roadTrees.length) {
    const trunkG = new THREE.CylinderGeometry(0.16, 0.24, 3.4, 6); trunkG.translate(0, 1.7, 0);
    const crownG = new THREE.IcosahedronGeometry(2.1, 0);
    const trunkM = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 1 });
    const crownM = new THREE.MeshStandardMaterial({ color: 0x4a7a34, roughness: 1, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkG, trunkM, roadTrees.length);
    const crowns = new THREE.InstancedMesh(crownG, crownM, roadTrees.length);
    crowns.castShadow = false;   // dappled card below casts the shade, not the solid crown
    const roadDapple = [];
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    roadTrees.forEach(([x, z, rot], i) => {
      const sc = 0.85 + ((i * 31) % 13) / 24;
      roadDapple.push({ x, z, r: 5.2 * sc, y: 3.5 * sc + 0.5, h: 3.5 * sc + 2.1 * sc });
      m4.makeRotationY(rot); m4.setPosition(x, 0, z); m4.scale(new THREE.Vector3(sc, sc, sc));
      trunks.setMatrixAt(i, m4);
      const m2 = new THREE.Matrix4().makeRotationY(rot);
      m2.setPosition(x, 3.5 * sc, z);
      m2.scale(new THREE.Vector3(sc * 0.95, sc * 0.92, sc * 0.95));
      crowns.setMatrixAt(i, m2);
      col.setHSL(0.235 + ((i * 11) % 9) / 100, 0.42, 0.22 + ((i * 23) % 9) / 70);
      crowns.setColorAt(i, col);
    });
    scene.add(trunks); scene.add(crowns);
    addDapple(scene, roadDapple);
    addCrownClumps(scene, crownClumpList(roadTrees,
      (i) => 3.5 * (0.85 + ((i * 31) % 13) / 24),
      (i) => 2.0 * (0.85 + ((i * 31) % 13) / 24),
      () => 1,
      (i) => 0.235 + ((i * 11) % 9) / 100,
      () => 0.42,
      (i) => 0.24 + ((i * 23) % 9) / 70, 7));
  }

  if (palmSpots.length) {
    // date palms down the avenue: a tall tapered trunk and six drooping fronds
    const trunkG = new THREE.CylinderGeometry(0.15, 0.26, 9.2, 7); trunkG.translate(0, 4.6, 0);
    const fronds = [];
    for (let f = 0; f < 8; f++) {
      const a = (f / 8) * Math.PI * 2;
      const g = new THREE.BoxGeometry(0.26, 0.07, 3.2);
      g.translate(0, 0, 1.6);
      g.rotateX(-0.62);
      g.rotateY(a);
      g.translate(0, 9.0, 0);
      fronds.push(g);
    }
    for (let f = 0; f < 5; f++) {
      const a = (f / 5) * Math.PI * 2 + 0.6;
      const g = new THREE.BoxGeometry(0.22, 0.06, 2.0);
      g.translate(0, 0, 1.0);
      g.rotateX(-0.12);
      g.rotateY(a);
      g.translate(0, 9.15, 0);
      fronds.push(g);
    }
    const knobG = new THREE.SphereGeometry(0.4, 7, 5); knobG.translate(0, 9.0, 0);
    fronds.push(knobG);
    const crownG = mergeGeos(fronds);
    const trunkM = new THREE.MeshStandardMaterial({ color: 0x8d7a5a, roughness: 1 });
    const frondM = new THREE.MeshStandardMaterial({ color: 0x4e7f38, roughness: 0.95, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkG, trunkM, palmSpots.length);
    const crowns = new THREE.InstancedMesh(crownG, frondM, palmSpots.length);
    crowns.castShadow = true;
    const m4 = new THREE.Matrix4();
    palmSpots.forEach(([x, z, rot], i) => {
      const sc = 0.9 + ((i * 17) % 7) / 30;
      m4.makeRotationY(rot); m4.setPosition(x, 0, z); m4.scale(new THREE.Vector3(sc, sc, sc));
      trunks.setMatrixAt(i, m4);
      crowns.setMatrixAt(i, m4);
    });
    scene.add(trunks); scene.add(crowns);
  }

  // ---- campus lawn planting -----------------------------------------------
  // From the chase camera the lawns between the blocks were one flat sheet of green:
  // trees stand in rows along the walks and the roads, and everything between them is
  // empty. A campus lawn is not empty, it is bedded out. Bushes are scattered in clumps
  // of three to six rather than evenly, and low flower tufts sit in the beds beside the
  // walks, so the green has something in it at bumper height.
  const lawnSpots = [], flowerSpots = [];
  if (data.campus && data.campus.length > 5) {
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const q of data.campus) {
      if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0];
      if (q[1] < minZ) minZ = q[1]; if (q[1] > maxZ) maxZ = q[1];
    }
    // the campus polygon is the whole university grounds; keep the planting inside the
    // part the car actually drives through, or the far corners eat the instance budget
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const spanX = Math.min(maxX - minX, 620), spanZ = Math.min(maxZ - minZ, 700);
    let seed = 24681357;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const free = (px, pz) => {
      if (!pointInPoly(px, pz, data.campus)) return false;
      if (nearWalk(px, pz)) return false;
      return okSpot(px, pz);
    };
    // bushes go where the car passes, not evenly over the whole grounds: two thirds of
    // the clumps sit in a band along the road edges, which is the lawn the driver sees
    const roadEdges = [];
    for (const r of roads) {
      const rp = r.p, off = (r.w || 3) / 2 + 11;
      for (let i = 0; i < rp.length - 1; i++) {
        const [x1, z1] = rp[i], [x2, z2] = rp[i + 1];
        const L = Math.hypot(x2 - x1, z2 - z1);
        if (L < 6) continue;
        const dx = (x2 - x1) / L, dz = (z2 - z1) / L;
        for (let t = 0; t < L; t += 5) {
          for (const sgn of [-1, 1]) {
            roadEdges.push([x1 + dx * t + dz * sgn * off, z1 + dz * t - dx * sgn * off]);
          }
        }
      }
    }
    for (let tries = 0; tries < 9000 && lawnSpots.length < 1500; tries++) {
      let px, pz;
      if (roadEdges.length && rnd() < 0.66) {
        const e = roadEdges[Math.floor(rnd() * roadEdges.length)];
        px = e[0] + (rnd() - 0.5) * 9; pz = e[1] + (rnd() - 0.5) * 9;
      } else {
        px = cx + (rnd() - 0.5) * spanX; pz = cz + (rnd() - 0.5) * spanZ;
      }
      if (!free(px, pz)) continue;
      const n = 4 + Math.floor(rnd() * 4);          // a clump, not a lone dot
      const rr = 1.1 + rnd() * 1.5;
      for (let k = 0; k < n; k++) {
        const a = rnd() * 6.283, d = rnd() * rr;
        const bx = px + Math.cos(a) * d, bz = pz + Math.sin(a) * d;
        if (!free(bx, bz)) continue;
        lawnSpots.push([bx, bz, rnd() * 6.283, 0.7 + rnd() * 0.9]);
      }
    }
    // flower tufts: short runs of bedding along the walks, the way a campus beds its
    // path edges, in three colours that read against the lawn
    for (const w of walks) {
      const L = Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]);
      if (L < 14 || flowerSpots.length > 1400) continue;
      const dx = (w[1][0] - w[0][0]) / L, dz = (w[1][1] - w[0][1]) / L;
      const nx = dz, nz = -dx;
      const side = rnd() < 0.5 ? 1 : -1;
      for (let t = 4; t < L - 2; t += 0.75) {
        if (rnd() < 0.18) continue;
        const px = w[0][0] + dx * t + nx * side * (2.3 + rnd() * 0.7);
        const pz = w[0][1] + dz * t + nz * side * (2.3 + rnd() * 0.7);
        if (!pointInPoly(px, pz, data.campus) || !okSpot(px, pz)) continue;
        // the flower clumps are faceted lumps too, and two of them sat at the foot of the
        // faculty steps in the middle of every entrance shot: keep them off that doorstep
        if (Math.hypot(px + 381, pz + 72) < 26) continue;
        flowerSpots.push([px, pz, rnd() * 6.283, 0.85 + rnd() * 0.7, Math.floor(rnd() * 3)]);
      }
    }
  }
  if (lawnSpots.length) {
    const g = new THREE.IcosahedronGeometry(0.8, 0);
    const m = new THREE.MeshStandardMaterial({ color: 0x39662a, roughness: 1, flatShading: true });
    const im = new THREE.InstancedMesh(g, m, lawnSpots.length);
    im.castShadow = true; im.receiveShadow = true;
    im.frustumCulled = false;   // scattered instances: the origin bounding sphere culls them
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    lawnSpots.forEach(([x, z, rot, sc], i) => {
      e.set(0, rot, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0.42 * sc, z), q, new THREE.Vector3(sc * 1.05, sc * 0.66, sc));
      im.setMatrixAt(i, m4);
      col.setHSL(0.27 + ((i * 7) % 5) / 160, 0.34, 0.21 + ((i * 11) % 6) / 70);
      im.setColorAt(i, col);
    });
    scene.add(im);
  }
  if (flowerSpots.length) {
    const g = new THREE.IcosahedronGeometry(0.34, 0);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    const im = new THREE.InstancedMesh(g, m, flowerSpots.length);
    im.frustumCulled = false;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    const hues = [[0.98, 0.42, 0.44], [0.96, 0.72, 0.28], [0.94, 0.93, 0.88]];
    flowerSpots.forEach(([x, z, rot, sc, ci], i) => {
      e.set(0, rot, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0.30 * sc, z), q, new THREE.Vector3(sc, sc * 0.9, sc));
      im.setMatrixAt(i, m4);
      const c = hues[ci % 3];
      col.setRGB(c[0], c[1], c[2]);
      im.setColorAt(i, col);
    });
    scene.add(im);
  }

  // ---- desert scrub -------------------------------------------------------
  // Outside the campus polygon the ground is bare sand, which reads as an empty sheet
  // from the chase camera near the edge. Dry scrub and stones give it some texture
  // without pretending anything is built out there.
  const scrubSpots = [], rockSpots = [];
  {
    let hx = 0, hz = 0;
    for (const q of hull.length ? hull : [[0, 0]]) { hx += q[0]; hz += q[1]; }
    hx /= Math.max(1, hull.length); hz /= Math.max(1, hull.length);
    let seed = 987654321;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 12000 && scrubSpots.length + rockSpots.length < 2000; i++) {
      const px = hx + (rnd() - 0.5) * 1500, pz = hz + (rnd() - 0.5) * 1100;
      if (data.campus && data.campus.length > 5 && pointInPoly(px, pz, data.campus)) continue;
      let near = false;
      for (const r of roads) {
        const rp = r.p;
        for (let j = 0; j < rp.length - 1 && !near; j++) {
          const [x1, z1] = rp[j], [x2, z2] = rp[j + 1];
          const vx = x2 - x1, vz = z2 - z1;
          const L2 = vx * vx + vz * vz;
          let u = L2 > 1e-6 ? ((px - x1) * vx + (pz - z1) * vz) / L2 : 0;
          u = Math.max(0, Math.min(1, u));
          if (Math.hypot(x1 + vx * u - px, z1 + vz * u - pz) < (r.w || 3) / 2 + 5) near = true;
        }
        if (near) break;
      }
      if (near) continue;
      // nothing faceted on the faculty's doorstep: the rocks and scrub are kept clear of
      // the entrance steps, where they sat in the middle of the shot
      if (Math.hypot(px + 381, pz + 72) < 26) continue;
      if (rnd() < 0.74) scrubSpots.push([px, pz, rnd() * 6.283, 0.9 + rnd() * 1.6]);
      else rockSpots.push([px, pz, rnd() * 6.283, 0.6 + rnd() * 1.2]);
    }
  }
  if (scrubSpots.length) {
    const g = new THREE.IcosahedronGeometry(0.95, 0);
    const m = new THREE.MeshStandardMaterial({ color: 0x6d7343, roughness: 1, flatShading: true });
    const im = new THREE.InstancedMesh(g, m, scrubSpots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    scrubSpots.forEach(([x, z, rot, sc], i) => {
      e.set(0, rot, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0.35 * sc, z), q, new THREE.Vector3(sc, sc * 0.6, sc));
      im.setMatrixAt(i, m4);
      col.setHSL(0.19 + ((i * 13) % 7) / 120, 0.28, 0.24 + ((i * 7) % 5) / 50);
      im.setColorAt(i, col);
    });
    scene.add(im);
  }
  if (rockSpots.length) {
    const g = new THREE.DodecahedronGeometry(0.8, 0);
    const m = new THREE.MeshStandardMaterial({ color: 0x9a8e79, roughness: 1, flatShading: true });
    const im = new THREE.InstancedMesh(g, m, rockSpots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    rockSpots.forEach(([x, z, rot, sc], i) => {
      e.set(0, rot, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0.22 * sc, z), q, new THREE.Vector3(sc, sc * 0.55, sc * 0.9));
      im.setMatrixAt(i, m4);
    });
    scene.add(im);
  }

  window.__walkFurniture = { bushes: lawnSpots.length, flowers: flowerSpots.length, trees: treeSpots.length + roadTrees.length, benches: benchSpots.length, lamps: lampSpots.length, palms: palmSpots.length, scrub: scrubSpots.length, rocks: rockSpots.length };

  window.__paths = made;
  window.__walks = walks;
  return walks;
}
