import * as THREE from 'three';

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
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.98 }));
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
      if (okSpot(px, pz)) treeSpots.push([px, pz]);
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
    crowns.castShadow = true;
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    treeSpots.forEach(([x, z], i) => {
      const sc = 0.8 + ((i * 37) % 11) / 22;
      m4.makeTranslation(x, 0, z); m4.scale(new THREE.Vector3(sc, sc, sc));
      trunks.setMatrixAt(i, m4);
      const m2 = new THREE.Matrix4().makeTranslation(x, 3.1 * sc, z);
      m2.scale(new THREE.Vector3(sc * 0.95, sc * 0.9, sc * 0.95));
      crowns.setMatrixAt(i, m2);
      col.setHSL(0.24 + ((i * 13) % 7) / 90, 0.4, 0.24 + ((i * 29) % 9) / 60);
      crowns.setColorAt(i, col);
    });
    scene.add(trunks); scene.add(crowns);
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

  window.__walkFurniture = { trees: treeSpots.length, benches: benchSpots.length, lamps: lampSpots.length };

  window.__paths = made;
  window.__walks = walks;
  return walks;
}
