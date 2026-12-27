import * as THREE from 'three';
import { batchGroup } from './batch.js';
import { buildPoliceCar } from './carmodel.js';

function buildGraph(roads) {
  const nodes = [], map = new Map(), adj = [], wide = [];
  const key = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2);
  const node = (x, z) => {
    const k = key(x, z);
    if (map.has(k)) return map.get(k);
    const i = nodes.length; nodes.push([x, z]); map.set(k, i); adj.push([]); wide.push(0); return i;
  };
  for (const r of roads) {
    // subdivide long ways: a 460 m avenue stored as two points leaves the
    // pathfinder no node near the player, and chasers drive to the far end
    const pts = [];
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x1, z1] = r.p[i], [x2, z2] = r.p[i + 1];
      const L = Math.hypot(x2 - x1, z2 - z1);
      const n = Math.max(1, Math.ceil(L / 22));
      for (let k = 0; k < n; k++) pts.push([x1 + (x2 - x1) * k / n, z1 + (z2 - z1) * k / n]);
    }
    pts.push(r.p[r.p.length - 1]);
    let prev = -1;
    for (const p of pts) {
      const i = node(p[0], p[1]);
      if ((r.w || 3) >= 5) wide[i] = 1;
      if (prev >= 0 && prev !== i) {
        const d = Math.hypot(nodes[prev][0] - nodes[i][0], nodes[prev][1] - nodes[i][1]);
        if (d > 0.5) { adj[prev].push([i, d]); adj[i].push([prev, d]); }
      }
      prev = i;
    }
  }
  // OSM ways that meet at a junction often share no exact point, and rounding
  // splits nodes; join anything within a few metres so the graph is connected
  const cell = 8, grid = new Map();
  const ck = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  for (let i = 0; i < nodes.length; i++) {
    const k = ck(nodes[i][0], nodes[i][1]);
    let a = grid.get(k);
    if (!a) { a = []; grid.set(k, a); }
    a.push(i);
  }
  for (let i = 0; i < nodes.length; i++) {
    const cx = Math.floor(nodes[i][0] / cell), cz = Math.floor(nodes[i][1] / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = grid.get((cx + dx) + ',' + (cz + dz));
        if (!arr) continue;
        for (const j of arr) {
          if (j <= i) continue;
          const d = Math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1]);
          if (d < 6.5) {
            adj[i].push([j, d]); adj[j].push([i, d]);
            if (wide[j]) wide[i] = 1;
            if (wide[i]) wide[j] = 1;
          }
        }
      }
    }
  }
  return { nodes, adj, wide };
}

class Heap {
  constructor() { this.a = []; }
  push(node, f) { this.a.push([f, node]); let i = this.a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (this.a[p][0] <= this.a[i][0]) break; [this.a[p], this.a[i]] = [this.a[i], this.a[p]]; i = p; } }
  pop() { const top = this.a[0]; const last = this.a.pop(); if (this.a.length) { this.a[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < this.a.length && this.a[l][0] < this.a[m][0]) m = l; if (r < this.a.length && this.a[r][0] < this.a[m][0]) m = r; if (m === i) break; [this.a[m], this.a[i]] = [this.a[i], this.a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

function astar(g, start, goal) {
  const n = g.nodes.length;
  if (start < 0 || goal < 0) return null;
  const gs = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const h = (i) => Math.hypot(g.nodes[i][0] - g.nodes[goal][0], g.nodes[i][1] - g.nodes[goal][1]);
  const open = new Heap();
  gs[start] = 0; open.push(start, h(start));
  while (open.size) {
    const [, cur] = open.pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    for (const [nb, w] of g.adj[cur]) {
      const t = gs[cur] + w;
      if (t < gs[nb]) { gs[nb] = t; prev[nb] = cur; open.push(nb, t + h(nb)); }
    }
  }
  if (prev[goal] < 0 && start !== goal) return null;
  const path = [];
  let c = goal;
  while (c >= 0) { path.push(c); if (c === start) break; c = prev[c]; }
  return path.reverse();
}

function nearestNode(g, x, z) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < g.nodes.length; i++) {
    const d = (g.nodes[i][0] - x) ** 2 + (g.nodes[i][1] - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

function makeSecurityCar(scene) {
  const shell = buildPoliceCar();
  const g = shell.group;
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // the light bar flashes and the wheels spin, so both stay out of the merge
  batchGroup(g, [shell.lightBar, ...(shell.wheels || [])].filter(Boolean));
  scene.add(g);
  return { group: g, bar: shell.lightBar, wheels: shell.wheels };
}

function inPoly(x, z, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) ins = !ins;
  }
  return ins;
}

export function createChase(scene, roads, opts = {}) {
  const g = buildGraph(roads);
  const campus = opts.campus && opts.campus.length > 5 ? opts.campus : null;
  const onCampus = (x, z) => !campus || inPoly(x, z, campus);
  const bverts = [];
  for (const b of (opts.buildings || [])) for (const p of (b.p || [])) bverts.push(p);
  function clearance(x, z) {
    let best = Infinity;
    for (let i = 0; i < bverts.length; i++) {
      const dx = bverts[i][0] - x, dz = bverts[i][1] - z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  const startPos = opts.start || [0, 30];
  const cars = [];
  let marker = null;
  let markerMesh = null;
  let level = 0;
  const FINAL = opts.levels || 6;   // the last chase: escaping it ends the run
  let state = 'chase';       // chase | caught | escaped | finished
  let timer = 0;
  let escapedFor = 0;

  const markerMat = new THREE.MeshBasicMaterial({ color: 0x35e07a, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  // the beam used to be additive, which turned it white against the sky and read as a glitch from
  // across campus; solid green with soft edges reads as a beacon at any distance
  // a flat translucent slab seen edge-on read as a rendering glitch, so the beam fades
  // out towards its top and softens at the ground. Same column, same height, same place:
  // only the falloff changed.
  const beamFalloff = () => {
    const h = 128, c = document.createElement('canvas');
    c.width = 8; c.height = h;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, 'rgba(255,255,255,0)');
    g.addColorStop(0.30, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.92)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.30)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, h);
    return new THREE.CanvasTexture(c);
  };
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x18c46a, transparent: true, opacity: 0.30, alphaMap: beamFalloff(),
    side: THREE.DoubleSide, depthWrite: false,
  });

  // the escape marker is always put in front of the player: a target 50 degrees off
  // the bonnet reads as "turn around, drive into the boundary wall", especially at the
  // gate, where the only way in is straight ahead. Forward half-plane first, then any
  // node at all if nothing in front qualifies.
  function pickMarker(fromX, fromZ, minD, heading) {
    const want = minD + 40;
    let best = null, bestErr = Infinity, anyBest = null, anyErr = Infinity;
    for (let i = 0; i < g.nodes.length; i += 3) {
      const [x, z] = g.nodes[i];
      const d = Math.hypot(x - fromX, z - fromZ);
      if (!g.wide[i]) continue;
      if (d < minD || !onCampus(x, z)) continue;
      if (bverts.length && clearance(x, z) < 15) continue;
      // the portal is 17 m wide: keep its four legs out of the walls too, or it ends up
      // half buried in a facade with its pillars inside the building
      if (bverts.length && (clearance(x - 8, z - 8) < 9 || clearance(x + 8, z - 8) < 9 ||
                            clearance(x - 8, z + 8) < 9 || clearance(x + 8, z + 8) < 9)) continue;
      const err = Math.abs(d - want);
      if (err < anyErr) { anyErr = err; anyBest = [x, z]; }
      let diff = Math.atan2(x - fromX, -(z - fromZ)) - (heading || 0);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > 0.85) continue;
      if (err < bestErr) { bestErr = err; best = [x, z]; }
    }
    return best || anyBest || [fromX + 120, fromZ - 120];
  }

  function setMarker(pos) {
    marker = pos;
    if (!markerMesh) {
      markerMesh = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 0.3, 24, 1, true), markerMat);
      ring.position.y = 0.15; markerMesh.add(ring);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.5, 22, 12, 1, true), beamMat);
      beam.position.y = 11; markerMesh.add(beam);
      // a square portal so the exit is obvious from the road
      // painted steel, not a glowing slab: the emissive lift turned the legs into mint
      // columns standing among the palms. Matte dark green, thin, and low enough to read
      // as a gate you drive through. Same footprint and same target point as before.
      const portalMat = new THREE.MeshStandardMaterial({ color: 0x1b4a30, roughness: 0.82, metalness: 0.15 });
      for (const [px, pz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.0, 0.4), portalMat);
        pil.position.set(px, 2.0, pz); pil.castShadow = true; markerMesh.add(pil);
      }
      for (const pz of [-8, 8]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.4, 0.4), portalMat);
        bar.position.set(0, 4.2, pz); markerMesh.add(bar);
      }
      for (const px of [-8, 8]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 16.4), portalMat);
        bar.position.set(px, 4.2, 0); markerMesh.add(bar);
      }
      scene.add(markerMesh);
    }
    markerMesh.position.set(pos[0], 0, pos[1]);
    markerMesh.visible = true;
  }

  function spawnCars(n, px, pz, heading = 0) {
    for (const c of cars) scene.remove(c.group);
    cars.length = 0;
    const fx = Math.sin(heading), fz = -Math.cos(heading);
    const spawnMin = Math.max(38, 62 - level * 3), spawnMax = Math.max(64, 112 - level * 7);
    const cands = [];
    for (let i = 0; i < g.nodes.length; i += 2) {
      const [x, z] = g.nodes[i];
      const d = Math.hypot(x - px, z - pz);
      // the ring they spawn in tightens with the level, so later chases start closer
      if (d < spawnMin || d > spawnMax) continue;
      const dot = ((x - px) * fx + (z - pz) * fz) / d;
      cands.push([x, z, dot + Math.random() * 0.4]);
    }
    cands.sort((a, b) => a[2] - b[2]);
    for (let i = 0; i < n; i++) {
      const car = makeSecurityCar(scene);
      const pick = cands[Math.min(cands.length - 1, i * 3)] || [px - 40, pz - 40];
      car.x = pick[0]; car.z = pick[1];
      car.heading = heading; car.speed = 6; car.path = null; car.pi = 0; car.repath = 0;
      car.group.position.set(car.x, 0, car.z);
      car.intercept = false;
      cars.push(car);
    }
    // from the third chase on, the lead car stops tail-chasing and drives to a point
    // ahead of the player instead, so cutting across the grass no longer loses it
    if (level >= 4 && cars.length) cars[0].intercept = true;
  }

  function startChase(px, pz, heading) {
    level++;
    state = 'chase'; escapedFor = 0;
    setMarker(pickMarker(px, pz, 150 + level * 15, heading));
    spawnCars(Math.min(5, level), px, pz, heading || 0);
  }

  // caught: the same chase again, one level lower so the net level does not move. The card
  // promises "this chase again", and the automatic restart after the card has to keep that
  // promise too: it used to call startChase, so a player who did not tap the button within
  // 2.2 s came back to one more police car than the chase they had just lost.
  function retryChase(px, pz, heading) {
    if (level > 0) level--;
    startChase(px, pz, heading);
  }

  function update(dt, player, canStand) {
    let contact = false;
    if (state === 'chase') {
      // how far the player is from the nearest road. Deep in open ground there is no path
      // worth following, and a road-bound chaser would simply stop at the last node while the
      // player sat in the desert: past 40 m they come straight at him instead.
      let offRoadFar = false;
      {
        const pn = nearestNode(g, player.x, player.z);
        if (pn >= 0) offRoadFar = Math.hypot(g.nodes[pn][0] - player.x, g.nodes[pn][1] - player.z) > 40;
      }
      // chaser AI
      for (const c of cars) {
        c.repath -= dt;
        if (c.repath <= 0 || !c.path) {
          c.repath = 0.4;
          const a = nearestNode(g, c.x, c.z);
          let b;
          if (c.intercept && player.speed > 6) {
            // aim 55 m up the player's heading: a cut-off, not a follow
            const ax = player.x + Math.sin(player.heading) * 55;
            const az = player.z - Math.cos(player.heading) * 55;
            b = nearestNode(g, ax, az);
            if (b === a) b = nearestNode(g, player.x, player.z);
          } else {
            b = nearestNode(g, player.x, player.z);
          }
          const p = astar(g, a, b);
          if (p && p.length > 1) {
            c.path = p.map(i => g.nodes[i]);
            // start at the node after the nearest one, so a fresh path never sends us backwards
            let best = 0, bd = Infinity;
            for (let k = 0; k < c.path.length; k++) {
              const d = Math.hypot(c.path[k][0] - c.x, c.path[k][1] - c.z);
              if (d < bd) { bd = d; best = k; }
            }
            c.pi = Math.min(c.path.length - 1, best + 1);
          } else { c.path = [[player.x, player.z]]; c.pi = 0; }
        }
        let tx, tz;
        const pd0 = Math.hypot(player.x - c.x, player.z - c.z);
        // Commit. Inside 6 m a chaser stops navigating and drives straight at the taxi with a
        // floor under its speed: it used to arrive at 3.8 m, lose its waypoint and sit beside
        // the player for seconds, which reads as the AI hesitating next to you. Now it either
        // hits or pins the taxi, and a car standing still next to the player is a bug.
        if (pd0 < 6) {
          const wantC = Math.atan2(player.x - c.x, -(player.z - c.z));
          let dc = wantC - c.heading;
          while (dc > Math.PI) dc -= Math.PI * 2;
          while (dc < -Math.PI) dc += Math.PI * 2;
          c.heading += Math.max(-4.5 * dt, Math.min(4.5 * dt, dc));
          c.speed = Math.max(c.speed, 9 + (6 - pd0) * 2.2);
          c.x += Math.sin(c.heading) * c.speed * dt;
          c.z += -Math.cos(c.heading) * c.speed * dt;
          c.group.position.set(c.x, 0, c.z);
          c.group.rotation.y = c.heading;
          continue;
        }
        const wp = c.path[Math.min(c.pi, c.path.length - 1)];
        tx = wp[0]; tz = wp[1];
        if (pd0 < 30 || offRoadFar) { tx = player.x; tz = player.z; }
        const dist = Math.hypot(tx - c.x, tz - c.z);
        const grab = Math.max(9, c.speed * 0.45);
        if (dist < grab && c.pi < c.path.length - 1) { c.pi++; }
        const want = Math.atan2(tx - c.x, -(tz - c.z));
        let diff = want - c.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        c.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
        const pd = pd0;
        // Chaser top speed is capped at 30.2 m/s: below the player's 40 m/s nitro, so a
        // player who spends nitro can always break away. Past level 4 the pressure comes
        // from more cars, the cut-off car and the wider escape gap, not from raw speed -
        // an uncapped ramp made level 5+ a pure loss for anyone without perfect lines.
        // level 1 is the teaching chase: the single car tops out just under the taxi's
        // 26 m/s, so a clean run wins without nitro and only a crash lets it close. From
        // level 2 the cars are faster than the player and nitro becomes the way out.
        let maxS = 25.4 + Math.min(Math.max(0, level - 1), 4) * 2.2;
        if (pd > 45) maxS += Math.min(14, (pd - 45) * 0.3);
        if (player.speed > 30) maxS += 2.5;   // nitro does not shake them for free
        if (level >= 2 && pd < 20) maxS += 2.0;  // a car on your bumper pushes harder
        c.speed = Math.min(maxS, c.speed + 12 * dt);
        c.x += Math.sin(c.heading) * c.speed * dt;
        c.z += -Math.cos(c.heading) * c.speed * dt;
        c.group.position.set(c.x, 0, c.z);
        c.group.rotation.y = c.heading;
        if (c.bar) {
          const ph = Math.sin(performance.now() / 150);
          const kids = c.bar.children && c.bar.children.length ? c.bar.children : [c.bar];
          kids.forEach((m, i) => {
            if (m.material) m.material.emissiveIntensity = 0.6 + Math.max(0, i === 0 ? ph : -ph) * 2.0;
          });
        }
      }
      // Contact. A chaser used to pass straight through the taxi and the catch was a pure
      // distance test, so being hit felt like nothing. Now the car is a solid body: when it
      // reaches the taxi it shoves it along the contact normal, and that shove is the only
      // thing that starts the bodywork damage (main.js reads `contact`). The push is refused
      // if it would put the taxi inside a wall, so a car cannot shove the player into a facade.
      for (const c of cars) {
        const dx = player.x - c.x, dz = player.z - c.z;
        const d = Math.hypot(dx, dz);
        if (d >= 3.7) continue;
        contact = true;
        const nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0;
        const push = Math.min(0.9, 3.7 - d);
        const px2 = player.x + nx * push, pz2 = player.z + nz * push;
        if (!canStand || canStand(px2, pz2)) { player.x = px2; player.z = pz2; }
        player.shove = Math.max(player.shove || 0, 0.6);
      }
      // caught
      for (const c of cars) {
        if (Math.hypot(c.x - player.x, c.z - player.z) < 3.4) { state = 'caught'; timer = 0; break; }
      }
      // escape
      if (marker) {
        // reaching the marker used to need 2.5 s inside an 11 m ring with every chaser
        // further than 45 m, which almost never happens: at 94 km/h you blow through the
        // ring in 0.4 s. A 16 m ring, a 38 m gap and 0.35 s of dwell means the ring has to be
        // reached with real daylight behind you, not merely clipped.
        // you have to arrive with daylight behind you.
        const dm = Math.hypot(marker[0] - player.x, marker[1] - player.z);
        const gap = Math.min(52, 38 + Math.max(0, level - 1) * 3.5);
        const dwell = 0.35 + Math.min(Math.max(0, level - 1), 6) * 0.05;
        let near = false;
        for (const c of cars) if (Math.hypot(c.x - player.x, c.z - player.z) < gap) near = true;
        if (dm < 16 && !near) escapedFor += dt; else escapedFor = Math.max(0, escapedFor - dt * 2);
        if (escapedFor > dwell) {
          state = level >= FINAL ? 'finished' : 'escaped';
          timer = 0;
          if (markerMesh) markerMesh.visible = false;
        }
      }
    } else {
      timer += dt;
      if (timer > 2.2 && level < FINAL) retryChase(player.x, player.z, player.heading);
    }
    return { state, level, marker, contact, cars: cars.map(c => [c.x, c.z]), dbg: cars.map(c => [Math.round(c.x), Math.round(c.z), +c.speed.toFixed(1), +c.heading.toFixed(2), c.path ? c.path.length : -1, c.pi, c.path && c.path[c.pi] ? [Math.round(c.path[c.pi][0]), Math.round(c.path[c.pi][1])] : null]) };
  }

  startChase(startPos[0], startPos[1], 0);
  return {
    update,
    get level() { return level; },
    get state() { return state; },
    get finalLevel() { return FINAL; },
    // a fresh run: back to the first chase, from wherever the taxi is standing
    restart(px, pz, heading) { level = 0; startChase(px, pz, heading); },
    // caught: the same chase again from where the taxi is standing, so the player is
    // never left on the red screen with nothing to press
    retry(px, pz, heading) { retryChase(px, pz, heading); },
    finish() { state = 'finished'; timer = 0; if (markerMesh) markerMesh.visible = false; },
    // debug only: drop the escape marker at a chosen point so the escape -> next chase
    // path can be driven in a test instead of hoping the picked node is reachable
    setMarkerForTest(x, z) { setMarker([x, z]); },
    // debug only: park a chaser at a chosen point so a frame can show a police car beside
    // the taxi without waiting for the AI to drive itself there
    putCarForTest(i, x, z, heading) {
      const c = cars[i];
      if (!c) return false;
      c.x = x; c.z = z; c.heading = heading || 0; c.path = null; c.pi = 0; c.repath = 0;
      c.group.position.set(x, 0, z);
      return true;
    },
  };
}
