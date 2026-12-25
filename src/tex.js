import * as THREE from 'three';

export const TEX = {};

function noiseCanvas(size, base, spread, speckle) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const [r, g, b] = base;
  for (let i = 0; i < size * size; i++) {
    const n = (Math.random() - 0.5) * spread;
    img.data[i * 4] = r + n;
    img.data[i * 4 + 1] = g + n;
    img.data[i * 4 + 2] = b + n;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (speckle) {
    for (let i = 0; i < size * 2; i++) {
      const x = Math.random() * size, y = Math.random() * size, s = Math.random() * 2 + 0.5;
      ctx.fillStyle = `rgba(${20 + Math.random() * 60 | 0},${20 + Math.random() * 60 | 0},${20 + Math.random() * 60 | 0},${Math.random() * 0.5})`;
      ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill();
    }
  }
  return c;
}

function makeAsphalt() {
  const size = 512;
  const c = noiseCanvas(size, [58, 58, 62], 20, true);
  const ctx = c.getContext('2d');
  // low-frequency mottle: without it the road is one grey tone from ten metres away,
  // whatever grain is in the texture
  const mottle = typeof location === 'undefined' || !location.search.includes('flat');
  for (let i = 0; mottle && i < 60; i++) {
    const cx2 = Math.random() * size, cy2 = Math.random() * size, rad = 40 + Math.random() * 110;
    const grd = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, rad);
    const dark = Math.random() > 0.45;
    grd.addColorStop(0, dark ? 'rgba(30,30,34,0.055)' : 'rgba(104,104,110,0.05)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(cx2, cy2, rad, 0, Math.PI * 2); ctx.fill();
  }
  // aggregate: fine stone grains, which is what makes asphalt read as a surface rather
  // than a flat grey sheet at phone size
  for (let i = 0; i < 9000; i++) {
    const v = 40 + Math.random() * 70 | 0;
    ctx.fillStyle = `rgba(${v},${v},${v + 3},${0.10 + Math.random() * 0.22})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 1.6, 1 + Math.random() * 1.6);
  }
  // resurfacing patches: straight-edged rectangles of a slightly different tone. At 512 px
  // over a 7 m tile a patch is 0.5-2 m, so seven of them at 0.13 alpha with a drawn border
  // tiled the near road into a grid of dark plates that read as stains on the asphalt, not
  // as repairs. Fewer, fainter, and the border dropped to a hint: the grain and the seams
  // carry the surface now, the plates only break the tone up.
  for (let i = 0; i < 5; i++) {
    const w = 40 + Math.random() * 120, h = 30 + Math.random() * 90;
    const x = Math.random() * size, y = Math.random() * size;
    const light = Math.random() > 0.5;
    ctx.fillStyle = light ? 'rgba(96,96,100,0.045)' : 'rgba(24,24,27,0.06)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(20,20,22,0.07)';
    ctx.lineWidth = 1.0;
    ctx.strokeRect(x, y, w, h);
  }
  // tar seams: long straight joints, the kind that run along a road
  ctx.strokeStyle = 'rgba(16,16,18,0.30)';
  for (let i = 0; i < 5; i++) {
    ctx.lineWidth = 1.5 + Math.random() * 1.5;
    ctx.beginPath();
    const horizontal = Math.random() > 0.5;
    const at = Math.random() * size;
    ctx.moveTo(horizontal ? 0 : at, horizontal ? at : 0);
    ctx.lineTo(horizontal ? size : at + (Math.random() - 0.5) * 30, horizontal ? at + (Math.random() - 0.5) * 30 : size);
    ctx.stroke();
  }
  // hairline cracks: short and thin, so they stop reading as pen scribbles
  ctx.strokeStyle = 'rgba(14,14,16,0.34)';
  for (let i = 0; i < 9; i++) {
    ctx.lineWidth = 0.5 + Math.random() * 0.5;
    ctx.beginPath();
    let x = Math.random() * size, y = Math.random() * size;
    ctx.moveTo(x, y);
    for (let k = 0; k < 3; k++) { x += (Math.random() - 0.5) * 46; y += (Math.random() - 0.5) * 46; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGrass() {
  const size = 256;
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      // two overlapping waves so the mottling does not read as a grid
      const n = Math.sin(x * 0.19) * Math.cos(y * 0.23) * 3.5
        + Math.sin((x + y) * 0.07) * 2.5
        + (Math.random() - 0.5) * 26;
      // mown stripes. A lawn is cut in bands and the grass leans two ways, so the same
      // green comes back lighter in one band and darker in the next. At the campus UV
      // scale (one tile every 7.5 m) two bands per tile is a 3.75 m stripe, and the edge
      // is blended over ~7 cm so it does not read as a printed line.
      const bt = (x / (size / 2)) % 2;
      const bf = bt - Math.floor(bt);
      const edge = Math.min(bf, 1 - bf);
      const blend = edge < 0.06 ? edge / 0.06 : 1;
      const stripe = (Math.floor(bt) % 2 ? -1 : 1) * 0.125 * blend;
      img.data[i] = (112 + n * 0.75) * (1 + stripe);
      img.data[i + 1] = (138 + n) * (1 + stripe * 1.05);
      img.data[i + 2] = (80 + n * 0.5) * (1 + stripe * 0.9);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // soft patches, so the tiling does not read as a repeating pattern from the air
  for (let i = 0; i < 44; i++) {
    const r = 24 + Math.random() * 72;
    const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    const dark = Math.random() > 0.5;
    g2.addColorStop(0, dark ? 'rgba(72,98,52,0.30)' : 'rgba(150,172,104,0.22)');
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(Math.random() * size, Math.random() * size);
    ctx.fillStyle = g2;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
    ctx.restore();
  }
  // blades: short darker and lighter strokes, so the lawn has grain up close
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const dark = Math.random() > 0.45;
    ctx.strokeStyle = dark
      ? `rgba(${58 + Math.random() * 26 | 0},${86 + Math.random() * 26 | 0},${38 + Math.random() * 20 | 0},0.5)`
      : `rgba(${132 + Math.random() * 30 | 0},${160 + Math.random() * 30 | 0},${86 + Math.random() * 24 | 0},0.4)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 2.4, y - 2 - Math.random() * 3);
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeGround() {
  const c = noiseCanvas(512, [196, 178, 148], 22, true);
  const ctx = c.getContext('2d');
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${150 + Math.random() * 40 | 0},${140 + Math.random() * 30 | 0},${110 + Math.random() * 30 | 0},0.25)`;
    ctx.beginPath(); ctx.arc(Math.random() * 512, Math.random() * 512, 20 + Math.random() * 60, 0, 7); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeTile() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b9b3a7'; ctx.fillRect(0, 0, s, s);
  const n = 4, step = s / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = 178 + Math.random() * 20 | 0;
    ctx.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
    ctx.fillRect(x * step + 1.5, y * step + 1.5, step - 3, step - 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBrick() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8d5a44'; ctx.fillRect(0, 0, s, s);
  const bh = 16, bw = 42;
  for (let row = 0; row * bh < s; row++) {
    for (let col = -1; col * bw < s; col++) {
      const x = col * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
      const v = 20 * Math.random();
      ctx.fillStyle = `rgb(${150 + v | 0},${86 + v | 0},${64 + v | 0})`;
      ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeConcrete() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efece4'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 9000; i++) {
    const v = 220 + Math.random() * 30 | 0;
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 8},0.35)`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  // tonal blotches: plaster is never one flat cream, and on a 60 m wall the variation is
  // the difference between a rendered building and a white slab
  for (let i = 0; i < 40; i++) {
    const cx = Math.random() * s, cy = Math.random() * s, rad = 20 + Math.random() * 70;
    const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    const dark = Math.random() > 0.4;
    grd.addColorStop(0, dark ? 'rgba(150,142,126,0.16)' : 'rgba(255,252,240,0.18)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
  }
  // coursing: a joint line every half tile, with a lit edge under it, so the wall reads as
  // built of courses rather than poured in one go
  for (let y = 0; y < s; y += 64) {
    ctx.strokeStyle = 'rgba(150,144,130,0.55)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,253,244,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y + 2); ctx.lineTo(s, y + 2); ctx.stroke();
  }
  // vertical joints, staggered so they do not line up into a grid
  ctx.strokeStyle = 'rgba(150,144,130,0.35)'; ctx.lineWidth = 1.2;
  for (let y = 0; y < s; y += 64) {
    for (let x = ((y / 64) % 2) * 64; x < s; x += 128) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 64); ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}


// Ashlar for the gate arches. The plaster texture is built for 60 m walls: its tonal
// blotches are 25-70 px wide, which on an arch tile repeats as a grid of spots. This one
// is drawn as stone courses instead, so one tile is one piece of masonry and the joints
// are what the eye follows.
function makeStone() {
  const s = 512, c = document.createElement('canvas'); c.width = c.height = s;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f3eee3'; ctx.fillRect(0, 0, s, s);
  const rows = 8, rh = s / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    let x = (r % 2) * -80;
    while (x < s) {
      const w = 120 + ((r * 37 + x * 11) % 90);
      const v = 236 + ((r * 53 + x * 29) % 20);
      ctx.fillStyle = `rgb(${v},${v - 3},${v - 12})`;
      ctx.fillRect(x + 1.5, y + 1.5, w - 3, rh - 3);
      x += w;
    }
  }
  for (let i = 0; i < 26000; i++) {
    const v = 215 + Math.random() * 40 | 0;
    ctx.fillStyle = `rgba(${v},${v - 3},${v - 12},0.30)`;
    ctx.fillRect(Math.random() * s, Math.random() * s, 1.6, 1.6);
  }
  ctx.strokeStyle = 'rgba(120,112,96,0.92)'; ctx.lineWidth = 2.6;
  for (let r = 0; r <= rows; r++) {
    const y = r * rh;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,254,248,0.7)'; ctx.lineWidth = 1.8;
  for (let r = 0; r <= rows; r++) {
    const y = r * rh + 2.2;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(120,112,96,0.8)'; ctx.lineWidth = 2.6;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    let x = (r % 2) * -80;
    while (x < s) {
      const w = 120 + ((r * 37 + x * 11) % 90);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + rh); ctx.stroke();
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export async function loadTextures() {
  const loader = new THREE.TextureLoader();
  const files = {
    admin: 'tex/facade_admin.jpg',
    medicine: 'tex/facade_medicine.jpg',
    cream: 'tex/facade_cream.jpg',
    balcony: 'tex/facade_brick.jpg',
    gate: 'tex/gate_white.jpg',
  };
  await Promise.all(Object.entries(files).map(([k, u]) => new Promise((res) => {
    loader.load(u, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      TEX[k] = t; res();
    }, undefined, () => { TEX[k] = null; res(); });
  })));
  TEX.asphalt = makeAsphalt();
  TEX.ground = makeGround();
  TEX.grass = makeGrass();
  TEX.tile = makeTile();
  TEX.brick = makeBrick();
  TEX.concrete = makeConcrete();
  TEX.stone = makeStone();
  return TEX;
}
