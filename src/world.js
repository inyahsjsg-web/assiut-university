import * as THREE from 'three';
import { getAsset, palmTemplate } from './assets.js';
import { buildParkedRow } from './parked.js';
import { mergeGeoms } from './facade.js';
import { makeBlobs } from './shadowblob.js';

// deterministic scatter: the same palms and trees on every load, so a frame from one build
// can be compared honestly against a frame from another
let seedState = 0x9e3779b9;
const rnd = () => { seedState = (seedState * 1664525 + 1013904223) >>> 0; return seedState / 4294967296; };
// ?flat=1 renders the pre-Dec-23 look (no plaster map, no baked palm shading, no per-instance
// tint, plain asphalt), which is what makes a before/after pair honest
const flatLook = typeof location !== 'undefined' && location.search.includes('flat');

class Acc {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.idx = []; this.col = []; }
  _add(p, n, uv, c) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(uv[0], uv[1]);
    const col = c || [1, 1, 1];
    this.col.push(col[0], col[1], col[2]);
  }
  quad(a, b, c, d, n, uvs, col) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) { const t = b; b = d; d = t; const u = uvs[1]; uvs[1] = uvs[3]; uvs[3] = u; }
    const base = this.pos.length / 3;
    this._add(a, n, uvs[0], col); this._add(b, n, uvs[1], col); this._add(c, n, uvs[2], col); this._add(d, n, uvs[3], col);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  tri(a, b, c, n, uvs, col) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0) { const t = b; b = c; c = t; const u = uvs[1]; uvs[1] = uvs[2]; uvs[2] = u; }
    const base = this.pos.length / 3;
    this._add(a, n, uvs[0], col); this._add(b, n, uvs[1], col); this._add(c, n, uvs[2], col);
    this.idx.push(base, base + 1, base + 2);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
  get empty() { return this.pos.length === 0; }
}

// The road always wins. A city block whose OSM outline crosses a road used to be drawn
// straight over it: south of the university hospital one block covers 50 m of the service
// road, and the chase camera could not be placed on that road at all. Every block is now
// cut back to the road edge on the side its own centre sits on, before it is drawn and
// before its collision shape is registered.
function clipHalfPlane(poly, nx, nz, lim) {
  const out = [];
  const d = (p) => nx * p[0] + nz * p[1] - lim;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const dp = d(p), dq = d(q);
    if (dp >= 0) out.push(p);
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}
function clipRoads(poly, segs) {
  let p = poly;
  for (const s of segs) {
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (const q of p) {
      if (q[0] < minx) minx = q[0]; if (q[0] > maxx) maxx = q[0];
      if (q[1] < minz) minz = q[1]; if (q[1] > maxz) maxz = q[1];
    }
    if (s.bx1 < minx || s.bx0 > maxx || s.bz1 < minz || s.bz0 > maxz) continue;
    let lo = Infinity, hi = -Infinity, tmin = Infinity, tmax = -Infinity;
    for (const q of p) {
      const d = s.nx * q[0] + s.nz * q[1] - s.c;
      if (d < lo) lo = d; if (d > hi) hi = d;
      const t = (q[0] - s.ax) * s.ux + (q[1] - s.az) * s.uz;
      if (t < tmin) tmin = t; if (t > tmax) tmax = t;
    }
    if (lo >= s.hw || hi <= -s.hw) continue;
    if (tmax < -s.hw || tmin > s.len + s.hw) continue;
    let cx = 0, cz = 0;
    for (const q of p) { cx += q[0]; cz += q[1]; }
    cx /= p.length; cz /= p.length;
    const side = (s.nx * cx + s.nz * cz - s.c) >= 0 ? 1 : -1;
    const next = clipHalfPlane(p, s.nx * side, s.nz * side, s.c * side + s.hw);
    if (next.length >= 3) p = next;
  }
  return p;
}

function signedArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

function pointInPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi)) c = !c;
  }
  return c;
}

const TILE = { admin: { w: 42, h: 17 }, medicine: { w: 44, h: 17 }, cream: { w: 38, h: 20 }, balcony: { w: 30, h: 22 }, brick: { w: 24, h: 14 } };

function texFor(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('medicine') || n.includes('طب') || n.includes('dent') || n.includes('أسنان') || n.includes('اسنان')) return 'medicine';
  if (n.includes('law') || n.includes('commerce') || n.includes('حقوق') || n.includes('managerial')) return 'admin';
  if (n.includes('engineer') || n.includes('هندسة')) return 'balcony';
  if (n.includes('hospital') || n.includes('مستشف')) return 'brick';
  return null;
}

function polyMesh(poly, y, material) {
  const acc = new Acc();
  const contour = poly.map(p => new THREE.Vector2(p[0], p[1]));
  let tris = [];
  try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
  const minx = Math.min(...poly.map(p => p[0])), minz = Math.min(...poly.map(p => p[1]));
  for (const t of tris) {
    const a = poly[t[0]], b = poly[t[1]], c = poly[t[2]];
    acc.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [0, 1, 0],
      [[(a[0] - minx) / 8, (a[1] - minz) / 8], [(b[0] - minx) / 8, (b[1] - minz) / 8], [(c[0] - minx) / 8, (c[1] - minz) / 8]]);
  }
  const m = new THREE.Mesh(acc.geo(), material);
  m.receiveShadow = true;
  return m;
}

// sandstone, not cream: pale walls against a pale sky were what made the mid-ground read
// as one flat band. Every tone is darker and warmer, and the piers and glass come down with
// them so the contrast between wall and opening survives at distance.
const WALL_TONES = [[0.66, 0.58, 0.45], [0.60, 0.50, 0.38], [0.55, 0.42, 0.32], [0.68, 0.62, 0.52],
  [0.50, 0.46, 0.40], [0.55, 0.30, 0.24], [0.60, 0.44, 0.28], [0.48, 0.26, 0.21], [0.64, 0.55, 0.42]];
const PIER_TONES = [[0.72, 0.66, 0.55], [0.68, 0.61, 0.50], [0.76, 0.71, 0.60]];
const GLASS_TONES = [[0.20, 0.28, 0.35], [0.13, 0.17, 0.21], [0.26, 0.30, 0.25],
  [0.22, 0.21, 0.18], [0.30, 0.34, 0.38]];

const MODELLED = new Set(['كلية الهندسة', 'Faculty of Law and Commerce', 'كلية طب أسنان', 'Faculty of Medicine']);
// unnamed OSM blocks that also have a bespoke front now, matched by footprint centroid
const MODELLED_C = [[36.5, -286], [-85.3, -499], [-531, 59], [-679, 62], [-855, -23], [-280, 62], [-212, -405], [-890.6, -276.1], [-975.8, -282.5], [-1053.9, -52.6], [-1058.8, -122.8], [-600.4, -44.4], [-254.1, -240.2], [-291.0, -259.0], [-238.0, -296.0], [-1010.3, 12.3], [406.8, -146.7], [-227, -253], [43, -283], [-80, -496], [-988, -174], [-899, -166], [46, -182], [-1195, -253], [-934, -107], [-824, -202], [-537, 126], [-295, 0], [396, -142], [83, -36], [-493, -463], [-648, -175], [-434, -170], [-632, -115], [-452, -228], [93, -370], [-590, 139], [-766, -30], [179, -353],
  // 18 Dec: the remaining clean rectangles, now built as banded blocks in main.js
  [-488.8, 110.5], [94.1, -492.9], [2.8, -388.1], [-949.0, -39.2], [-362.5, -495.4],
  [54.2, -381.7], [135.3, -482.2], [-998.1, -27.9], [-147.9, -406.8], [-437.0, -483.8],
  [-1039.9, -244.5], [-691.9, -418.1], [-272.3, -513.5],
  // 19 Dec: the near-rectangle blocks (OBB fill 0.93 and up)
  [-881.9, -205.9], [-99.3, -608.2], [-417.9, -524.2], [-1141.7, -75.5], [-774.5, -393.2],
  [-406.5, 101.1], [-238.1, -429.9], [-79.1, -441.4], [76.2, -585.0], [-69.9, -413.7],
  [41.6, -540.6], [13.3, -492.3], [-22.7, -449.4], [-315.3, -501.6],
  // 1 Jan: the outer shell of the Pharmacy complex. Its own comb footprint is modelled in
  // main.js, so the plain 73 x 38 m shell behind it was drawn on top of the new bars.
  [-808.7, -197.6]];
function isModelled(b) {
  if (MODELLED.has(b.n)) return true;
  const p = b.p;
  if (!p || p.length < 3) return false;
  let cx = 0, cz = 0;
  for (const q of p) { cx += q[0]; cz += q[1]; }
  cx /= p.length; cz /= p.length;
  for (const c of MODELLED_C) if (Math.hypot(cx - c[0], cz - c[1]) < 4) return true;
  return false;
}

export const AVENUE_X = -16;


// Palm shade used to be one solid silhouette: a crown of solid frond cards casts a blob,
// so the road got a black puddle instead of the broken light a palm actually throws.
// These are invisible casters - a horizontal card per palm whose alpha is a scatter of
// leaf clumps, so the shadow map gets holes in it while the camera sees nothing at all
// (colorWrite and depthWrite off, castShadow on).
let _dappleCoarse = null, _dappleFine = null;
function dappleMap(fine) {
  if (fine ? _dappleFine : _dappleCoarse) return fine ? _dappleFine : _dappleCoarse;
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
  // elongated clumps rather than round spots: a frond throws a long thin shadow, and
  // round dots read as polka dots on the asphalt
  // the fine map is for palms, whose crowns are smaller than a broadleaf's: more and
  // smaller clumps, so the shade under a palm is speckled light, not a few fat holes
  // the coarse map (broadleaf crowns on the road) used to be dense enough that the blobs
  // merged into one continuous dirty sheet: 190 blobs of up to 35 px on a 256 square left
  // almost no lit asphalt between them. Fewer and smaller clumps give the road its light back.
  if (fine) {
    // palms: the crown shade has to read as one soft mass, not as rays. The old fine map
    // was 340 small elongated clumps, and a low sun stretches a horizontal card into a
    // long shadow, which turned those clumps into a black starfish on the asphalt. Draw a
    // dense irregular mass instead, fading at the rim, and punch a few soft holes in it
    // so the light still breaks through the way a palm crown lets it through.
    // lobed, not one blob: a crown throws its shade in clumps, and one smooth mass read
    // as an oil stain on the asphalt
    const mass = [];
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + Math.random() * 0.5;
      const r = s * (0.13 + Math.random() * 0.11);
      mass.push([s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r * 0.94,
        24 + Math.random() * 16, 17 + Math.random() * 12]);
    }
    mass.push([s / 2, s / 2, 34, 26]);
    for (const [x, y, rx, ry] of mass) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, 'rgba(255,255,255,0.92)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.78)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 120; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.pow(Math.random(), 0.55) * s * 0.40;
      const x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r * 0.94;
      const rx = 9 + Math.random() * 20, ry = 5 + Math.random() * 11;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    const ft = new THREE.CanvasTexture(c);
    ft.wrapS = ft.wrapT = THREE.RepeatWrapping;
    _dappleFine = ft;
    return ft;
  }
  const n = fine ? 340 : 115;
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s;
    const rx = fine ? 5 + Math.random() * 12 : 7 + Math.random() * 15;
    const ry = fine ? 2 + Math.random() * 4 : 2 + Math.random() * 5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.random() * Math.PI);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.scale(1, ry / rx);
    ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (fine) _dappleFine = t; else _dappleCoarse = t;
  return t;
}

// Leaf cards. The CC0 broadleaf is one coarse polyhedron with no texture at all, so from
// the driver's seat a tree is a big shiny faceted lump. Real foliage is alpha-cut cards:
// a dense cluster of small leaves drawn into a canvas, cut out with alphaTest, and laid
// over the crown volume at random angles. No specular at all (roughness 1, metalness 0):
// leaves are matte, and a highlight on a leaf card is what reads as plastic.
let _leafTex = null;
function leafClusterTex() {
  if (_leafTex) return _leafTex;
  const s = 256, c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 300; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.pow(Math.random(), 0.55) * s * 0.46;
    const x = s / 2 + Math.cos(a) * r;
    const y = s / 2 + Math.sin(a) * r * 0.92;
    const rx = 5 + Math.random() * 9, ry = 3 + Math.random() * 5;
    const t = 0.45 + Math.random() * 0.55;
    const base = 70 + t * 80;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.random() * Math.PI * 2);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(${Math.round(base * 0.58)},${Math.round(base)},${Math.round(base * 0.42)},1)`);
    g.addColorStop(0.72, `rgba(${Math.round(base * 0.44)},${Math.round(base * 0.80)},${Math.round(base * 0.32)},1)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _leafTex = t;
  return t;
}

// One palm leaflet: a long narrow blade with a cut-out edge, used on the fringe cards
// around each crown. Drawn into a canvas with alpha so alphaTest can cut it.
let _leafletTex = null;
function leafletTex() {
  if (_leafletTex) return _leafletTex;
  const w = 64, h = 256, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  // a stem down the middle and pinnae fanning off both sides, in two greens
  ctx.strokeStyle = 'rgba(58,92,42,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(w / 2, h - 4); ctx.lineTo(w / 2, 6); ctx.stroke();
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const y = h - 8 - t * (h - 24);
    const len = (w / 2 - 4) * (1 - Math.pow(t, 1.6) * 0.55);
    for (const sx of [-1, 1]) {
      const g = 78 + Math.round(t * 52);
      ctx.strokeStyle = `rgba(${Math.round(g * 0.62)},${g},${Math.round(g * 0.46)},0.92)`;
      ctx.lineWidth = 3.4 - t * 1.6;
      ctx.beginPath();
      ctx.moveTo(w / 2, y);
      ctx.quadraticCurveTo(w / 2 + sx * len * 0.6, y - 4, w / 2 + sx * len, y - 10 - t * 6);
      ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  _leafletTex = t;
  return t;
}

export function addDapple(scene, spots, fine) {
  if (!spots.length) return null;
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({
    color: 0xffffff, alphaMap: dappleMap(fine), alphaTest: 0.5,
    colorWrite: false, depthWrite: false, side: THREE.DoubleSide,
  });
  const im = new THREE.InstancedMesh(g, m, spots.length);
  im.castShadow = true; im.frustumCulled = false;
  const mm = new THREE.Matrix4();
  spots.forEach((p, i) => {
    mm.makeScale(p.r, 1, p.r);
    mm.setPosition(p.x, p.y, p.z);
    im.setMatrixAt(i, mm);
  });
  scene.add(im);
  // the palm mesh no longer casts at all, so the trunk would stop throwing its long thin
  // shadow too; a bare cylinder per palm puts that back without the solid crown blob
  const tg = new THREE.CylinderGeometry(0.22, 0.34, 1, 6);
  tg.translate(0, 0.5, 0);
  const tim = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), spots.length);
  tim.castShadow = true; tim.frustumCulled = false;
  const tm = new THREE.Matrix4();
  spots.forEach((p, i) => {
    tm.makeScale(1, (p.h || 8) * 0.92, 1);
    tm.setPosition(p.x, 0, p.z);
    tim.setMatrixAt(i, tm);
  });
  scene.add(tim);
  return im;
}

// The CC0 palm carries about nine big frond cards, so from any distance a crown reads as
// a green star rather than a crown. This pulls the frond part out of the merged palm
// geometry (everything above the trunk) so it can be drawn a second time per palm at a
// different rotation: twice the fronds, no second asset, one extra draw call.
function crownOnlyGeo(geo, yMin, rMin) {
  const pos = geo.attributes.position;
  if (!pos) return null;
  const idx = geo.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const keep = [];
  for (let t = 0; t < triCount; t++) {
    const a = idx ? idx.getX(t * 3) : t * 3;
    const b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    // height alone would also grab the top of the trunk and draw a second one rotated;
    // a frond is far out from the axis, so the radial test separates them cleanly
    if (cy > yMin && Math.hypot(cx, cz) > rMin) keep.push(a, b, c);
  }
  if (!keep.length) return null;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const src = geo.attributes[name];
    const item = src.itemSize;
    const arr = new Float32Array(keep.length * item);
    for (let i = 0; i < keep.length; i++) {
      for (let k = 0; k < item; k++) arr[i * item + k] = src.array[keep[i] * item + k];
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, item));
  }
  out.computeBoundingSphere();
  return out;
}

// A faculty name board is only worth having if the road can see it. Trees were scattered
// along both kerbs with no idea that a board stood behind them, so a row of broadleaves
// ended up between the service road and the Physical Education frontage and the building
// was invisible from the driver's seat. These are the clear windows in front of the boards
// built so far (plate position, plate normal, reach, half width): nothing is planted
// inside one. A new faculty adds its board here.
export const SIGHT_WINDOWS = [
  { name: 'science', x: -227.4, z: -421.7, nx: 0.9951, nz: 0.0990, len: 32, half: 14 },
  { name: 'agriculture', x: -480.4, z: -381.8, nx: 0.9988, nz: 0.0488, len: 32, half: 14 },
  { name: 'education', x: -157.2, z: -408.2, nx: 0.2705, nz: 0.9628, len: 32, half: 14 },
  { name: 'physical education', x: -715.9, z: -303.1, nx: 0.2131, nz: 0.9770, len: 36, half: 17 },
  { name: 'physical education corner board', x: -678.4, z: -311.2, nx: 0.0998, nz: 0.9950, len: 34, half: 19 },
  { name: 'pharmacy', x: -781.9, z: -207.0, nx: 0.9724, nz: -0.2330, len: 34, half: 17 },
  { name: 'fci', x: -646.1, z: -35.1, nx: -0.9660, nz: 0.2570, len: 40, half: 18 },
  { name: 'administration', x: -240, z: -302, nx: 0, nz: -1, len: 34, half: 18 },
  { name: 'hospital', x: -899, z: 9, nx: 0, nz: 1, len: 46, half: 18 },
];
export function inSightWindow(x, z) {
  for (const w of SIGHT_WINDOWS) {
    const dx = x - w.x, dz = z - w.z;
    const along = dx * w.nx + dz * w.nz;
    if (along < -2 || along > w.len) continue;
    const side = -dx * w.nz + dz * w.nx;
    if (Math.abs(side) < w.half) return true;
  }
  return false;
}

export function buildWorld(scene, data, TEX) {
  // the ground outside the campus is desert: dust, gravel and dry scrub patches,
  // so it reads as ground rather than a flat sheet
  const gGeo = new THREE.PlaneGeometry(4000, 4000, 96, 96);
  {
    const gp = gGeo.attributes.position;
    const gc = new Float32Array(gp.count * 3);
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), y = gp.getY(i);
      const n = Math.sin(x * 0.0037 + y * 0.0021) * 0.5 + Math.sin(x * 0.011 - y * 0.0083) * 0.3 +
        Math.sin(x * 0.043 + y * 0.037) * 0.2;
      const n2 = Math.sin(x * 0.0009 + 1.7) * Math.cos(y * 0.0008 - 0.4);
      const k = 1 + n * 0.16 + n2 * 0.09;
      gc[i * 3] = k * (1 + n * 0.05);
      gc[i * 3 + 1] = k * (1 + n * 0.015);
      gc[i * 3 + 2] = k * (1 - n * 0.06);
    }
    gGeo.setAttribute('color', new THREE.BufferAttribute(gc, 3));
  }
  const ground = new THREE.Mesh(
    gGeo,
    new THREE.MeshStandardMaterial({ map: TEX.ground, color: 0xc9b892, roughness: 1, vertexColors: true })
  );
  TEX.ground.repeat.set(150, 150);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // outside the wall the campus sits in the desert, and at ground level that used to be
  // one flat sand sheet: dry scrub, stones and a few low ridges give it scale
  {
    const inCampus = (x, z) => !!(data.campus && data.campus.length > 5 && pointInPoly(x, z, data.campus));
    const scrubSpots = [];
    let st = 0;
    while (scrubSpots.length < 900 && st < 14000) {
      st++;
      const a = Math.random() * Math.PI * 2;
      const r = 80 + Math.pow(Math.random(), 0.55) * 1250;
      const x = Math.cos(a) * r * 1.35 - 400, z = Math.sin(a) * r - 150;
      if (inCampus(x, z)) continue;
      scrubSpots.push([x, z]);
    }
    const scrubG = new THREE.IcosahedronGeometry(0.85, 0);
    scrubG.scale(1, 0.6, 1);
    const scrubM = new THREE.MeshStandardMaterial({ color: 0x6f6a3c, roughness: 1, flatShading: true });
    const scrub = new THREE.InstancedMesh(scrubG, scrubM, scrubSpots.length);
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    scrubSpots.forEach((sp, i) => {
      const k = 0.55 + Math.random() * 1.15;
      pv.set(sp[0], 0.1 + k * 0.22, sp[1]);
      sv.set(k * (0.8 + Math.random() * 0.7), k, k * (0.8 + Math.random() * 0.7));
      q4.setFromAxisAngle(up, Math.random() * 6.283);
      m4.compose(pv, q4, sv);
      scrub.setMatrixAt(i, m4);
    });
    scrub.receiveShadow = true;
    scene.add(scrub);

    const rockM = new THREE.MeshStandardMaterial({ color: 0x8a7a5f, roughness: 1, flatShading: true });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
      const r = 950 + Math.random() * 650;
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), rockM);
      rock.position.set(Math.cos(a) * r - 400, -16, Math.sin(a) * r - 150);
      rock.scale.set(120 + Math.random() * 150, 34 + Math.random() * 22, 85 + Math.random() * 120);
      rock.rotation.y = Math.random() * 6.283;
      scene.add(rock);
    }
  }

  // the city around the campus. Assiut is built up to the university wall on three sides,
  // and with nothing but sand out there the chase camera read the campus as standing in
  // open desert. Low plastered blocks in a ring just outside the boundary, one instanced
  // mesh with no shadows, hazed by the scene fog.
  if (data.campus && data.campus.length > 5) {
    const poly = data.campus;
    const distToPoly = (x, z) => {
      let best = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const ax = poly[j][0], az = poly[j][1], bx = poly[i][0], bz = poly[i][1];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz || 1;
        let t = ((x - ax) * dx + (z - az) * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + dx * t - x, pz = az + dz * t - z;
        const d = px * px + pz * pz;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    };
    const roadLines = [];
    for (const r of data.roads) {
      for (let i = 0; i < r.p.length - 1; i++) {
        roadLines.push([r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1], (r.w || 5) / 2 + 8]);
      }
    }
    const nearRoad = (x, z) => {
      for (const l of roadLines) {
        const dx = l[2] - l[0], dz = l[3] - l[1];
        const l2 = dx * dx + dz * dz || 1;
        let t = ((x - l[0]) * dx + (z - l[1]) * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = l[0] + dx * t - x, pz = l[1] + dz * t - z;
        if (px * px + pz * pz < l[4] * l[4]) return true;
      }
      return false;
    };
    let hx = 0, hz = 0;
    for (const q of poly) { hx += q[0]; hz += q[1]; }
    hx /= poly.length; hz /= poly.length;
    let seed = 24681357;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const spots = [];
    for (let i = 0; i < 30000 && spots.length < 1000; i++) {
      const a = rnd() * 6.283;
      const r = 40 + Math.pow(rnd(), 0.62) * 780;
      const x = hx + Math.cos(a) * r * 1.22, z = hz + Math.sin(a) * r * 0.92;
      // inside the campus the distance to the boundary can be large, which let a few
      // city blocks stand on the campus lawn; nothing may be built inside the wall
      if (pointInPoly(x, z, poly)) continue;
      const dp = distToPoly(x, z);
      if (dp < 24 || dp > 560) continue;
      if (nearRoad(x, z)) continue;
      // height grows with the distance from the wall: the blocks that stand right behind
      // it are the two- and three-storey shops and houses, and the taller blocks are the
      // ones far enough away that they only read as a skyline
      const k = Math.min(1, 0.30 + dp / 320);
      const h = (8 + rnd() * 17) * k;
      spots.push([x, z, rnd() * 6.283, h, 8 + rnd() * 13, 4.5 + rnd() * 12]);
    }
    if (spots.length) {
      const boxG = new THREE.BoxGeometry(1, 1, 1);
      const boxM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
      const city = new THREE.InstancedMesh(boxG, boxM, spots.length);
      const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), col = new THREE.Color();
      const e4 = new THREE.Euler();
      spots.forEach(([x, z, rot, h, w, d], i) => {
        e4.set(0, rot, 0); q4.setFromEuler(e4);
        m4.compose(new THREE.Vector3(x, h / 2, z), q4, new THREE.Vector3(w, h, d));
        city.setMatrixAt(i, m4);
        const t = (i * 7) % 8;
        col.setHex([0xd9cbaa, 0xcfbf9e, 0xc6b696, 0xbfb49b, 0xd2c6ae, 0xc0a894, 0xb9a48c, 0xcdbb9c][t]);
        city.setColorAt(i, col);
      });
      city.instanceMatrix.needsUpdate = true;
      scene.add(city);
    }
  }

  if (data.campus && data.campus.length > 5) {
    // the campus UVs are one unit per 8 m, so at repeat 1 the grass grain was stretched
    // over eight metres and the lawn read as flat colour; two repeats halves that
    if (TEX.grass) { TEX.grass.wrapS = TEX.grass.wrapT = THREE.RepeatWrapping; TEX.grass.repeat.set(2, 2); }
    const campusMat = new THREE.MeshStandardMaterial({ map: TEX.grass || null, color: 0xffffff, vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    const cm = polyMesh(data.campus, 0.12, campusMat);
    const g = cm.geometry;
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const base = new THREE.Color(0x6d8a48);
    for (let i = 0; i < pos.count; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      const n = Math.sin(cx * 0.031) * Math.cos(cz * 0.027) * 0.5 + Math.sin(cx * 0.11 + cz * 0.07) * 0.28;
      const k = 1 + n * 0.14;
      for (let j = 0; j < 3; j++) {
        col[(i + j) * 3] = base.r * k;
        col[(i + j) * 3 + 1] = base.g * (1 + n * 0.1);
        col[(i + j) * 3 + 2] = base.b * k;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // world-space UVs so the grass tiles every 11 m whatever the polygon triangulation
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / 15;
      uv[i * 2 + 1] = pos.getZ(i) / 15;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    scene.add(cm);
  }

  // boundary wall: plastered runs with piers and a coping, broken where a road
  // leaves the campus, so the campus reads as enclosed from inside and outside
  const wallSegs = [];
  {
    const acc = new Acc();
    const poly = data.campus;
    const rl = [];
    for (const r of data.roads) {
      for (let i = 0; i < r.p.length - 1; i++) {
        rl.push([r.p[i][0], r.p[i][1], r.p[i + 1][0], r.p[i + 1][1], (r.w || 5) / 2 + 1.6]);
      }
    }
    const nearRoad = (x, z) => {
      for (let i = 0; i < rl.length; i++) {
        const l = rl[i];
        const dx = l[2] - l[0], dz = l[3] - l[1];
        const l2 = dx * dx + dz * dz || 1;
        let t = ((x - l[0]) * dx + (z - l[1]) * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = l[0] + dx * t - x, pz = l[1] + dz * t - z;
        if (px * px + pz * pz < l[4] * l[4]) return true;
      }
      return false;
    };
    const H = 2.55, T = 0.55, CAP = 0.2;
    const seg = 5.0;
    let run = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const ex = b[0] - a[0], ez = b[1] - a[1];
      const L = Math.hypot(ex, ez);
      if (L < 0.4) continue;
      const ux = ex / L, uz = ez / L;
      const nx = -uz, nz = ux;
      const steps = Math.max(1, Math.round(L / seg));
      for (let k = 0; k < steps; k++) {
        const t0 = (k / steps) * L, t1 = ((k + 1) / steps) * L;
        const mx = a[0] + ux * (t0 + t1) / 2, mz = a[1] + uz * (t0 + t1) / 2;
        if (nearRoad(mx, mz)) { run = 0; continue; }
        const ax = a[0] + ux * t0, az = a[1] + uz * t0;
        const bx = a[0] + ux * t1, bz = a[1] + uz * t1;
        const tone = 0.86 + 0.1 * Math.sin(mx * 0.09 + mz * 0.13) + 0.05 * Math.sin(mx * 0.31);
        const col = [tone * 0.94, tone * 0.9, tone * 0.8];
        const h = H;
        // two faces and a coping band
        for (const sgn of [1, -1]) {
          const ox = nx * (T / 2) * sgn, oz = nz * (T / 2) * sgn;
          acc.quad([ax + ox, 0, az + oz], [bx + ox, 0, bz + oz], [bx + ox, h, bz + oz], [ax + ox, h, az + oz],
            [nx * sgn, 0, nz * sgn], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
        }
        acc.quad([ax - nx * (T / 2 + 0.07), h, az - nz * (T / 2 + 0.07)], [bx - nx * (T / 2 + 0.07), h, bz - nz * (T / 2 + 0.07)],
          [bx + nx * (T / 2 + 0.07), h, bz + nz * (T / 2 + 0.07)], [ax + nx * (T / 2 + 0.07), h, az + nz * (T / 2 + 0.07)],
          [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [col[0] * 1.06, col[1] * 1.06, col[2] * 1.06]);
        acc.quad([ax - nx * (T / 2 + 0.07), h + CAP, az - nz * (T / 2 + 0.07)], [bx - nx * (T / 2 + 0.07), h + CAP, bz - nz * (T / 2 + 0.07)],
          [bx + nx * (T / 2 + 0.07), h + CAP, bz + nz * (T / 2 + 0.07)], [ax + nx * (T / 2 + 0.07), h + CAP, az + nz * (T / 2 + 0.07)],
          [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col);
        wallSegs.push([ax, az, bx, bz, T / 2 + 0.5]);
        // piers every ~12 m
        run += t1 - t0;
        if (run >= 11.5) {
          run = 0;
          const px = mx, pz = mz, ph = h + 0.55, pw = 0.62;
          const c2 = [col[0] * 1.03, col[1] * 1.02, col[2] * 0.98];
          for (const [dx, dz, sx, sz] of [[0, 0, 1, 1]]) {
            const q0 = [px - ux * pw - nx * pw, pz - uz * pw - nz * pw];
            const q1 = [px + ux * pw - nx * pw, pz + uz * pw - nz * pw];
            const q2 = [px + ux * pw + nx * pw, pz + uz * pw + nz * pw];
            const q3 = [px - ux * pw + nx * pw, pz - uz * pw + nz * pw];
            const faces = [
              [q0, q1, [-nx, 0, -nz]], [q1, q2, [ux, 0, uz]], [q2, q3, [nx, 0, nz]], [q3, q0, [-ux, 0, -uz]],
            ];
            for (const [f0, f1, nn] of faces) {
              acc.quad([f0[0], 0, f0[1]], [f1[0], 0, f1[1]], [f1[0], ph, f1[1]], [f0[0], ph, f0[1]], nn,
                [[0, 0], [1, 0], [1, 1], [0, 1]], c2);
            }
            acc.quad([q0[0], ph, q0[1]], [q1[0], ph, q1[1]], [q2[0], ph, q2[1]], [q3[0], ph, q3[1]], [0, 1, 0],
              [[0, 0], [1, 0], [1, 1], [0, 1]], c2);
          }
          wallSegs.push([px - ux * pw, pz - uz * pw, px + ux * pw, pz + uz * pw, pw * 1.4]);
        }
      }
    }
    if (!acc.empty) {
      const wm = new THREE.Mesh(acc.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }));
      // the wall is a sheet, so the shadow map's depth for it matches its own surface and
      // it hatches itself with diagonal stripes wherever the sun is behind it. It still
      // casts; it just does not take shadows, which on a 2.5 m wall changes nothing.
      wm.castShadow = true; wm.receiveShadow = false;
      scene.add(wm);
    }
  }
  scene.userData.wallSegs = wallSegs;

  const roadAcc = new Acc();
  const dashXf = [];
  for (const r of data.roads) {
    const p = r.p, w = r.w;
    let dist = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [x1, z1] = p[i], [x2, z2] = p[i + 1];
      let dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      dx /= len; dz /= len;
      const nx = dz, nz = -dx;
      const a = [x1 + nx * w / 2, 0.16, z1 + nz * w / 2];
      const b = [x2 + nx * w / 2, 0.16, z2 + nz * w / 2];
      const c = [x2 - nx * w / 2, 0.16, z2 - nz * w / 2];
      const d = [x1 - nx * w / 2, 0.16, z1 - nz * w / 2];
      const v0 = dist / 7, v1 = (dist + len) / 7;
      roadAcc.quad(a, b, c, d, [0, 1, 0], [[v0, 0], [v1, 0], [v1, w / 7], [v0, w / 7]]);
      dist += len;
      if (w >= 9) {
        for (let s = 3; s < len - 3; s += 9) {
          const cx = x1 + dx * s, cz = z1 + dz * s;
          dashXf.push([cx, cz, Math.atan2(dx, dz)]);
        }
      }
    }
  }
  window.__dbg = { roadVerts: roadAcc.pos.length, roadCount: data.roads.length };
  if (!roadAcc.empty) {
    const m = new THREE.Mesh(roadAcc.geo(), new THREE.MeshStandardMaterial({ map: TEX.asphalt, roughness: 0.95 }));
    m.receiveShadow = true;
    scene.add(m);
  }
  if (dashXf.length) {
    const g = new THREE.PlaneGeometry(0.2, 2.8);
    // the centre line was unlit basic material, so it stayed at full brightness inside tree
    // shade and read as a strip of white tape laid on the road. Road paint is a lit surface:
    // it takes the same sun and shadow as the asphalt around it.
    const mat = new THREE.MeshStandardMaterial({ color: 0xd6d2c4, roughness: 0.85 });
    const inst = new THREE.InstancedMesh(g, mat, dashXf.length);
    inst.receiveShadow = true;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    dashXf.forEach(([x, z, rot], i) => {
      q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, -rot, 'XYZ'));
      m4.compose(new THREE.Vector3(x, 0.2, z), q, new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, m4);
    });
    scene.add(inst);
  }

  {
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(70, 55),
      new THREE.MeshStandardMaterial({ map: TEX.tile, color: 0xa9a49a, roughness: 0.95 }));
    TEX.tile.repeat.set(14, 11);
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(0, 0.05, -28);
    plaza.receiveShadow = true;
    scene.add(plaza);
  }

  const wallAcc = new Acc();
  const glassAcc = new Acc();
  const trimAcc = new Acc();
  const roofAcc = new Acc();
  const roofAcc2 = new Acc();
  const parapetAcc = new Acc();
  const plinthAcc = new Acc();
  const roadPts = [];
  for (const r of data.roads) for (const p of r.p) roadPts.push(p);
  const shapes = [];
  const variants = ['cream', 'admin', 'medicine', 'balcony', 'cream'];
  // every building of any size gets punched windows with reveals and sills; only the
  // smallest sheds keep the cheaper flat openings, where a reveal would never be seen
  const areas = data.buildings.map(b => Math.abs(signedArea(b.p)));
  // every block gets the same window treatment: the 140 m2 cut-off left the smallest
  // blocks with flat bay windows and no string course, which showed as soon as the chase
  // camera passed a service building next to a faculty
  const detailed = new Set(areas.map((a, i) => [a, i]).map(x => x[1]));
  // anything lining the avenue gets the same treatment, it is what the player sees most
  data.buildings.forEach((b, i) => {
    const cx = b.p.reduce((s2, q) => s2 + q[0], 0) / b.p.length;
    const cz = b.p.reduce((s2, q) => s2 + q[1], 0) / b.p.length;
    if (Math.abs(cx - AVENUE_X) < 85 && cz > -440 && cz < 60) detailed.add(i);
  });
  const roadSegs = [];
  for (const r of data.roads) {
    const hw = (r.w || 5) / 2 + 0.8;
    for (let i = 0; i < r.p.length - 1; i++) {
      const ax = r.p[i][0], az = r.p[i][1], bx = r.p[i + 1][0], bz = r.p[i + 1][1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.5) continue;
      const ux = (bx - ax) / len, uz = (bz - az) / len;
      const nx = uz, nz = -ux;
      roadSegs.push({ ax, az, ux, uz, nx, nz, c: nx * ax + nz * az, hw, len,
        bx0: Math.min(ax, bx) - hw, bx1: Math.max(ax, bx) + hw,
        bz0: Math.min(az, bz) - hw, bz1: Math.max(az, bz) + hw });
    }
  }
  let bi = 0;
  for (const b of data.buildings) {
    let poly = b.p.slice();
    if (signedArea(poly) < 0) poly.reverse();
    if (isModelled(b)) { shapes.push(poly); bi++; continue; }
    poly = clipRoads(poly, roadSegs);
    if (poly.length < 3 || Math.abs(signedArea(poly)) < 25) { bi++; continue; }
    shapes.push(poly);
    const h = b.h;
    const seed = (bi * 7 + Math.round(poly[0][0] * 3 + poly[0][1] * 5)) >>> 0;
    const pick = (arr) => arr[seed % arr.length];
    const wallTone = pick(WALL_TONES);
    const pierTone = pick(PIER_TONES);
    const glassTone = GLASS_TONES[(bi * 2 + (seed % 3)) % GLASS_TONES.length];
    // one glass tone per building left every window in every bay identical, which is the
    // thing that reads as a stamped grid along a 100 m block. Each opening now takes a
    // hashed tone: most close to the building's own, some darker (blinds down), a few
    // brighter (catching the sky). Deterministic, so the frame stays comparable.
    const bayTone = (bq, f) => {
      const r = Math.abs(Math.sin(bi * 12.9898 + bq * 78.233 + f * 37.719) * 43758.5453) % 1;
      if (r < 0.17) return [glassTone[0] * 0.52, glassTone[1] * 0.54, glassTone[2] * 0.58];
      if (r > 0.88) return [Math.min(1, glassTone[0] * 1.45 + 0.10), Math.min(1, glassTone[1] * 1.45 + 0.10), Math.min(1, glassTone[2] * 1.45 + 0.08)];
      const k = 0.86 + r * 0.30;
      return [glassTone[0] * k, glassTone[1] * k, glassTone[2] * k];
    };
    bi++;
    let longestI = -1, longestLen = 0, shortestLen = 1e9;
    let entI = -1, entDist = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
      const l = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      if (l > 0.5 && l < shortestLen) shortestLen = l;
      if (l > longestLen) { longestLen = l; longestI = i; }
      if (l < 16) continue;
      const mx = (p1[0] + p2[0]) / 2, mz = (p1[1] + p2[1]) / 2;
      let dmin = Infinity;
      for (const q of roadPts) {
        const d = (q[0] - mx) * (q[0] - mx) + (q[1] - mz) * (q[1] - mz);
        if (d < dmin) dmin = d;
      }
      if (dmin < entDist) { entDist = dmin; entI = i; }
    }
    const wantEntrance = entI >= 0 && entDist < 45 * 45;
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i], p2 = poly[(i + 1) % poly.length];
      const dx = p2[0] - p1[0], dz = p2[1] - p1[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const ux = dx / len, uz = dz / len;
      const nx = uz, nz = -ux;
      const at = (t, off, y) => [p1[0] + ux * t + nx * off, y, p1[1] + uz * t + nz * off];
      const up = [nx, 0, nz];
      const uvq = [[0, 0], [1, 0], [1, 1], [0, 1]];
      // walls sample their texture in metres, not once per quad: a 60 m face with a
      // single 0-1 tile was one stretched smear, which is why the plaster never read
      const wuv = (t0, t1, y0, y1) => [[t0 / 4.4, y0 / 4.4], [t1 / 4.4, y0 / 4.4], [t1 / 4.4, y1 / 4.4], [t0 / 4.4, y1 / 4.4]];

      const floors = Math.max(2, Math.round(h / 3.5));
      const fh = h / floors;
      const winH = Math.max(1.1, fh - 1.9);
      const bays = Math.max(2, Math.round(len / 7));
      const step = len / bays;
      const isDet = detailed.has(bi - 1);
      // baked contact shading: half the avenue faces sit in their own shade, where the
      // sun puts no cornice shadow at all, so the depth has to be in the colour as well
      const aoTone = [wallTone[0] * 0.58, wallTone[1] * 0.56, wallTone[2] * 0.55];
      const winTone = [wallTone[0] * 0.74, wallTone[1] * 0.72, wallTone[2] * 0.71];
      if (!isDet) {
        wallAcc.quad(at(0, 0, 0), at(len, 0, 0), at(len, 0, h), at(0, 0, h), up, wuv(0, len, 0, h), wallTone);
        // per-bay windows between the piers, so no building reads as a glass ribbon
        const winW2 = Math.max(0.9, step - 2.0);
        for (let f = 0; f < floors; f++) {
          const y0 = f * fh;
          const wy0 = y0 + (f === 0 ? 1.5 : 0.85);
          const wy1 = Math.min(h - 0.5, wy0 + winH);
          if (wy1 - wy0 < 0.8) continue;
          for (let bq = 0; bq < bays; bq++) {
            const cx2 = (bq + 0.5) * step;
            const a0 = cx2 - winW2 / 2, a1 = cx2 + winW2 / 2;
            glassAcc.quad(at(a0, 0.03, wy0), at(a1, 0.03, wy0), at(a1, 0.03, wy1), at(a0, 0.03, wy1), up, uvq, bayTone(bq, f));
            // a projecting sill under each opening
            trimAcc.quad(at(a0 - 0.14, 0.16, wy0 - 0.14), at(a1 + 0.14, 0.16, wy0 - 0.14),
              at(a1 + 0.14, 0.16, wy0), at(a0 - 0.14, 0.16, wy0), up, uvq, pierTone);
            trimAcc.quad(at(a0 - 0.14, 0.03, wy0 - 0.14), at(a1 + 0.14, 0.03, wy0 - 0.14),
              at(a1 + 0.14, 0.16, wy0 - 0.14), at(a0 - 0.14, 0.16, wy0 - 0.14), [0, -1, 0], uvq, pierTone);
          }
        }
      } else {
        // the openings are cut out of the wall and the glass sits 0.34 m inside, so the
        // reveals are real geometry that shades itself instead of a painted frame
        const deep = 0.34;
        const winW = Math.max(1.0, Math.min(step - 1.6, 2.7));
        for (let f = 0; f < floors; f++) {
          const y0 = f * fh, yTop = Math.min(h, y0 + fh);
          const wy0 = y0 + (f === 0 ? 1.7 : 1.0);
          const wy1 = Math.min(h - 0.8, wy0 + winH);
          if (wy1 - wy0 < 0.9) {
            wallAcc.quad(at(0, 0, y0), at(len, 0, y0), at(len, 0, yTop), at(0, 0, yTop), up, wuv(0, len, y0, yTop), wallTone);
            continue;
          }
          const spans = [];
          for (let bq = 0; bq < bays; bq++) {
            const cx = (bq + 0.5) * step;
            spans.push([cx - winW / 2, cx + winW / 2, cx, bq]);
          }
          // wall below the window row, above it, and the piers left between the openings
          wallAcc.quad(at(0, 0, y0), at(len, 0, y0), at(len, 0, wy0), at(0, 0, wy0), up, wuv(0, len, y0, wy0), wallTone);
          wallAcc.quad(at(0, 0, wy1), at(len, 0, wy1), at(len, 0, yTop), at(0, 0, yTop), up, wuv(0, len, wy1, yTop), wallTone);
          let cur = 0;
          for (const sp of spans) {
            if (sp[0] > cur + 0.02) wallAcc.quad(at(cur, 0, wy0), at(sp[0], 0, wy0), at(sp[0], 0, wy1), at(cur, 0, wy1), up, wuv(cur, sp[0], wy0, wy1), wallTone);
            cur = sp[1];
          }
          if (cur < len - 0.02) wallAcc.quad(at(cur, 0, wy0), at(len, 0, wy0), at(len, 0, wy1), at(cur, 0, wy1), up, wuv(cur, len, wy0, wy1), wallTone);
          for (const sp of spans) {
            const a0 = sp[0], a1 = sp[1], cx = sp[2];
            glassAcc.quad(at(a0, -deep, wy0), at(a1, -deep, wy0), at(a1, -deep, wy1), at(a0, -deep, wy1), up, uvq, bayTone(sp[3], f));
            // reveals: two returns facing into the opening, and a head soffit facing down
            trimAcc.quad(at(a0, -deep, wy0), at(a0, 0, wy0), at(a0, 0, wy1), at(a0, -deep, wy1), [ux, 0, uz], uvq, winTone);
            trimAcc.quad(at(a1, -deep, wy0), at(a1, 0, wy0), at(a1, 0, wy1), at(a1, -deep, wy1), [-ux, 0, -uz], uvq, winTone);
            trimAcc.quad(at(a0, -deep, wy1), at(a1, -deep, wy1), at(a1, 0, wy1), at(a0, 0, wy1), [0, -1, 0], uvq, aoTone);
            // sill: the lower reveal, then the projecting ledge with its underside
            trimAcc.quad(at(a0, -deep, wy0), at(a1, -deep, wy0), at(a1, 0, wy0), at(a0, 0, wy0), [0, 1, 0], uvq, pierTone);
            trimAcc.quad(at(a0 - 0.16, 0.22, wy0 - 0.16), at(a1 + 0.16, 0.22, wy0 - 0.16),
              at(a1 + 0.16, 0.22, wy0), at(a0 - 0.16, 0.22, wy0), up, uvq, pierTone);
            trimAcc.quad(at(a0 - 0.16, 0, wy0 - 0.16), at(a1 + 0.16, 0, wy0 - 0.16),
              at(a1 + 0.16, 0.22, wy0 - 0.16), at(a0 - 0.16, 0.22, wy0 - 0.16), [0, -1, 0], uvq, pierTone);
            // baked shade under the sill: at phone distance this is what reads, not the geometry
            wallAcc.quad(at(a0 - 0.2, 0.015, wy0 - 0.52), at(a1 + 0.2, 0.015, wy0 - 0.52),
              at(a1 + 0.2, 0.015, wy0 - 0.16), at(a0 - 0.2, 0.015, wy0 - 0.16), up, uvq, aoTone);
            // mullion splitting the opening
            trimAcc.quad(at(cx - 0.06, -deep + 0.02, wy0), at(cx + 0.06, -deep + 0.02, wy0),
              at(cx + 0.06, -deep + 0.02, wy1), at(cx - 0.06, -deep + 0.02, wy1), up, uvq, pierTone);
          }
        }
      }
      // floor bands: a projecting string course at every floor line. The piers were
      // already there, but without the horizontal line the wall read as a flat sheet and
      // the blocks left on the generic treatment looked cheaper than the bespoke fronts
      if (detailed.has(bi - 1)) {
        for (let f = 1; f < floors; f++) {
          const y = f * fh;
          trimAcc.quad(at(0, 0.20, y - 0.16), at(len, 0.20, y - 0.16),
            at(len, 0.20, y + 0.18), at(0, 0.20, y + 0.18), up, uvq, pierTone);
          trimAcc.quad(at(0, 0, y - 0.16), at(len, 0, y - 0.16),
            at(len, 0.20, y - 0.16), at(0, 0.20, y - 0.16), [0, -1, 0], uvq, pierTone);
        }
      }
      const pw = 0.55, pd = 0.3;
      for (let bq = 0; bq <= bays; bq++) {
        const t = Math.min(len - pw / 2, Math.max(pw / 2, bq * step));
        trimAcc.quad(at(t - pw / 2, pd, 0), at(t + pw / 2, pd, 0), at(t + pw / 2, pd, h), at(t - pw / 2, pd, h), up, uvq, pierTone);
        trimAcc.quad(at(t - pw / 2, 0, 0), at(t - pw / 2, pd, 0), at(t - pw / 2, pd, h), at(t - pw / 2, 0, h), [-ux, 0, -uz], uvq, pierTone);
        trimAcc.quad(at(t + pw / 2, pd, 0), at(t + pw / 2, 0, 0), at(t + pw / 2, 0, h), at(t + pw / 2, pd, h), [ux, 0, uz], uvq, pierTone);
      }

      // cornice: a real overhang, so it has a soffit that shades itself, plus a baked
      // shade band below it for the faces the sun never reaches
      const corn = 0.85;
      trimAcc.quad(at(0, 0, h), at(len, 0, h), at(len, corn, h), at(0, corn, h), [0, -1, 0], uvq, aoTone);
      trimAcc.quad(at(0, corn, h), at(len, corn, h), at(len, corn, h + 0.55), at(0, corn, h + 0.55), up, uvq, pierTone);
      trimAcc.quad(at(0, 0, h + 0.55), at(len, 0, h + 0.55), at(len, corn, h + 0.55), at(0, corn, h + 0.55), [0, 1, 0], uvq, pierTone);
      wallAcc.quad(at(0, 0.015, h - 0.9), at(len, 0.015, h - 0.9), at(len, 0.015, h), at(0, 0.015, h), up, uvq, aoTone);

      // entrance on the longest face: steps, doors, two columns and a canopy slab
      if (wantEntrance && i === entI) {
        const c = len / 2;
        const dw = Math.min(6.0, len * 0.2, shortestLen * 0.45);
        const ch = 4.3, co = Math.min(2.7, len * 0.1 + 1.2);
        // door bay: dark glass with a head band
        glassAcc.quad(at(c - dw / 2, 0.16, 0.35), at(c + dw / 2, 0.16, 0.35),
          at(c + dw / 2, 0.16, ch - 0.6), at(c - dw / 2, 0.16, ch - 0.6), up, uvq, glassTone);
        trimAcc.quad(at(c - dw / 2 - 0.35, 0.2, ch - 0.55), at(c + dw / 2 + 0.35, 0.2, ch - 0.55),
          at(c + dw / 2 + 0.35, 0.2, ch), at(c - dw / 2 - 0.35, 0.2, ch), up, uvq, pierTone);
        // two columns out at the canopy edge
        for (const sx of [-1, 1]) {
          const px = c + sx * (dw / 2 + 0.85);
          trimAcc.quad(at(px - 0.26, co - 0.3, 0.16), at(px + 0.26, co - 0.3, 0.16),
            at(px + 0.26, co - 0.3, ch - 0.25), at(px - 0.26, co - 0.3, ch - 0.25), up, uvq, pierTone);
          trimAcc.quad(at(px - 0.26, 0.16, 0.16), at(px - 0.26, co - 0.3, 0.16),
            at(px - 0.26, co - 0.3, ch - 0.25), at(px - 0.26, 0.16, ch - 0.25), [-ux, 0, -uz], uvq, pierTone);
        }
        // canopy slab: top, underside and front edge
        trimAcc.quad(at(c - dw / 2 - 1.6, 0, ch), at(c + dw / 2 + 1.6, 0, ch),
          at(c + dw / 2 + 1.6, co, ch), at(c - dw / 2 - 1.6, co, ch), [0, 1, 0], uvq, pierTone);
        trimAcc.quad(at(c - dw / 2 - 1.6, co, ch), at(c + dw / 2 + 1.6, co, ch),
          at(c + dw / 2 + 1.6, 0, ch), at(c - dw / 2 - 1.6, 0, ch), [0, -1, 0], uvq, pierTone);
        trimAcc.quad(at(c - dw / 2 - 1.6, co, ch), at(c + dw / 2 + 1.6, co, ch),
          at(c + dw / 2 + 1.6, co, ch - 0.45), at(c - dw / 2 - 1.6, co, ch - 0.45), up, uvq, pierTone);
        // plinth: one step up, with a riser so it does not read as paper on the grass
        trimAcc.quad(at(c - dw / 2 - 1.5, 0, 0.17), at(c + dw / 2 + 1.5, 0, 0.17),
          at(c + dw / 2 + 1.5, co - 0.2, 0.17), at(c - dw / 2 - 1.5, co - 0.2, 0.17), [0, 1, 0], uvq, pierTone);
        trimAcc.quad(at(c - dw / 2 - 1.5, co - 0.2, 0), at(c + dw / 2 + 1.5, co - 0.2, 0),
          at(c + dw / 2 + 1.5, co - 0.2, 0.17), at(c - dw / 2 - 1.5, co - 0.2, 0.17), up, uvq, pierTone);
        // paved apron in front of the doors
        const aw = dw / 2 + 3.2;
        trimAcc.quad(at(c - aw, 0, 0.17), at(c + aw, 0, 0.17),
          at(c + aw, 8.0, 0.17), at(c - aw, 8.0, 0.17), [0, 1, 0], uvq, [0.66, 0.65, 0.61]);
      }
    }
    const contour = poly.map(p => new THREE.Vector2(p[0], p[1]));
    let tris = [];
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { tris = []; }
    const roofTarget = (b.h * 7 + poly[0][0] | 0) % 10 < 4 ? roofAcc2 : roofAcc;
    for (const t of tris) {
      const a = poly[t[0]], bb = poly[t[1]], c = poly[t[2]];
      roofTarget.tri([a[0], h + 0.9, a[1]], [bb[0], h + 0.9, bb[1]], [c[0], h + 0.9, c[1]], [0, 1, 0],
        [[0, 0], [1, 0], [1, 1]]);
    }
  }
  // each pane is four vertices in the order bottom, bottom, top, top, so a vertical
  // gradient turns a flat rectangle into glass with sky in it
  for (let q = 0; !flatLook && q < glassAcc.col.length; q += 12) {
    for (const v of [6, 9]) {
      glassAcc.col[q + v] = Math.min(1, glassAcc.col[q + v] * 2.0);
      glassAcc.col[q + v + 1] = Math.min(1, glassAcc.col[q + v + 1] * 2.0);
      glassAcc.col[q + v + 2] = Math.min(1, glassAcc.col[q + v + 2] * 1.85);
    }
  }
  const addMerged = (acc, mat) => {
    if (acc.empty) return;
    const mesh = new THREE.Mesh(acc.geo(), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  };
  addMerged(wallAcc, new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.95, metalness: 0, map: flatLook ? null : (TEX.concrete || null) }));
  addMerged(glassAcc, new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.1, metalness: 0.55, emissive: 0x101820, emissiveIntensity: 0.35 }));
  addMerged(trimAcc, new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.92, metalness: 0 }));
  if (!roofAcc.empty) {
    const roof = new THREE.Mesh(roofAcc.geo(), new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 1 }));
    roof.receiveShadow = true; scene.add(roof);
  }
  if (!roofAcc2.empty) {
    const roof2 = new THREE.Mesh(roofAcc2.geo(), new THREE.MeshStandardMaterial({ color: 0x948d80, roughness: 1 }));
    roof2.receiveShadow = true; scene.add(roof2);
  }

  // rooftop plant: water tanks and lift rooms on the big blocks, so the skyline
  // reads as working buildings instead of cut planes
  {
    const tanks = [];
    for (const b of data.buildings) {
      if (!b.p || b.p.length < 3 || isModelled(b)) continue;
      const xs = b.p.map(q => q[0]), zs = b.p.map(q => q[1]);
      const minx = Math.min(...xs), maxx = Math.max(...xs);
      const minz = Math.min(...zs), maxz = Math.max(...zs);
      const w = maxx - minx, d = maxz - minz;
      if (w * d < 700) continue;
      const cx = (minx + maxx) / 2, cz = (minz + maxz) / 2;
      const n = 1 + ((Math.abs(Math.round(cx * 3 + cz * 7 + b.h * 11))) % 3);
      for (let i = 0; i < n; i++) {
        const fx = cx + (Math.random() - 0.5) * w * 0.55;
        const fz = cz + (Math.random() - 0.5) * d * 0.55;
        if (!pointInPoly(fx, fz, b.p)) continue;
        tanks.push([fx, b.h + 0.9, fz, 0.85 + Math.random() * 0.5]);
      }
    }
    if (tanks.length) {
      const tankG = new THREE.BoxGeometry(2.5, 1.8, 2.5);
      const tankM = new THREE.MeshStandardMaterial({ color: 0x9ba1a4, roughness: 0.92 });
      const tm = new THREE.InstancedMesh(tankG, tankM, tanks.length);
      tm.castShadow = true; tm.receiveShadow = true;
      tanks.forEach(([x, y, z, sc], i) => {
        const m = new THREE.Matrix4().makeTranslation(x, y + 0.9 * sc, z);
        m.scale(new THREE.Vector3(sc, sc, sc));
        tm.setMatrixAt(i, m);
      });
      scene.add(tm);
    }
  }
  if (!plinthAcc.empty) {
    const pl = new THREE.Mesh(plinthAcc.geo(), new THREE.MeshStandardMaterial({ color: 0xb9b0a2, roughness: 0.95 }));
    pl.receiveShadow = true; pl.castShadow = true; scene.add(pl);
  }
  if (!parapetAcc.empty) {
    const par = new THREE.Mesh(parapetAcc.geo(), new THREE.MeshStandardMaterial({ color: 0xc3b79e, roughness: 0.95 }));
    par.castShadow = true; scene.add(par);
  }

  const spots = [];
  for (const r of data.roads) {
    const p = r.p;
    let acc = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [x1, z1] = p[i], [x2, z2] = p[i + 1];
      const len = Math.hypot(x2 - x1, z2 - z1);
      acc += len;
      if (acc < 22) continue;
      acc = 0;
      const dx = (x2 - x1) / len, dz = (z2 - z1) / len, nx = dz, nz = -dx;
      for (const s of [1, -1]) {
        if (rnd() > 0.55) continue;
        const off = s * (r.w / 2 + 4 + rnd() * 5);
        const px = x1 + nx * off + (rnd() - .5) * 3, pz = z1 + nz * off + (rnd() - .5) * 3;
        if (Math.hypot(px, pz - 30) < 55) continue;
        if (Math.abs(px) < 26 && pz < 70 && pz > -120) continue;
        if (inSightWindow(px, pz)) continue;
        spots.push([px, pz]);
      }
    }
  }
  let tries = 0;
  // scatter over the whole campus polygon, not just the east half, so the far
  // faculties read as a planted campus instead of a lawn with a few trees
  while (spots.length < 340 && tries < 9000) {
    tries++;
    const x = -1340 + rnd() * 1800, z = -650 + rnd() * 920;
    if (Math.abs(x) < 26 && z < 70 && z > -120) continue;
    if (data.campus && data.campus.length > 5 && !pointInPoly(x, z, data.campus)) continue;
    if (inSightWindow(x, z)) continue;
    let bad = false;
    for (const poly of shapes) { if (pointInPoly(x, z, poly)) { bad = true; break; } }
    if (!bad) spots.push([x, z]);
  }
  const trunkG = new THREE.CylinderGeometry(0.18, 0.26, 3.2, 6);
  const leafG = new THREE.IcosahedronGeometry(1.95, 0);
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 1 });
  const leafM = new THREE.MeshStandardMaterial({ color: 0x4a7a34, roughness: 1, flatShading: true });

  // date palms: one trunk mesh and one crown mesh, both instanced
  const palmTrunkG = new THREE.CylinderGeometry(0.17, 0.30, 7.4, 7);
  palmTrunkG.translate(0, 3.7, 0);
  const frondParts = [];
  for (let k = 0; k < 13; k++) {
    const fg = new THREE.BoxGeometry(3.6, 0.06, 0.42);
    fg.translate(1.7, 0, 0);
    fg.rotateZ(-0.42 - (k % 4) * 0.19);
    fg.rotateY((k / 13) * Math.PI * 2 + 0.15);
    fg.translate(0, 7.4, 0);
    frondParts.push(fg);
  }
  for (let k = 0; k < 4; k++) {
    const fg = new THREE.BoxGeometry(1.6, 0.06, 0.36);
    fg.translate(0.8, 0, 0);
    fg.rotateZ(-0.05 - k * 0.1);
    fg.rotateY((k / 4) * Math.PI * 2);
    fg.translate(0, 7.5, 0);
    frondParts.push(fg);
  }
  const crownG = mergeGeoms(frondParts);
  const palmTrunkM = new THREE.MeshStandardMaterial({ color: 0x7a6444, roughness: 1 });
  const crownM = new THREE.MeshStandardMaterial({ color: 0x3f6b2c, roughness: 1, flatShading: true });

  // the avenue itself is lined with palms, like the real campus
  const avenue = [];
  for (let z = 44; z > -640; z -= 16) {
    for (const sx of [-1, 1]) {
      if (rnd() < 0.18) continue;
      avenue.push([AVENUE_X + sx * (12.8 + rnd() * 2.4), z + (rnd() - 0.5) * 3]);
    }
  }

  const round = [], palms = avenue.slice();
  const onAvenue = (x, z) => Math.abs(x - AVENUE_X) < 11.5 && z < 46 && z > -418;
  spots.forEach((sp, i) => {
    if (onAvenue(sp[0], sp[1])) return;
    (i % 3 === 1 ? palms : round).push(sp);
  });

  // broadleaf trees: the CC0 model (assets/tree.glb, CREDITS.md) instead of an
  // icosahedron on a stick, drawn as one InstancedMesh over the whole campus
  const treeTpl = getAsset('tree') ? palmTemplate(getAsset('tree')) : null;
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  if (treeTpl) {
    // the crown is a coarse polyhedron and read as one flat green lump; baking a mottled
    // vertex colour into it (same trick the palms use) breaks each facet into leaf clumps
    // without touching the silhouette or the draw count
    if (!flatLook && !treeTpl.geo.userData.leafy) {
      const pos = treeTpl.geo.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v), vy = pos.getY(v), vz = pos.getZ(v);
        const r = Math.hypot(vx, vz);
        const n = Math.sin(vx * 2.7 + vy * 1.9) * Math.sin(vz * 2.3 - vy * 1.3);
        // trunks (small radius, low) stay bark; crowns get the clumps
        const k = r < 0.35 ? 0.74 + 0.10 * n : 0.80 + 0.26 * (0.5 + 0.5 * n);
        cols[v * 3] = k * 0.92; cols[v * 3 + 1] = k; cols[v * 3 + 2] = k * 0.74;
      }
      treeTpl.geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      for (const m of (Array.isArray(treeTpl.mat) ? treeTpl.mat : [treeTpl.mat])) { m.vertexColors = true; m.needsUpdate = true; }
      treeTpl.geo.userData.leafy = true;
    }
    // the asset crown is a coarse polyhedron; with leaf cards over the same volume the
    // solid has to go or it swallows every card behind its facets
    {
      const slots = Array.isArray(treeTpl.mat) ? treeTpl.mat : [treeTpl.mat];
      for (const m of slots) {
        if (m && m.name === 'Green') {
          m.transparent = true; m.opacity = 0; m.depthWrite = false; m.needsUpdate = true;
        }
      }
    }
    const trees = new THREE.InstancedMesh(treeTpl.geo, treeTpl.mat, round.length);
    trees.frustumCulled = false;   // same origin-sphere culling trap as the clumps below
    trees.castShadow = true; trees.receiveShadow = true;
    const treeDapple = [], clumpSpots = [];
    // local seeded stream so adding clumps does not shift the rest of the campus scatter
    let cseed = 0x5f3a21;
    const crnd = () => ((cseed = (cseed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    round.forEach(([x, z], i) => {
      // 6.2-9.0 m to the top: the old 4.4-7.0 range put the crown at eye height, where it
      // read as a faceted lump floating over the lawn rather than a tree
      const h = 6.2 + rnd() * 2.8;
      const s = h / treeTpl.height;
      // crowns are not one shape: a wider or narrower spread on the same height stops the
      // row reading as the same tree stamped down the lawn
      const wide = 0.86 + rnd() * 0.32;
      m4.compose(new THREE.Vector3(x, 0, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2),
        new THREE.Vector3(s * wide, s * (0.94 + rnd() * 0.12), s * wide));
      trees.setMatrixAt(i, m4);
      treeDapple.push({ x, y: h * 0.72, z, r: h * 0.62 * wide, h });
      // the asset crown is one coarse polyhedron: a mottled vertex colour has almost no
      // vertices to work with, so it interpolates across whole facets and still reads as
      // a single dark lump. Break the silhouette itself with a ring of smaller leaf
      // clumps riding on the crown, all in one instanced mesh for the whole campus.
      const cy = h * 0.72, cr = h * 0.60 * wide;
      for (let k = 0; k < 11; k++) {
        const a = (k / 11) * Math.PI * 2 + crnd() * 0.7;
        // a clump just inside the crown surface is swallowed by whichever big facet
        // faces the camera, which is why the close tree still read as one lump head-on;
        // these sit on or outside the hull so the outline breaks from any angle
        const rad = cr * (0.88 + crnd() * 0.34);
        const cs = cr * (0.26 + crnd() * 0.16);
        clumpSpots.push({
          x: x + Math.cos(a) * rad, y: cy + (crnd() - 0.30) * cr * 0.72, z: z + Math.sin(a) * rad,
          s: cs, rot: crnd() * Math.PI * 2, t: 0.80 + crnd() * 0.34,
        });
      }
      const tt = 0.82 + rnd() * 0.26;   // drawn either way, so the scatter stays identical
      if (!flatLook) trees.setColorAt(i, col.setRGB(tt * 0.95, tt, tt * 0.86));
    });
    scene.add(trees);
    // a broadleaf crown is as solid a silhouette as a palm crown was; same fix, dappled
    // card for the crown and a bare trunk caster so the trunk shadow stays
    if (!flatLook) { trees.castShadow = false; addDapple(scene, treeDapple); }
    if (clumpSpots.length) {
      const clumpG = new THREE.PlaneGeometry(1, 1);
      const clumpM = new THREE.MeshStandardMaterial({
        map: leafClusterTex(), alphaTest: 0.42, side: THREE.DoubleSide,
        roughness: 1, metalness: 0, transparent: false,
      });
      const clumps = new THREE.InstancedMesh(clumpG, clumpM, clumpSpots.length * 2);
      // an InstancedMesh culls on its geometry's bounding sphere at the origin, not on
      // where the instances actually are, so the whole clump layer vanished as soon as
      // the camera looked away from world origin - which is why the close tree still
      // read as one lump head-on while the gate view showed clumps
      clumps.frustumCulled = false;
      clumps.castShadow = false; clumps.receiveShadow = true;
      const cc = new THREE.Color(), cq = new THREE.Quaternion();
      let ci = 0;
      clumpSpots.forEach((c) => {
        // two crossed cards per spot, each tilted a little, so a crown has leaves facing
        // the camera from any angle instead of one flat sheet edge-on
        for (let q = 0; q < 2; q++) {
          const sz = c.s * (2.0 + crnd() * 0.5);
          cq.setFromEuler(new THREE.Euler((crnd() - 0.5) * 0.5, c.rot + q * Math.PI / 2, (crnd() - 0.5) * 0.3, 'XYZ'));
          m4.compose(new THREE.Vector3(c.x, c.y, c.z), cq,
            new THREE.Vector3(sz, sz * (0.82 + crnd() * 0.3), 1));
          clumps.setMatrixAt(ci, m4);
          clumps.setColorAt(ci, cc.setRGB(c.t * 0.88, c.t, c.t * 0.66));
          ci++;
        }
      });
      scene.add(clumps);
    }
  } else {
    const trunks = new THREE.InstancedMesh(trunkG, trunkM, round.length);
    const leaves = new THREE.InstancedMesh(leafG, leafM, round.length);
    leaves.castShadow = true;
    round.forEach(([x, z], i) => {
      const s = 0.75 + Math.random() * 0.55;
      m4.makeTranslation(x, 1.6 * s, z); m4.scale(new THREE.Vector3(s, s, s));
      trunks.setMatrixAt(i, m4);
      const m2 = new THREE.Matrix4().makeTranslation(x, (3.1 + Math.random() * 0.5) * s, z);
      m2.scale(new THREE.Vector3(s * (0.9 + Math.random() * 0.25), s * (0.8 + Math.random() * 0.3), s * (0.9 + Math.random() * 0.25)));
      leaves.setMatrixAt(i, m2);
      col.setHSL(0.25 + Math.random() * 0.07, 0.33 + Math.random() * 0.18, 0.24 + Math.random() * 0.12);
      leaves.setColorAt(i, col);
    });
    scene.add(trunks); scene.add(leaves);
  }

  // the date palms along the avenue are a real modelled palm now (CC0, CREDITS.md):
  // a tapered ringed trunk and drooping fronds, one instanced mesh for the whole row,
  // so the whole avenue still costs a single draw call
  if (palms.length) {
    const tpl = getAsset('palm') ? palmTemplate(getAsset('palm')) : null;
    if (tpl) {
      // bake shading into the palm geometry itself: ring bands down the trunk and a
      // lighter tip on the fronds, so the row stops reading as identical flat clones
      if (!flatLook && !tpl.geo.userData.shaded) {
        const pos = tpl.geo.attributes.position;
        // the asset trunk is modelled with hard stacked rings, and a palm sits every few
        // metres along the avenue, so those rings read as a barrel right beside the car.
        // Pull the trunk radii part-way to the mean for their height: the rings survive
        // (they are what makes a date palm a date palm) but stop being steps.
        {
          const bands = new Map();
          for (let v = 0; v < pos.count; v++) {
            const vy = pos.getY(v), vr = Math.hypot(pos.getX(v), pos.getZ(v));
            if (vr > 0.95 || vy > tpl.height * 0.86 || vr < 0.02) continue;
            const key = Math.round(vy / 0.30);
            const b = bands.get(key) || { sum: 0, n: 0 };
            b.sum += vr; b.n++; bands.set(key, b);
          }
          for (const b of bands.values()) b.mean = b.sum / b.n;
          for (let v = 0; v < pos.count; v++) {
            const vy = pos.getY(v), vr = Math.hypot(pos.getX(v), pos.getZ(v));
            if (vr > 0.95 || vy > tpl.height * 0.86 || vr < 0.02) continue;
            const b = bands.get(Math.round(vy / 0.30));
            if (!b || !b.mean) continue;
            const k2 = (vr + 0.70 * (b.mean - vr)) / vr;
            pos.setX(v, pos.getX(v) * k2);
            pos.setZ(v, pos.getZ(v) * k2);
          }
          pos.needsUpdate = true;
          tpl.geo.computeVertexNormals();
        }
        // the frond droop that lived here was reverted: bending the asset's fronds down
        // turned a date palm into a banana plant, because the paddles are wide and the
        // bend broke their edges. The frond shape stays exactly as the asset models it.
        // the asset's crown is a handful of wide flat paddles, and no tint or bend makes
        // them read as fronds. Pull the crown vertices in toward the crown centre so the
        // paddles become a small dark heart inside a crown built from leaflets below,
        // instead of the silhouette itself.
        for (let v = 0; v < pos.count; v++) {
          const vy = pos.getY(v), vr = Math.hypot(pos.getX(v), pos.getZ(v));
          if (vr < 0.9 || vy < tpl.height * 0.55) continue;
          const cy = tpl.height * 0.88;
          pos.setX(v, pos.getX(v) * 0.08);
          pos.setZ(v, pos.getZ(v) * 0.08);
          pos.setY(v, cy + (vy - cy) * 0.16);
        }
        pos.needsUpdate = true;
        tpl.geo.computeVertexNormals();
        const cols = new Float32Array(pos.count * 3);
        for (let v = 0; v < pos.count; v++) {
          const vy = pos.getY(v);
          const vr = Math.hypot(pos.getX(v), pos.getZ(v));
          // the geometry softening took the barrel look out, but at 10% the trunk went
          // plain enough to read as a bare pole at distance, so the tint sits between the
          // old heavy band and the flat one
          // fronds get their tone from where they are around the crown, not from height:
          // the asset's fronds were all one value, and one value plus the emissive lift
          // below is what made a near crown read as flat shiny plastic ribs
          const k = vr < 0.9
            ? 0.86 + 0.14 * (0.5 + 0.5 * Math.sin(vy * 4.2 + 0.4))
            : 0.74 + 0.26 * (0.5 + 0.5 * Math.sin(pos.getX(v) * 3.1 + pos.getZ(v) * 2.7));
          cols[v * 3] = k * 0.99; cols[v * 3 + 1] = k; cols[v * 3 + 2] = k * 0.94;
        }
        tpl.geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        for (const m of (Array.isArray(tpl.mat) ? tpl.mat : [tpl.mat])) { m.vertexColors = true; m.needsUpdate = true; }
        tpl.geo.userData.shaded = true;
      }
      // the asset material ships with metallicFactor 0.4, which is what put a sheen on the
      // fronds; a palm leaf is matte
      for (const m of (Array.isArray(tpl.mat) ? tpl.mat : [tpl.mat])) {
        if (m) {
          m.metalness = 0; m.roughness = 1;
          // with the metallic sheen gone the fronds went dark, so a small emissive lift
          // stands in for the light the sheen was catching
          // the emissive lift that stood in for the lost sheen was also what flattened the
          // fronds: a surface that emits its own colour cannot shade, so every frond read
          // as the same bright plate. A quarter of it keeps the crown from going black in
          // shade without turning it into a lamp.
          m.emissive = new THREE.Color(0x1a2a12);
          m.emissiveIntensity = 0.16;
          m.needsUpdate = true;
        }
      }
      const real = new THREE.InstancedMesh(tpl.geo, tpl.mat, palms.length);
      real.castShadow = true; real.receiveShadow = true;
      const crownGeo = crownOnlyGeo(tpl.geo, tpl.height * 0.62, tpl.width * 0.16);
      const crownExtra = crownGeo ? new THREE.InstancedMesh(crownGeo, tpl.mat, palms.length) : null;
      if (crownExtra) {
        crownExtra.frustumCulled = false;   // instances are everywhere; origin-sphere cull
        crownExtra.castShadow = false; crownExtra.receiveShadow = true;
      }
      // every frond is a flat paddle, so the crown outline is a clean edge with nothing
      // breaking it. A date palm's silhouette is a fringe of leaflets, so one triangle per
      // leaflet hangs off the crown rim, all in a single instanced mesh for the avenue.
      const leafletG = (() => {
        const g = new THREE.BufferGeometry();
        // three rows instead of one triangle: a single triangle has one normal, so a blade
        // was lit as one flat facet and read as a shiny plastic rib up close. Bent down
        // through a middle row, the blade shades along its length and its silhouette
        // curves the way a frond does.
        const pos = [
          -0.17, 0, 0, 0.17, 0, 0,
          -0.15, -0.10, 0.55, 0.15, -0.10, 0.55,
          -0.09, -0.42, 1.15, 0.09, -0.42, 1.15,
        ];
        const uv = [0.06, 0, 0.94, 0, 0.10, 0.5, 0.90, 0.5, 0.36, 1, 0.64, 1];
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
        g.computeVertexNormals();
        return g;
      })();
      const LEAFLETS = 30;
      const FRINGE_ON = false;
      const leafletM = new THREE.MeshStandardMaterial({
        map: leafletTex(), alphaTest: 0.35, roughness: 1, metalness: 0,
        side: THREE.DoubleSide,
      });
      // A built crown: one frond is a curved strip cut out of a drawn frond texture (a
      // rachis with pinnae fanning off it, gaps between them), and fifteen of them radiate
      // from the crown centre. This is what makes the silhouette read as a palm: the edge
      // is a ragged fringe of leaflets, not the straight edge of a paddle.
      const frondMap = (() => {
        const w = 192, h = 512, c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(88,116,56,0.95)';
        ctx.lineWidth = 7;
        ctx.beginPath(); ctx.moveTo(w / 2, h - 2); ctx.lineTo(w / 2, 8); ctx.stroke();
        const N = 64;
        for (let i = 0; i < N; i++) {
          const t = i / (N - 1);
          const y = h - 10 - t * (h - 26);
          const len = (w / 2 - 4) * (0.34 + 0.66 * Math.sin(Math.PI * Math.min(1, t * 1.12)));
          for (const sx of [-1, 1]) {
            const g = 98 + Math.round(t * 46) + Math.round(Math.random() * 20);
            ctx.strokeStyle = `rgba(${Math.round(g * 0.62)},${g},${Math.round(g * 0.46)},1)`;
            ctx.lineWidth = 9.0 - t * 4.6;
            ctx.beginPath();
            ctx.moveTo(w / 2, y);
            ctx.quadraticCurveTo(w / 2 + sx * len * 0.55, y - 6, w / 2 + sx * len, y - 18 - t * 12);
            ctx.stroke();
          }
        }
        const tx = new THREE.CanvasTexture(c);
        tx.colorSpace = THREE.SRGBColorSpace;
        return tx;
      })();
      const frondG = (() => {
        const segs = 5, pos = [], uv = [], idx = [];
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const z = t;
          // a frond arches up out of the crown and only then droops, so the crown has a
          // rounded top instead of a skirt of hanging feathers
          const y = 0.30 * Math.sin(Math.PI * Math.min(1, t * 0.9)) - 0.62 * t * t;
          // a date frond is long and narrow, not a leaf: the strip used to grow to almost
          // its own length in width, which is why a crown of them read as a plant with big
          // flat leaves instead of a palm
          const hw = (0.09 + 0.21 * Math.sin(Math.PI * Math.min(1, t * 1.05)));
          pos.push(-hw, y, z, hw, y, z);
          uv.push(0.02, t, 0.98, t);
          if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
        }
        const g2 = new THREE.BufferGeometry();
        g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g2.setIndex(idx);
        g2.computeVertexNormals();
        return g2;
      })();
      const frondM = new THREE.MeshStandardMaterial({
        map: frondMap, alphaTest: 0.4, roughness: 1, metalness: 0, side: THREE.DoubleSide,
      });
      const FRONDS = 22;   // a real crown carries more fronds than 18; the crown read sparse against a photo
      const fronds = new THREE.InstancedMesh(frondG, frondM, palms.length * FRONDS);
      fronds.frustumCulled = false;
      fronds.castShadow = false; fronds.receiveShadow = true;
      const fringe = new THREE.InstancedMesh(leafletG, leafletM, palms.length * LEAFLETS * 2);
      fringe.frustumCulled = false;   // same origin-sphere cull trap as the clumps
      fringe.castShadow = false; fringe.receiveShadow = true;
      const dapple = [];
      const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      const tint = new THREE.Color();
      palms.forEach(([x, z], i) => {
        const h = 7.6 + rnd() * 3.4;                  // the avenue palms are 8-11 m tall
        const s = h / tpl.height;
        q.setFromAxisAngle(up, rnd() * Math.PI * 2);
        const mm = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(s, s, s));
        real.setMatrixAt(i, mm);
        const t = 0.84 + rnd() * 0.24;  // drawn either way, so the scatter stays identical
        if (crownExtra) {
          // same crown centre, rotated and slightly re-scaled per palm: the fronds
          // interleave with the asset's own instead of landing on top of them
          const q2 = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(up, 0.6 + rnd() * 2.6));
          const sv = s * (0.92 + rnd() * 0.12);
          crownExtra.setMatrixAt(i, new THREE.Matrix4().compose(
            new THREE.Vector3(x, 0, z), q2, new THREE.Vector3(sv, s * (0.96 + rnd() * 0.10), sv)));
          if (!flatLook) crownExtra.setColorAt(i, tint.setRGB(t * 0.9, t * 0.97, t * 0.86));
        }
        // leaflets around the crown rim: aimed outward, drooping, of a length that varies
        // per leaflet so the fringe is ragged rather than a comb
        for (let k = 0; k < FRONDS; k++) {
          const a = (k / FRONDS) * Math.PI * 2 + rnd() * 0.45;
          const pitch = 0.02 + (k % 3) * 0.22 + rnd() * 0.18;
          const fq = new THREE.Quaternion().setFromAxisAngle(up, a)
            .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -pitch));
          const fl = s * (2.15 + rnd() * 0.75);
          fronds.setMatrixAt(i * FRONDS + k, new THREE.Matrix4().compose(
            new THREE.Vector3(x, h * 0.9, z), fq, new THREE.Vector3(fl * 0.62, fl * 0.62, fl)));
          fronds.setColorAt(i * FRONDS + k, tint.setRGB(t * 0.9, t * 0.99, t * 0.78));
        }
        // two rings: the outer one hangs off the crown rim, the inner one sits higher and
        // steeper and covers the asset's flat frond paddles, which are the last thing that
        // still reads as a plastic shard when the camera passes a palm
        // the fringe of wide leaflet blades that used to cover the asset's paddles is gone:
        // with the drawn fronds in place those blades were the last flat plastic shards on
        // the crown, and a palm does not need two leaf systems on one crown
        for (let ring = 0; ring < 0; ring++) {
          for (let k = 0; k < LEAFLETS; k++) {
            const a = (k / LEAFLETS) * Math.PI * 2 + rnd() * 0.35 + ring * 0.11;
            const rr = tpl.width * (ring ? 0.17 : 0.30) * s * (0.85 + rnd() * 0.35);
            const droop = (ring ? 0.18 : 0.55) + rnd() * 0.5;
            const lq = new THREE.Quaternion().setFromAxisAngle(up, a)
              .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), droop));
            const ls = s * (ring ? 0.75 : 0.85) * (0.85 + rnd() * 0.7);
            fringe.setMatrixAt(i * LEAFLETS * 2 + ring * LEAFLETS + k, new THREE.Matrix4().compose(
              new THREE.Vector3(x + Math.cos(a) * rr, h * (ring ? 0.93 : 0.86) + rnd() * 0.05 * h, z + Math.sin(a) * rr),
              lq, new THREE.Vector3(ls * 0.8, ls, ls)));
            fringe.setColorAt(i * LEAFLETS * 2 + ring * LEAFLETS + k,
              tint.setRGB(t * (ring ? 0.78 : 0.86), t * (ring ? 0.9 : 0.94), t * (ring ? 0.66 : 0.72)));
          }
        }
        // the crown stops casting the solid blob; the dapple card casts the broken one
        // the shade card was a fixed 7.2 m for every palm, so a short palm threw a crown
        // wider than the tree casting it; scale it to the crown the palm actually has
        dapple.push({ x, y: h * 0.86, z, r: h * 0.78 * (0.94 + rnd() * 0.12), h });
        // every palm the same green is what made the row look stamped
        if (!flatLook) real.setColorAt(i, tint.setRGB(t * 0.96, t, t * 0.9));
      });
      scene.add(real);
      if (crownExtra) scene.add(crownExtra);
      if (FRINGE_ON) scene.add(fringe);
      scene.add(fronds);
      if (!flatLook) { real.castShadow = false; addDapple(scene, dapple, true); }
    } else {
      const pTrunks = new THREE.InstancedMesh(palmTrunkG, palmTrunkM, palms.length);
      const pCrowns = new THREE.InstancedMesh(crownG, crownM, palms.length);
      pCrowns.castShadow = true;
      palms.forEach(([x, z], i) => {
        const s = 0.8 + Math.random() * 0.45;
        const rot = Math.random() * Math.PI * 2;
        const mm = new THREE.Matrix4();
        mm.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot),
          new THREE.Vector3(s, s, s));
        pTrunks.setMatrixAt(i, mm);
        pCrowns.setMatrixAt(i, mm);
      });
      scene.add(pTrunks); scene.add(pCrowns);
    }
  }
  // street furniture: lamp posts down the avenue, benches on the lawns
  const lampParts = [];
  const poleG = new THREE.CylinderGeometry(0.11, 0.17, 7.2, 6); poleG.translate(0, 3.6, 0); lampParts.push(poleG);
  const armG = new THREE.BoxGeometry(1.7, 0.1, 0.1); armG.translate(0.85, 7.05, 0); lampParts.push(armG);
  const headG = new THREE.BoxGeometry(0.62, 0.2, 0.3); headG.translate(1.62, 6.94, 0); lampParts.push(headG);
  const lampG = mergeGeoms(lampParts);
  const lampM = new THREE.MeshStandardMaterial({ color: 0x4b5054, roughness: 0.6, metalness: 0.45 });
  const lampSpots = [];
  for (let z = 38; z > -408; z -= 34) {
    lampSpots.push([AVENUE_X - 13.5, z, 0]);
    lampSpots.push([AVENUE_X + 13.5, z - 17, Math.PI]);
  }
  const lamps = new THREE.InstancedMesh(lampG, lampM, lampSpots.length);
  lamps.castShadow = true;
  lampSpots.forEach(([x, z, ry], i) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
    lamps.setMatrixAt(i, m);
  });
  scene.add(lamps);

  const benchParts = [];
  const seatG = new THREE.BoxGeometry(1.9, 0.09, 0.52); seatG.translate(0, 0.46, 0); benchParts.push(seatG);
  const backG = new THREE.BoxGeometry(1.9, 0.5, 0.08); backG.translate(0, 0.72, -0.24); benchParts.push(backG);
  for (const lx of [-0.78, 0.78]) {
    const legG = new THREE.BoxGeometry(0.1, 0.46, 0.46); legG.translate(lx, 0.23, 0); benchParts.push(legG);
  }
  const benchG = mergeGeoms(benchParts);
  const benchM = new THREE.MeshStandardMaterial({ color: 0x6f5a41, roughness: 0.92 });
  const benchSpots = [];
  for (let z = 18; z > -372; z -= 47) {
    benchSpots.push([AVENUE_X - 14.8, z, Math.PI * 0.5]);
    benchSpots.push([AVENUE_X + 14.8, z - 23, -Math.PI * 0.5]);
  }
  const benches = new THREE.InstancedMesh(benchG, benchM, benchSpots.length);
  benches.castShadow = true;
  benchSpots.forEach(([x, z, ry], i) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
    benches.setMatrixAt(i, m);
  });
  scene.add(benches);

  // parked cars on the verge, facing along the avenue
  const parkedSpots = [];
  for (let z = 26; z > -398; z -= 58) {
    parkedSpots.push([AVENUE_X - 13.2, z, 0]);
    parkedSpots.push([AVENUE_X + 13.2, z - 29, Math.PI]);
  }
  // modelled CC0 saloon shells (parked.js) instead of a box with a box on it
  // a paved bay under each verge car: a car sitting on lawn reads as parked on a field,
  // and the campus ground is at 0.12, so the cars are lifted onto the bay rather than
  // sunk 12 cm into the grass
  {
    const bayG = new THREE.PlaneGeometry(3.0, 5.9);
    bayG.rotateX(-Math.PI / 2);
    const bayM = new THREE.MeshStandardMaterial({ color: 0x63676b, roughness: 0.96 });
    const bays = new THREE.InstancedMesh(bayG, bayM, parkedSpots.length);
    bays.receiveShadow = true; bays.frustumCulled = false;
    const bm = new THREE.Matrix4();
    parkedSpots.forEach(([x, z], i) => {
      bm.makeRotationY(0);
      bm.setPosition(x, 0.126, z);
      bays.setMatrixAt(i, bm);
    });
    scene.add(bays);
  }
  buildParkedRow(scene, parkedSpots.map(([x, z, ry]) => ({ x, z, y: 0.12, ry })));

  // contact shading: a soft blob under every palm, tree and parked car, so nothing sits
  // on the lawn without a seam where it meets the ground
  {
    const blobSpots = [];
    for (const [x, z] of palms) blobSpots.push([x, z, 1.35]);
    for (const [x, z] of round) blobSpots.push([x, z, 2.3]);
    for (const [x, z] of parkedSpots) blobSpots.push([x, z, 1.45, 1.5]);
    makeBlobs(scene, blobSpots);
  }

  // occluders for the chase camera: every tree and palm is a cylinder the lens must not
  // end up behind, with its canopy radius and crown height
  const occluders = [];
  for (const [x, z] of palms) occluders.push([x, z, 2.4, 11]);
  for (const [x, z] of round) occluders.push([x, z, 2.9, 9.4]);
  window.__occluders = occluders;
  return { shapes, treeSpots: spots, occluders };
}
