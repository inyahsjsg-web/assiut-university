import * as THREE from 'three';
import { loadTextures, TEX } from './tex.js';
import { buildWorld, AVENUE_X } from './world.js';
import { addPaths } from './paths.js';
import { buildTraffic } from './traffic.js';
import { createAudio } from './audio.js';
import { buildGate, GATE_BOXES } from './gate.js';
import { buildStreet } from './street.js';
import { buildCar } from './car.js';
import { facultyBlock, bandBlock, namePlateMesh } from './facade.js';
import { buildParkedCars } from './parkcars.js';
import { createChase } from './chase.js';
import { batchStatic } from './batch.js';
import { createPeople } from './people.js';
import { loadAssets } from './assets.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// quality governor: the phone is the target, so the first seconds of play decide
// the pixel ratio. Forced with ?q=high|med|low for captures and testing.
const QUALITY = [
  { name: 'high', pr: Math.min(window.devicePixelRatio || 1, 2), shadows: true },
  { name: 'med', pr: Math.min(window.devicePixelRatio || 1, 1.5), shadows: true },
  { name: 'low', pr: 1.15, shadows: false },
];
const qForce = new URLSearchParams(location.search).get('q');
let qLevel = qForce ? Math.max(0, QUALITY.findIndex(q => q.name === qForce)) : 0;
function applyQuality() {
  const q = QUALITY[qLevel];
  renderer.setPixelRatio(q.pr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (renderer.shadowMap.enabled !== q.shadows) {
    renderer.shadowMap.enabled = q.shadows;
    scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  }
  window.__q = q.name;
}
renderer.setPixelRatio(QUALITY[qLevel].pr);
window.__q = QUALITY[qLevel].name;
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
// PCFSoft ignores shadow.radius, so its penumbra is fixed in texels: raising the map
// resolution to fix the shape of a frond shadow also sharpened its edge, which is what
// made the palm shade read as hard black confetti on the asphalt. Plain PCF does take a
// radius, so the map gets more texels (crisper frond shapes) and the radius gets a real
// penumbra on top of them.
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.13;

const scene = new THREE.Scene();
applyQuality();
scene.fog = new THREE.Fog(0xd3c7ae, 480, 2400);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 4000);
// live security car positions, refreshed from the chase update each frame; declared up here
// so both the collision test and the animate loop can see the same list
const policePos = [];
// the world's collision test, published for the animate loop (it is built inside the world
// setup, which the loop cannot see)
let blockedFn = null;
// The rear-view mirror strip that used to live here was removed: see BUILD-NOTES,
// "the rear-view mirror comes out". Globals the shot scripts still read:
window.__renderer = renderer;
window.__THREE = THREE;
window.__cam = camera;

const skyGeo = new THREE.SphereGeometry(2000, 32, 16);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x3d7fc6) }, bot: { value: new THREE.Color(0xe6dcc6) } },
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 bot; void main(){ float h = normalize(vP).y; float t = clamp(h*1.7+0.12,0.0,1.0); gl_FragColor = vec4(mix(bot,top,t),1.0); }'
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

// light: one sun low enough to throw long shadows across the avenue, a much smaller
// hemisphere fill than before (it used to wash every surface to the same tone, which is
// what made the whole campus look flat), and a cool bounce from the sky side
const hemi = new THREE.HemisphereLight(0xbcd4f2, 0xb08b60, 1.0);
scene.add(hemi);
const fill = new THREE.DirectionalLight(0xa8c4e8, 0.28);
fill.position.set(120, 70, -110);
scene.add(fill);
// the sun was hot enough that a lit wall clipped to white whatever its stone, which is
// why every facade read as cream; at 2.35 a sunlit wall keeps its colour and the windows
// keep their contrast
const sun = new THREE.DirectionalLight(0xfff2d8, 2.35);
sun.position.set(-150, 105, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(3072, 3072);
// a 190 m box on a 2048 map is 9 cm per shadow texel: every palm and tree threw a blob
// the size of a car with a ragged edge, which is what read as oil on the asphalt. The
// box follows the car, so 110 m is all that is ever on screen; 110/2048 is 5 cm, and the
// normal bias comes down with it (0.25 m of bias was also lifting shadows off the ground
// and leaving them detached from the trunks that cast them).
const sc = sun.shadow.camera;
sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 600;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
// a 3 cm texel keeps the frond silhouette, and five texels of PCF radius turns its edge
// into shade instead of a cut-out polygon
sun.shadow.radius = 9;
scene.add(sun);
scene.add(sun.target);

const input = { gas: false, brake: false, left: false, right: false, nitro: false, steerAxis: 0, tilt: false };

// sound: created on the first tap, because a phone will not start audio otherwise
const audio = createAudio();
window.__audio = audio;
window.addEventListener('pointerdown', () => audio.unlock());
window.addEventListener('keydown', () => audio.unlock());
const sndBtn = document.getElementById('snd');
if (sndBtn) {
  const paint = () => { sndBtn.textContent = audio.isMuted() ? '🔇' : '🔊'; sndBtn.classList.toggle('off', audio.isMuted()); };
  paint();
  sndBtn.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.isMuted()); paint(); });
}
window.__input = input;

// thumb buttons: the flag is set on the frame the finger lands, and the hit area
// is the drawn pill plus 14px on every side
function bind(id, key) {
  const el = document.getElementById(id);
  if (!el) return;
  const on = e => { e.preventDefault(); input[key] = true; el.classList.add('on'); };
  const off = e => { e.preventDefault(); input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bind('bg', 'gas'); bind('bb', 'brake'); bind('bn', 'nitro');

// steering: drag anywhere on the left half of the screen. The car follows how far
// the thumb has travelled from where it landed, and springs back to centre on lift.
const zone = document.getElementById('steerZone');
const knob = document.getElementById('steerKnob');
const hint = document.getElementById('steerHint');
let steerId = null, steerX0 = 0, steerSpan = 120;
if (hint) setTimeout(() => { hint.style.opacity = '0'; }, 5000);
if (zone) {
  zone.addEventListener('pointerdown', e => {
    if (input.tilt) return;
    e.preventDefault();
    steerId = e.pointerId;
    steerX0 = e.clientX;
    // full lock used to need an 80 px drag, which on a 390 px phone is barely a thumb
    // roll: the car went from straight to full lock with no room to hold a gentle line.
    // A wider span plus a small dead zone gives the thumb something to steer against.
    steerSpan = Math.max(110, Math.min(260, window.innerWidth * 0.28));
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
    knob.style.transform = 'translateX(0px)';
    if (hint) hint.style.opacity = '0';
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== steerId) return;
    const dx = e.clientX - steerX0;
    const DEAD = 8;
    const a = Math.abs(dx) <= DEAD ? 0
      : Math.max(-1, Math.min(1, Math.sign(dx) * (Math.abs(dx) - DEAD) / (steerSpan - DEAD)));
    input.steerAxis = a;
    knob.style.transform = 'translateX(' + (a * 46).toFixed(1) + 'px)';
  });
  const endSteer = e => {
    if (e.pointerId !== steerId) return;
    steerId = null;
    input.steerAxis = 0;
    knob.style.transform = 'translateX(0px)';
  };
  zone.addEventListener('pointerup', endSteer);
  zone.addEventListener('pointercancel', endSteer);
  zone.addEventListener('lostpointercapture', endSteer);
}
window.addEventListener('blur', () => {
  input.steerAxis = 0; steerId = null;
  input.gas = false; input.brake = false; input.nitro = false;
});

// tilt steering: off by default, switched on from the small button top left
// first-run card: shown once, dismissed by the button or by a tap anywhere on it
const introEl = document.getElementById('intro');
const introGo = document.getElementById('introGo');
function showIntro(on) {
  if (!introEl) return;
  introEl.classList.toggle('off', !on);
  try { localStorage.setItem('assiutIntro', on ? '0' : '1'); } catch (_) {}
}
if (introEl) {
  let seen = false;
  try { seen = localStorage.getItem('assiutIntro') === '1'; } catch (_) {}
  if (!seen) introEl.classList.remove('off');
  const close = e => { e.preventDefault(); showIntro(false); };
  if (introGo) introGo.addEventListener('pointerdown', close);
  introEl.addEventListener('pointerdown', e => { if (e.target === introEl) close(e); });
}
const tiltBtn = document.getElementById('tilt');
function setTilt(on) {
  input.tilt = on;
  try { localStorage.setItem('assiutTilt', on ? '1' : '0'); } catch (_) {}
  if (tiltBtn) tiltBtn.textContent = on ? 'تحكم: إمالة' : 'تحكم: لمس';
  const base = document.getElementById('steerBase');
  if (base) base.style.opacity = on ? '0.18' : '1';
  if (hint) hint.style.opacity = on ? '0' : '1';
  if (!on) input.steerAxis = 0;
}
async function tiltAllowed() {
  if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
    try { return (await DeviceOrientationEvent.requestPermission()) === 'granted'; } catch (_) { return false; }
  }
  return true;
}
if (tiltBtn) {
  tiltBtn.addEventListener('click', async () => {
    if (input.tilt) { setTilt(false); return; }
    if (await tiltAllowed()) { setTilt(true); return; }
    // no sensor, or the phone said no: say so instead of leaving a button that does nothing
    const was = tiltBtn.textContent;
    tiltBtn.textContent = 'الإمالة مش متاحة';
    setTimeout(() => { if (!input.tilt) tiltBtn.textContent = was; }, 2200);
  });
  try { if (localStorage.getItem('assiutTilt') === '1') setTilt(true); } catch (_) {}
}
window.addEventListener('deviceorientation', e => {
  if (!input.tilt) return;
  const ang = Math.abs((screen.orientation && screen.orientation.angle) || window.orientation || 0);
  let v;
  if (ang === 90) v = -(e.beta || 0);
  else if (ang === 270) v = (e.beta || 0);
  else v = (e.gamma || 0);
  input.steerAxis = Math.max(-1, Math.min(1, v / 20));
});
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowUp' || e.key === 'w') input.gas = true;
  if (e.key === 'ArrowDown' || e.key === 's') input.brake = true;
  if (e.key === 'ArrowLeft' || e.key === 'a') input.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd') input.right = true;
  if (e.key === 'Shift') input.nitro = true;
});
window.addEventListener('keyup', e => {
  if (e.key === 'ArrowUp' || e.key === 'w') input.gas = false;
  if (e.key === 'ArrowDown' || e.key === 's') input.brake = false;
  if (e.key === 'ArrowLeft' || e.key === 'a') input.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd') input.right = false;
  if (e.key === 'Shift') input.nitro = false;
});

let carRef = null;
let nitroFlames = null;
let chase = null;
let street = null, traffic = null;
let parked = null;
let people = null;
let lastState = 'chase';
const bnEl = document.getElementById('bn');
let lastNitro = -1;
let lastCondBand = null;
const missionEl = document.getElementById('mtitle');
const badgeEl = document.getElementById('badge');
// the run has an end: escape the last chase and the game says so instead of rolling
// into an identical seventh chase
const winEl = document.getElementById('win');
const winGo = document.getElementById('winGo');
if (winGo) winGo.addEventListener('click', () => {
  winEl.classList.remove('show');
  winShown = false;
  lastLevel = 0;
  if (chase) chase.restart(window.__st ? window.__st.x : AVENUE_X, window.__st ? window.__st.z : 30, window.__st ? window.__st.heading : 0);
});
window.__chaseFinish = () => { if (chase) chase.finish(); };
window.__setMarker = (x, z) => { if (chase && chase.setMarkerForTest) chase.setMarkerForTest(x, z); };
window.__putCar = (i, x, z, h) => (chase && chase.putCarForTest ? chase.putCarForTest(i, x, z, h) : false);
window.__carState = () => (carRef && carRef.state) || null;
window.__place = (x, z, h) => { const s2 = carRef && carRef.state; if (!s2) return; s2.x = x; s2.z = z; s2.heading = h || 0; s2.speed = 0; };
// being caught used to leave the player on a full-screen red overlay with no way out but
// reloading the page. The card's button puts the same chase back on with a straight car.
const caughtEl0 = document.getElementById('caught');
const caughtGo = document.getElementById('caughtGo');
function retryLevel() {
  const st = window.__st;
  if (caughtEl0) caughtEl0.classList.remove('show');
  if (carRef && carRef.state) {
    carRef.state.dmg = 0; carRef.state.broken = false; carRef.state.crash = 0; carRef.state.speed = 0;
  }
  if (chase && st) chase.retry(st.x, st.z, st.heading);
}
if (caughtGo) caughtGo.addEventListener('click', retryLevel);
window.__retryLevel = retryLevel;
// a new chase is a new level: say so for two seconds, because otherwise the only sign
// that it got harder is that you lose. Level 1 is left out - the mission line already
// says what to do, and the banner would land under the loading card.
let lvlUntil = 0;
function showLevel(n) {
  if (!lvlEl) return;
  lvlNEl.textContent = 'المستوى ' + n;
  lvlNoteEl.textContent = n === 2 ? 'دوريتين' : n === 3 ? 'تلات دوريات'
    : n === 4 ? 'أربع دوريات وواحد بيقطع عليك' : 'خمسة وبيقطعوا عليك';
  lvlUntil = performance.now() + 1900;
}
window.__showLevel = showLevel;
const lvlEl = document.getElementById('lvlUp');
const lvlNEl = document.getElementById('lvlN');
const lvlNoteEl = document.getElementById('lvlNote');
const distEl = document.getElementById('mText');
// a reward has to outlive the frame that earns it: the distance line is rewritten every
// frame, which used to wipe the "+$400" escape bonus before it was ever drawn
let rewardUntil = 0, rewardText = '';
// the chase readout: how far the nearest security car is, and a red edge that grows as it
// closes. The car sits behind the chase camera most of the time, so without this the only
// sign of a chase is the siren.
const copLineEl = document.getElementById('copLine');
const copMEl = document.getElementById('copM');
const vigEl = document.getElementById('vig');
const arrowEl = document.getElementById('mArrow');
const caughtEl = document.getElementById('caught');



function pointInPolyLocal(x, z, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) ins = !ins;
  }
  return ins;
}

function makeBump(b) {
  const h = 0.17;
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x35342f, roughness: 0.95 });
  const strips = 7;
  const seg = b.w / strips;
  for (let i = 0; i < strips; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(seg * 0.98, h, b.d), i % 2 ? dark : paint);
    m.position.set(-b.w / 2 + seg * (i + 0.5), h / 2, 0);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  g.position.set(b.x, 0, b.z);
  g.rotation.y = b.rot || 0;
  return g;
}

function makeRamp(r) {
  const h = r.h || 1.5;
  const g = new THREE.Group();
  const L = Math.hypot(r.d, h);
  const a = Math.atan2(h, r.d);
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x3a3936, roughness: 0.98 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xefece2, roughness: 0.9 });
  const slope = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.3, L), asphalt);
  slope.rotation.x = a;
  slope.position.y = h / 2;
  slope.castShadow = true; slope.receiveShadow = true;
  g.add(slope);
  for (const sx of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, L * 0.94), paint);
    stripe.rotation.x = a;
    stripe.position.set(sx * (r.w / 2 - 0.75), h / 2 + 0.02, 0);
    g.add(stripe);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(r.w, h, 0.5), asphalt);
  back.position.set(0, h / 2, -r.d / 2 + 0.25);
  back.castShadow = true; back.receiveShadow = true;
  g.add(back);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.16, 0.5), paint);
  lip.position.set(0, h - 0.08, -r.d / 2 + 0.25);
  g.add(lip);
  // painted chevrons on the slope: from the chase camera a bare black wedge is easy to
  // miss, and a ramp nobody sees is a ramp nobody jumps
  {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 192;
    const g2 = c.getContext('2d');
    g2.strokeStyle = '#f2c53d';
    g2.lineWidth = 15;
    g2.lineCap = 'round';
    for (const y0 of [40, 96, 152]) {
      g2.beginPath();
      g2.moveTo(20, y0 + 20); g2.lineTo(64, y0 - 10); g2.lineTo(108, y0 + 20);
      g2.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(r.w * 0.74, L * 0.82),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.9, depthWrite: false }));
    decal.rotation.x = -Math.PI / 2 + a;
    decal.position.set(0, h / 2 + 0.17 * Math.cos(a), 0.17 * Math.sin(a));
    g.add(decal);
  }
  g.position.set(r.x, 0.16, r.z);
  g.rotation.y = r.rot;
  return g;
}

async function start() {
  await loadAssets();
  await loadTextures();
  const data = await fetch('data/campus.json').then(r => r.json());
  const paths = await fetch('data/paths.json').then(r => r.json());
  data.roads.push(...paths);
  data.roads.push({ t: 'main', w: 16, p: [[AVENUE_X, 46], [AVENUE_X, -420]] });
  data.roads.push({ t: 'street', w: 15, p: [[-280, 40], [280, 40]] });
  // the campus service-road network from OSM (198 ways, 1426 points), so the faculties are on
  // a road and not seen across lawn: the nearest driveable point to the Science centre was
  // 121 m before this and to Agriculture 202 m. Duplicates of the roads already in
  // campus.json were dropped when the file was built.
  const campusRoads = await fetch('data/campus-roads.json').then(r => r.json());
  data.roads.push(...campusRoads);
  window.__roads = data.roads;
  window.__buildings = data.buildings;
  buildWorld(scene, data, TEX);
  const walkNet = addPaths(scene, data);
  // avenue: continuous kerb strips and lawn borders
  // the walk was a near-white cream, and at phone size it was the brightest thing in the
  // frame, brighter than the sunlit facades; concrete paving is a mid grey
  const walkMat = new THREE.MeshStandardMaterial({ color: 0xb4aea1, roughness: 0.95 });
  // the avenue lawn strips were one flat green with polygon shading; they carry the
  // grass texture now, tiled at about three metres so it reads at driving speed
  const lawnTex = TEX.grass ? TEX.grass.clone() : null;
  // mirrored wrap: with plain repeat the tile edges line up into a visible checkerboard
  if (lawnTex) { lawnTex.needsUpdate = true; lawnTex.wrapS = lawnTex.wrapT = THREE.MirroredRepeatWrapping; lawnTex.repeat.set(2, 97); }
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: lawnTex });
  for (const s of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 458), walkMat);
    walk.position.set(AVENUE_X + s * 9.3, 0.19, -184); walk.receiveShadow = true; scene.add(walk);
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.08, 458), lawnMat);
    lawn.position.set(AVENUE_X + s * 14.9, 0.03, -184); lawn.receiveShadow = true; scene.add(lawn);
  }
  const gateG = buildGate(scene, TEX);
  gateG.position.x = AVENUE_X;
  scene.add(gateG);
  // facades: a plaster grain and joint lines on every stone surface, so a wall is a
  // surface rather than one flat colour, and a darker plinth where it meets the ground
  const stoneTex = (rx, ry) => {
    if (!TEX.concrete) return null;
    const t = TEX.concrete.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    return t;
  };
  const stone = new THREE.MeshStandardMaterial({ color: 0xb49a74, roughness: 0.92, map: stoneTex(5, 3) });
  const stoneEng = new THREE.MeshStandardMaterial({ color: 0xbfa987, roughness: 0.92, map: stoneTex(5, 3) });
  const stoneLaw = new THREE.MeshStandardMaterial({ color: 0xb2955f, roughness: 0.92, map: stoneTex(5, 3) });
  const stoneDent = new THREE.MeshStandardMaterial({ color: 0xc4b291, roughness: 0.9, map: stoneTex(5, 3) });
  const stoneMed = new THREE.MeshStandardMaterial({ color: 0xac9068, roughness: 0.93, map: stoneTex(5, 3) });
  // darker glass so an opening reads as a hole against warm stone, which is the
  // contrast the mid-ground was missing when every wall was cream
  const glassM = new THREE.MeshStandardMaterial({ color: 0x6b8492, roughness: 0.14, metalness: 0.26, emissive: 0x1b2730, emissiveIntensity: 0.45 });
  const trimM = new THREE.MeshStandardMaterial({ color: 0xd6c8ab, roughness: 0.9 });
  const baseM = new THREE.MeshStandardMaterial({ color: 0x7a6f5f, roughness: 0.95, map: stoneTex(4, 1) });
  const brickM = new THREE.MeshStandardMaterial({ color: 0x8d4a3a, roughness: 0.95 });
  // Anything the drive never comes within 150 m of gets a banded facade instead of modelled
  // openings: at that distance a pane is one or two pixels and a wall of them reads as
  // speckle, while a dark band per floor still reads as floors of windows.
  const driveDist = (x, z) => {
    const zc = Math.max(-420, Math.min(46, z));
    return Math.hypot(x - AVENUE_X, z - zc);
  };
  const isFar = (x, z) => driveDist(x, z) > 150;

  const eng = facultyBlock({ w: 64, d: 22, floors: 4, name: 'كلية الهندسة', stone: stoneEng, glass: glassM, trim: trimM, base: baseM, roof: trimM });
  eng.position.set(-381, 0, -83);
  eng.rotation.y = 0.05;
  scene.add(eng);

  // Faculty of Law and Commerce: main wing along the avenue plus a north wing
  const lawMats = { stone: stoneLaw, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const lawMain = bandBlock({ w: 88, d: 22, floors: 4, name: 'كلية الحقوق والتجارة', ...lawMats });
  lawMain.position.set(-80, 0, -140);
  lawMain.rotation.y = Math.PI / 2;
  scene.add(lawMain);
  const lawNorth = bandBlock({ w: 52, d: 20, floors: 3, ...lawMats });
  lawNorth.position.set(-120, 0, -104);
  scene.add(lawNorth);
  const lawHall = bandBlock({ w: 34, d: 26, floors: 2, groundH: 5.0, ...lawMats });
  lawHall.position.set(-146, 0, -160);
  scene.add(lawHall);

  // Faculty of Dentistry: long wing along its own axis plus a low entrance wing
  const dentMats = { stone: stoneDent, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const dentMain = bandBlock({ w: 104, d: 34, floors: 4, name: 'كلية طب الأسنان', ...dentMats,
    farBand: isFar(-514, -24) });
  dentMain.position.set(-514, 0, -24);
  dentMain.rotation.y = -1.303;
  scene.add(dentMain);
  const dentFront = bandBlock({ w: 40, d: 16, floors: 2, groundH: 5.2, ...dentMats,
    farBand: isFar(-497, -9) });
  dentFront.position.set(-497, 0, -9);
  dentFront.rotation.y = -1.303;
  scene.add(dentFront);

  // Faculty of Medicine: three stepped wings along its real axis (sawtooth plan in OSM)
  const medMats = { stone: stoneMed, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const medWings = [
    [-757, -122, 5, 'كلية الطب'],
    [-778, -117, 5, null],
    [-799, -112, 4, null],
  ];
  for (const [mx, mz, fl, nm] of medWings) {
    const wing = bandBlock({ w: 98, d: 22, floors: fl, name: nm || undefined, ...medMats,
      farBand: isFar(mx, mz) });
    wing.position.set(mx, 0, mz);
    wing.rotation.y = -1.34;
    scene.add(wing);
  }
  // Faculty of Science (OSM relation 1400892). Its outline is a courtyard comb, not one
  // rectangle: two 20 m bars 67 m apart joined by a 17 m cross-bar at the south end, total
  // 133 x 88 m. Built as those three bars on the real outline (centre -275,-425, long axis
  // -84.4 deg) instead of one slab, so it reads as the building that is actually on the map.
  const stoneSci = new THREE.MeshStandardMaterial({ color: 0xc0aa86, roughness: 0.92, map: stoneTex(5, 3) });
  const sciMats = { stone: stoneSci, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const sciBack = bandBlock({ w: 96, d: 20, floors: 4, groundH: 4.6, floorH: 3.4, ...sciMats });
  sciBack.position.set(-306.2, 0, -424.9); sciBack.rotation.y = 1.472; scene.add(sciBack);
  const sciFront = bandBlock({ w: 99, d: 20, floors: 4, groundH: 4.6, floorH: 3.4, name: 'كلية العلوم', ...sciMats });
  sciFront.position.set(-238.7, 0, -422.8); sciFront.rotation.y = 1.472; scene.add(sciFront);
  const sciWest = bandBlock({ w: 17, d: 67, floors: 4, groundH: 4.6, floorH: 3.4, ...sciMats });
  sciWest.position.set(-287.8, 0, -367.3); sciWest.rotation.y = 1.472; scene.add(sciWest);

  // Faculty of Agriculture (OSM relation 1400893). Same courtyard comb as Science: a 21 m
  // back bar, a 17 m front bar 66 m apart and a 21 m cross-bar at the west end, 132 x 85 m
  // overall, long axis -87.1 deg. Built as those three bars on the real outline (centre
  // -526,-379), not as a slab, so the name sits on the building that is on the map.
  const stoneAgri = new THREE.MeshStandardMaterial({ color: 0xc6b492, roughness: 0.92, map: stoneTex(5, 3) });
  const agriMats = { stone: stoneAgri, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const agriBack = bandBlock({ w: 110, d: 21, floors: 3, groundH: 4.6, floorH: 3.4, ...agriMats });
  agriBack.position.set(-556.6, 0, -365.1); agriBack.rotation.y = 1.5209; scene.add(agriBack);
  const agriFront = bandBlock({ w: 111, d: 17, floors: 3, groundH: 4.6, floorH: 3.4, name: 'كلية الزراعة', ...agriMats });
  agriFront.position.set(-490.2, 0, -382.3); agriFront.rotation.y = 1.5209; scene.add(agriFront);
  const agriWest = bandBlock({ w: 21, d: 68, floors: 3, groundH: 4.6, floorH: 3.4, ...agriMats });
  agriWest.position.set(-535.4, 0, -319.0); agriWest.rotation.y = 1.5209; scene.add(agriWest);

  // Faculty of Education. OSM has no building polygon carrying its name, only the node
  // 5427951524 «كلية التربية»; the nearest building outline to that node is way 97495651,
  // a single 86.9 x 27.2 m bar 40 m from it, so that is what is built here (centre
  // -153,-422, long axis 0.274 rad). Four floors and its own stone so it does not read as
  // the generic block that used to stand on this ground.
  const stoneEduc = new THREE.MeshStandardMaterial({ color: 0xc9b89b, roughness: 0.92, map: stoneTex(5, 3) });
  const educMats = { stone: stoneEduc, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const educMain = bandBlock({ w: 86.9, d: 27.2, floors: 4, groundH: 4.8, floorH: 3.3, name: 'كلية التربية', ...educMats });
  educMain.position.set(-153.4, 0, -421.9); educMain.rotation.y = 0.2739; scene.add(educMain);

  // Faculty of Physical Education (OSM relation 1401985). A courtyard plan like Science and
  // Agriculture, turned the other way: a 67 x 14 m back bar, a 78 x 15 m front bar 58 m
  // apart and a 13 x 57 m wing closing the west end, 93 x 73 m overall, long axis -0.215 rad.
  const stoneSport = new THREE.MeshStandardMaterial({ color: 0xbfae90, roughness: 0.92, map: stoneTex(5, 3) });
  const sportMats = { stone: stoneSport, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const sportBack = bandBlock({ w: 67, d: 14, floors: 3, groundH: 4.6, floorH: 3.4, ...sportMats });
  sportBack.position.set(-711.3, 0, -373.0); sportBack.rotation.y = 0.2148; scene.add(sportBack);
  const sportFront = bandBlock({ w: 78, d: 15, floors: 3, groundH: 4.6, floorH: 3.4, name: 'كلية التربية الرياضية', ...sportMats });
  sportFront.position.set(-717.8, 0, -311.7); sportFront.rotation.y = 0.2148; scene.add(sportFront);
  const sportWest = bandBlock({ w: 13, d: 57, floors: 3, groundH: 4.6, floorH: 3.4, ...sportMats });
  sportWest.position.set(-754.5, 0, -327.2); sportWest.rotation.y = 0.2148; scene.add(sportWest);

  // The board on the wall faces the service road across it, so a car coming down the
  // connector from the main campus road reads it edge-on, and the broadleaves along the
  // kerb stood in front of it anyway. This is the same name on a board at the north-east
  // corner, turned to face that connector, so the approach sees it face-on.
  {
    const sign = new THREE.Group();
    const board = namePlateMesh('كلية التربية الرياضية', 9.6, 1.2);
    board.position.y = 7.0;
    sign.add(board);
    const postG = new THREE.BoxGeometry(0.42, 7.0, 0.42);
    for (const sx of [-4.3, 4.3]) {
      const post = new THREE.Mesh(postG, trimM);
      post.position.set(sx, 3.5, -0.12);
      post.castShadow = true;
      sign.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.24, 0.3), trimM);
    rail.position.y = 7.66; rail.castShadow = true;
    sign.add(rail);
    sign.position.set(-678.4, 0, -311.2);
    sign.rotation.y = 0.10;
    scene.add(sign);
  }

  // Faculty of Pharmacy (OSM footprint 39). An 81 x 57 m comb on a long axis of -13.5 deg:
  // an east block on the north road, a west block split by a 5 m slot, and a low link across
  // the south. Four bars, not one slab. No generic block stood here - its centre is already
  // in world.js MODELLED_C, so nothing had to be removed.
  const stonePharm = new THREE.MeshStandardMaterial({ color: 0xc2b394, roughness: 0.92, map: stoneTex(5, 3) });
  const pharmMats = { stone: stonePharm, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  // the board faces east, on the side the campus road runs past; the north face looks
  // straight into the next block 40 m away and a board there would never be seen
  const pharmEast = bandBlock({ w: 33, d: 31, floors: 3, groundH: 4.6, floorH: 3.4, name: 'كلية الصيدلة', ...pharmMats });
  pharmEast.position.set(-798.2, 0, -203.1); pharmEast.rotation.y = 1.806; scene.add(pharmEast);
  const pharmWestN = bandBlock({ w: 18, d: 20.3, floors: 3, groundH: 4.6, floorH: 3.4, ...pharmMats });
  pharmWestN.position.set(-843.2, 0, -182.7); pharmWestN.rotation.y = 0.2355; scene.add(pharmWestN);
  const pharmWestS = bandBlock({ w: 18, d: 21.3, floors: 3, groundH: 4.6, floorH: 3.4, ...pharmMats });
  pharmWestS.position.set(-849.3, 0, -208.1); pharmWestS.rotation.y = 0.2355; scene.add(pharmWestS);
  const pharmLink = bandBlock({ w: 18, d: 7, floors: 2, groundH: 4.6, floorH: 3.4, ...pharmMats });
  pharmLink.position.set(-828.4, 0, -220.7); pharmLink.rotation.y = -0.384; scene.add(pharmLink);

  // Faculty of Computers and Information (OSM footprint 77). A clean 75.1 x 26.9 m rectangle
  // on a long axis of -14.9 deg, so one bar carries it. The hand block that used to stand
  // here (75 x 27 at -600.4,-44.4) was rotated 1.831 rad, about 90 deg off the outline, so
  // the block crossed its own footprint diagonally; it is removed and this bar replaces it.
  // The name goes on the west end, the only side a road passes (57 m to the west).
  const stoneFci = new THREE.MeshStandardMaterial({ color: 0xcdbfa4, roughness: 0.92, map: stoneTex(5, 3) });
  const fciMats = { stone: stoneFci, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const fciMain = bandBlock({ w: 26.9, d: 75.1, floors: 3, groundH: 4.8, floorH: 3.4, name: 'معامل الحاسبات FCI', ...fciMats });
  fciMain.position.set(-608.4, 0, -45.1); fciMain.rotation.y = -1.311; scene.add(fciMain);

  // University Hospital (OSM footprint 78). The outline is one 188 x 77 m compound at 0.58
  // fill, so it is not one slab: a 106 x 34 m block along the east, and two 50 x 30 m blocks
  // behind it, all on the outline's own axis of 166 deg. The east face stands 10 m off the
  // service road that runs up the hospital's east side, so the entrance opens onto it. The
  // outline's west tip is a 5 m sliver that overlaps the 11 m secondary road in OSM, so it
  // stays unbuilt rather than putting a wall in the road.
  const stoneHosp = new THREE.MeshStandardMaterial({ color: 0xd9d3c6, roughness: 0.92, map: stoneTex(5, 3) });
  const stoneHosp2 = new THREE.MeshStandardMaterial({ color: 0xcdc5b4, roughness: 0.92, map: stoneTex(5, 3) });
  const hospMats = { stone: stoneHosp, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const hospMats2 = { stone: stoneHosp2, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM };
  const hospEast = bandBlock({ w: 34, d: 106, floors: 3, groundH: 4.6, floorH: 3.4, ...hospMats });
  hospEast.position.set(-970.6, 0, 5.0); hospEast.rotation.y = 1.8146; scene.add(hospEast);
  const hospW1 = bandBlock({ w: 30, d: 50, floors: 3, groundH: 4.6, floorH: 3.4, farBand: true, ...hospMats2 });
  hospW1.position.set(-1042.9, 0, 37.4); hospW1.rotation.y = -1.327; scene.add(hospW1);
  const hospW2 = bandBlock({ w: 30, d: 50, floors: 3, groundH: 4.6, floorH: 3.4, farBand: true, ...hospMats2 });
  hospW2.position.set(-1050.9, 0, 5.4); hospW2.rotation.y = -1.327; scene.add(hospW2);

  // The hospital's name cannot go on a wall: its long faces run parallel to the two roads
  // that pass it, 13 m and 10 m off, so a band there is read edge-on, and its east face
  // looks straight up a 6 m service road with a row of broadleaves in front of it. So the
  // name stands on its own board east of that service road at the hospital's gate, facing
  // south down it, the way a car comes up from the campus. It could not be read from that
  // side until the city block lying across the road was cut back to the road edge.
  {
    // the stop point on this road that has room for the chase camera is 54 m out, so the
    // plate is a size up from the other faculties' 9.6 x 1.2: at 54 m it still reads
    const sign = new THREE.Group();
    const board = namePlateMesh('مستشفى الجامعة', 12.0, 1.6);
    board.position.y = 8.0;
    sign.add(board);
    const postG = new THREE.BoxGeometry(0.44, 8.0, 0.44);
    for (const sx of [-5.4, 5.4]) {
      const post = new THREE.Mesh(postG, trimM);
      post.position.set(sx, 4.0, -0.12);
      post.castShadow = true;
      sign.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.26, 0.32), trimM);
    rail.position.y = 8.76; rail.castShadow = true;
    sign.add(rail);
    sign.position.set(-899, 0, 9);
    sign.rotation.y = Math.PI;
    scene.add(sign);
  }

  // two more avenue blocks get a modelled front too: a 62 m bar on the east side at the
  // north end and the square block past it. No name band - their real identity is not
  // established, so they stay unnamed rather than carry a wrong faculty name.
  const stoneAv = new THREE.MeshStandardMaterial({ color: 0xbba688, roughness: 0.92, map: stoneTex(5, 3) });
  const stoneAv2 = new THREE.MeshStandardMaterial({ color: 0xa89070, roughness: 0.92, map: stoneTex(5, 3) });
  const avA = bandBlock({ w: 61, d: 31, floors: 3, groundH: 4.6, floorH: 3.2,
    stone: stoneAv, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM });
  avA.position.set(36.5, 0, -286);
  avA.rotation.y = 0.033;
  scene.add(avA);
  const avB = bandBlock({ w: 47, d: 48, floors: 3, groundH: 4.6, floorH: 3.2,
    stone: stoneAv2, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM });
  avB.position.set(-85, 0, -499);
  avB.rotation.y = -2.887;
  scene.add(avB);

  // three simple blocks along the west corridor, same treatment, unnamed
  const stoneW1 = new THREE.MeshStandardMaterial({ color: 0xd3cbb8, roughness: 0.92, map: stoneTex(5, 3) });
  const stoneW2 = new THREE.MeshStandardMaterial({ color: 0xc4b49a, roughness: 0.92, map: stoneTex(5, 3) });
  const stoneW3 = new THREE.MeshStandardMaterial({ color: 0xded6c6, roughness: 0.92, map: stoneTex(5, 3) });
  const w1 = bandBlock({ w: 123, d: 22, floors: 3, groundH: 4.6, floorH: 3.2,
    stone: stoneW1, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM, farBand: isFar(-531, 59) });
  w1.position.set(-531, 0, 59); w1.rotation.y = 0.255; scene.add(w1);
  const w2 = bandBlock({ w: 111, d: 36, floors: 3, groundH: 4.6, floorH: 3.2,
    stone: stoneW2, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM, farBand: isFar(-679, 62) });
  w2.position.set(-679, 0, 62); w2.rotation.y = -1.335; scene.add(w2);
  const w3 = bandBlock({ w: 86, d: 31, floors: 3, groundH: 4.6, floorH: 3.2,
    stone: stoneW3, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM, farBand: isFar(-855, -23) });
  w3.position.set(-855, 0, -23); w3.rotation.y = -2.915; scene.add(w3);

  // the long block north of the street and the one at the north end of the avenue
  const stoneW4 = new THREE.MeshStandardMaterial({ color: 0xcfc6b1, roughness: 0.92 });
  const stoneW5 = new THREE.MeshStandardMaterial({ color: 0xc9bda8, roughness: 0.92 });
  const w4 = bandBlock({ w: 177, d: 33, floors: 3, groundH: 4.6, floorH: 3.2,
    stone: stoneW4, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM, farBand: isFar(-280, 62) });
  w4.position.set(-280, 0, 62); w4.rotation.y = -2.880; scene.add(w4);
  const w5 = bandBlock({ w: 79, d: 27, floors: 3, groundH: 4.6, floorH: 3.2,
    stone: stoneW5, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM, farBand: isFar(-212, -405) });
  w5.position.set(-212, 0, -405); w5.rotation.y = 0.281; scene.add(w5);

  const stoneW6 = new THREE.MeshStandardMaterial({ color: 0xd3cbb9, roughness: 0.93 });
  const stoneW7 = new THREE.MeshStandardMaterial({ color: 0xc2b8a2, roughness: 0.93 });
  const farBlocks = [
    { x: -890.6, z: -276.1, w: 76, d: 28, rot: 0.246, stone: stoneW6 },
    { x: -975.8, z: -282.5, w: 77, d: 27, rot: 0.246, stone: stoneW7 },
    { x: -1053.9, z: -52.6, w: 74, d: 36, rot: 0.349, stone: stoneW6 },
    { x: -1058.8, z: -122.8, w: 74, d: 28, rot: 1.932, stone: stoneW7 },
  ];
  for (const fb of farBlocks) {
    const blk = bandBlock({ w: fb.w, d: fb.d, floors: 3, groundH: 4.6, floorH: 3.2,
      stone: fb.stone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      farBand: isFar(fb.x, fb.z) });
    blk.position.set(fb.x, 0, fb.z); blk.rotation.y = fb.rot; scene.add(blk);
  }

  // the last mid-size unnamed blocks: each is its OSM outline's min-area rectangle, split
  // into two wings when the outline is too concave for one bar (fill under 0.82)
  const wingStone = new THREE.MeshStandardMaterial({ color: 0xd0c7b2, roughness: 0.92 });
  const wingBlocks = [
    [-995.4, -174.8, 67.8, 25.5, 0.230], [-906.8, -167.0, 73.3, 24.2, 0.227],
    // the west wing of the pharmacy complex stays as the outline's own rectangle; its east
    // wing is gone, the four modelled bars stand there now and a board on the east face had
    // the old wing 11 m in front of it
    [-831.9, -211.4, 69.3, 22.8, 0.237],
    [48.0, -200.7, 55.6, 34.3, 1.857], [31.7, -163.6, 55.6, 34.3, 1.857],
    [-1205.1, -261.2, 130.6, 19.2, 0.342], [-1189.7, -244.7, 130.6, 19.2, 0.342],
    [-943.1, -102.2, 137.9, 19.9, 0.255], [-922.1, -112.7, 137.9, 19.9, 0.255],
    [-542.2, 123.3, 46.5, 38.1, 0.206], [-311.7, 2.5, 165.9, 13.9, 0.230],
  ];
  // real punched openings go to the blocks the driver actually looks at, and nothing else.
  // Two groups: the bars flanking the avenue the car drives past, and the bars that fall
  // inside the narrow portrait cone down the avenue toward the gate (measured, not guessed:
  // from the seat at z -190 the portrait lens only spans about +-13 deg, and the only
  // blocks inside it are these). Every other block keeps the cheaper surround.
  const punchedKeys = new Set([
    '48.0,-200.7', '31.7,-163.6',
    '2.8,-388.1', '-69.9,-413.7', '-79.1,-441.4', '-22.7,-449.4', '13.3,-492.3',
  ]);
  const punchedAt = (x, z) => punchedKeys.has(`${x.toFixed(1)},${z.toFixed(1)}`);
  for (const [bx, bz, bw, bd, br] of wingBlocks) {
    const blk = bandBlock({ w: bw, d: bd, floors: 3, groundH: 4.6, floorH: 3.2,
      stone: wingStone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      punched: punchedAt(bx, bz), farBand: isFar(bx, bz) && !punchedAt(bx, bz) });
    blk.position.set(bx, 0, bz); blk.rotation.y = br; scene.add(blk);
  }

  // the remaining unnamed blocks whose outline is a clean rectangle (OBB fill 1.00): each
  // becomes a banded block on its own footprint, so the generic treatment is left only on
  // the concave outlines that need splitting into wings first
  const rectBlocks = [
    [-488.8, 110.5, 35.8, 31.4, -2.938], [94.1, -492.9, 41.6, 26.4, 0.340],
    [2.8, -388.1, 49.8, 16.1, -1.712], [-949.0, -39.2, 39.7, 19.5, 0.249],
    [-362.5, -495.4, 41.1, 17.3, 0.178], [54.2, -381.7, 54.5, 12.7, 1.423],
    [135.3, -482.2, 61.4, 11.2, 0.365], [-998.1, -27.9, 36.2, 17.0, 0.243],
    [-437.0, -483.8, 24.7, 24.1, 1.775],
    [-1039.9, -244.5, 25.3, 23.1, 0.247], [-691.9, -418.1, 24.6, 23.1, 0.292],
    [-272.3, -513.5, 28.7, 19.6, 0.274],
    [-881.9, -205.9, 29.4, 23.2, 0.226], [-99.3, -608.2, 42.9, 12.4, -2.852],
    [-417.9, -524.2, 33.5, 14.5, 0.182], [-1141.7, -75.5, 24.0, 21.8, -2.766],
    [-774.5, -393.2, 41.6, 10.2, 0.313], [-406.5, 101.1, 33.3, 12.3, -2.882],
    [-79.1, -441.4, 21.0, 17.5, -1.281],
    [76.2, -585.0, 34.7, 9.6, 0.125], [-69.9, -413.7, 27.4, 12.0, -2.868],
    [41.6, -540.6, 30.1, 10.1, -2.998], [13.3, -492.3, 30.1, 8.3, 0.154],
    [-22.7, -449.4, 31.1, 7.6, -2.983], [-315.3, -501.6, 23.5, 10.3, 1.834],
  ];
  for (const [bx, bz, bw, bd, br] of rectBlocks) {
    const blk = bandBlock({ w: bw, d: bd, floors: 3, groundH: 4.6, floorH: 3.2,
      stone: wingStone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      punched: punchedAt(bx, bz), farBand: isFar(bx, bz) && !punchedAt(bx, bz) });
    blk.position.set(bx, 0, bz); blk.rotation.y = br; scene.add(blk);
  }

  // The avenue behind the gate is the emptiest stretch in the frame: OSM puts nothing
  // within 90 m of the centreline between the gate and the far blocks, so past the arch the
  // driver sees lawn, a low perimeter wall and sky. Two faculty-scale blocks on each side
  // give the corridor a skyline, and the near two get real punched openings because they
  // sit 40-80 m from the seat, where the reveal is the only thing that stops a wall reading
  // flat.
  // positions chosen against the real road network: behind the gate is a junction where
  // several roads radiate, and the only free ground inside the narrow portrait cone is on
  // the right of the avenue between 150 and 210 m out. Two blocks there close the vista
  // without standing on a road.
  const gateBlocks = [
    [14.0, -150.0, 30.0, 20.0, 0.06, true],
    [22.0, -196.0, 30.0, 20.0, -0.04, true],
  ];
  for (const [bx, bz, bw, bd, br, pun] of gateBlocks) {
    const blk = bandBlock({ w: bw, d: bd, floors: 3, groundH: 4.6, floorH: 3.2,
      stone: wingStone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      punched: pun });
    blk.position.set(bx, 0, bz); blk.rotation.y = br; scene.add(blk);
  }

  // ---- the near hall that gives the first frame its scale -------------------
  // The frame a player sees on load is the approach to the gate, and it was road, palms and
  // a blank boundary wall: nothing close enough to tell them how big the gate is. One
  // three-floor hall on the west of the approach, 25 m from the camera, does that, and the
  // sun comes from the west, so it throws a long shadow across the road in front of the car.
  let approachFoot = null;
  {
    const AX = -36, AZ = 10;
    const blk = bandBlock({ w: 18, d: 14, floors: 2, groundH: 4.8, floorH: 3.5,
      stone: wingStone, glass: glassM, trim: trimM, base: baseM, roof: trimM,
      spandrel: brickM, punched: true, uvM: 3.6 });
    blk.position.set(AX, 0, AZ); blk.rotation.y = 0.06; scene.add(blk);
    approachFoot = [[AX - 9, AZ - 7], [AX + 9, AZ - 7], [AX + 9, AZ + 7], [AX - 9, AZ + 7]];
  }

  // (179,-353) is not a building: 69 points, OBB fill 0.14, a 131 x 213 m oval with one
  // long straight side. It is the university athletics track, and the generic builder was
  // raising an 11 m banded wall along it. Laid flat instead: a track ring plus a grass infield.
  {
    const cx = 170, cz = -355;
    const ringGeo = new THREE.RingGeometry(0.78, 1.0, 64, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const track = new THREE.Mesh(ringGeo, new THREE.MeshStandardMaterial({ color: 0x9c4f3e, roughness: 0.95 }));
    track.scale.set(55, 1, 107);
    track.rotation.y = 0.1673;
    track.position.set(cx, 0.155, cz);
    track.receiveShadow = true;
    scene.add(track);
    const fieldGeo = new THREE.CircleGeometry(0.78, 64);
    fieldGeo.rotateX(-Math.PI / 2);
    const field = new THREE.Mesh(fieldGeo, new THREE.MeshStandardMaterial({ color: 0x4f7f45, roughness: 1 }));
    field.scale.set(55, 1, 107);
    field.rotation.y = 0.1673;
    field.position.set(cx, 0.145, cz);
    field.receiveShadow = true;
    scene.add(field);
  }

  // the last tier: unnamed blocks of 1200-1800 m2, each one bar on its outline's
  // min-area rectangle (two where the outline is concave)
  const wingBlocks2 = [
    [76.9, -27.8, 73.6, 13.5, 0.262], [87.3, -40.0, 73.6, 13.5, 0.262],
    [-500.0, -463.5, 67.0, 17.6, 0.216], [-653.0, -176.8, 29.1, 44.9, 1.819],
    [-439.7, -172.1, 49.7, 29.7, 0.269], [-637.5, -116.9, 31.2, 45.7, 1.822],
    [-457.9, -229.3, 53.2, 29.5, 0.251], [88.9, -366.8, 103.2, 14.9, 1.420],
    [-594.1, 135.8, 32.2, 38.4, 0.206], [-771.9, -31.4, 53.1, 26.7, 0.227],
  ];
  for (const [bx, bz, bw, bd, br] of wingBlocks2) {
    const blk = bandBlock({ w: bw, d: bd, floors: 3, groundH: 4.4, floorH: 3.1,
      stone: wingStone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM });
    blk.position.set(bx, 0, bz); blk.rotation.y = br; scene.add(blk);
  }

  // Street frontage on the avenue itself, 100-250 m past the gate. OSM leaves this stretch
  // open - the campus service roads run parallel about 25 m back, so there is no clear
  // pocket for an OSM footprint to sit on - and the car drove a corridor of lawn and palms
  // with every faculty block set well back. These bars stand on the pavement edge, one
  // every 32 m, so the avenue has walls on both sides the whole way down. Three floors,
  // the same as the neighbours, and real punched openings because the car passes them.
  const streetFoots = [];
  const frontStone = new THREE.MeshStandardMaterial({ color: 0xd8cfba, roughness: 0.92 });
  const frontStone2 = new THREE.MeshStandardMaterial({ color: 0xc6bda6, roughness: 0.92 });
  const streetBars = [
    { x: -34, z: -96, w: 26, d: 12, stone: frontStone },
    { x: -34, z: -128, w: 26, d: 12, stone: frontStone2 },
    { x: -34, z: -160, w: 24, d: 12, stone: frontStone },
    { x: -34, z: -192, w: 26, d: 12, stone: frontStone2 },
    { x: -34, z: -222, w: 24, d: 12, stone: frontStone },
    { x: -34, z: -252, w: 26, d: 12, stone: frontStone2 },
    { x: 22, z: -88, w: 26, d: 16, stone: frontStone2 },
    // 34 m long, not 24: it has to reach the OSM block that starts at z -136, otherwise the
    // two leave a four-metre slit of lawn in the middle of the street wall at 20 m from the car
    { x: 26, z: -120, w: 34, d: 16, stone: frontStone },
    { x: 24, z: -248, w: 26, d: 16, stone: frontStone2 },
  ];
  // The bars are rotated a quarter turn, so their footprint is axis-aligned: w runs along z
  // and d across x. Their outlines go into the collision set below, otherwise the taxi
  // drives straight through the wall of the street it is supposed to be driving down.
  for (const sb of streetBars) {
    const blk = bandBlock({ w: sb.w, d: sb.d, floors: 3, groundH: 4.6, floorH: 3.2,
      stone: sb.stone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      farBand: isFar(sb.x, sb.z) });
    blk.position.set(sb.x, 0, sb.z); blk.rotation.y = Math.PI / 2; scene.add(blk);
    const hx = sb.d / 2, hz = sb.w / 2;
    streetFoots.push([[sb.x - hx, sb.z - hz], [sb.x + hx, sb.z - hz],
                      [sb.x + hx, sb.z + hz], [sb.x - hx, sb.z + hz]]);
  }

  // two more compounds: OSM has them as single concave outlines (7044 m2 at -1012,11 and
  // 3449 m2 at 396,-142), so each is built as bars laid inside its min-area rectangle.
  const cmpStone = new THREE.MeshStandardMaterial({ color: 0xd6cdb8, roughness: 0.92 });
  const cmpStone2 = new THREE.MeshStandardMaterial({ color: 0xcac0aa, roughness: 0.92 });
  const compoundBars = [
    { x: -1064.5, z: 8.1, w: 80, d: 26, rot: 0.222, stone: cmpStone },
    { x: -963.1, z: -14.7, w: 80, d: 26, rot: 0.222, stone: cmpStone2 },
    { x: -1006.3, z: 29.9, w: 100, d: 24, rot: 0.222, stone: cmpStone },
    { x: 380.2, z: -156.3, w: 46, d: 26, rot: 0.215, stone: cmpStone2 },
    { x: 433.4, z: -137.1, w: 46, d: 26, rot: 0.215, stone: cmpStone },
  ];
  for (const cb of compoundBars) {
    const blk = bandBlock({ w: cb.w, d: cb.d, floors: 3, groundH: 4.6, floorH: 3.2,
      stone: cb.stone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      farBand: isFar(cb.x, cb.z) });
    blk.position.set(cb.x, 0, cb.z); blk.rotation.y = cb.rot; scene.add(blk);
  }

  // the administration compound: OSM has it as one 9886 m2 concave ring, so it is built as
  // four bars that hug the ring's edges - two parallel wings, a link between them, and the
  // south wing. 4 floors so it stands above the 3-floor teaching blocks around it.
  const adminStone = new THREE.MeshStandardMaterial({ color: 0xbca684, roughness: 0.9 });
  const adminBars = [
    { x: -254.1, z: -240.2, w: 56, d: 26, rot: 1.107 },
    { x: -291.0, z: -259.0, w: 30, d: 26, rot: 1.095 },
    { x: -272.5, z: -249.6, w: 34, d: 16, rot: 2.678 },
    { x: -238.0, z: -296.0, w: 46, d: 22, rot: -0.483 },
  ];
  for (const ab of adminBars) {
    const blk = bandBlock({ w: ab.w, d: ab.d, floors: 4, groundH: 5.0, floorH: 3.4,
      stone: adminStone, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      farBand: isFar(ab.x, ab.z) });
    blk.position.set(ab.x, 0, ab.z); blk.rotation.y = ab.rot; scene.add(blk);
  }

  // The compound carried no name: its four bars face each other across a courtyard, so no
  // wall of it looks at a road. This board stands on the south edge facing the service road
  // that runs past the compound at x -255, and the driver reads it head on from the south.
  {
    const sign = new THREE.Group();
    const board = namePlateMesh('المبنى الإداري', 9.6, 1.2);
    board.position.y = 7.0;
    sign.add(board);
    const postG = new THREE.BoxGeometry(0.42, 7.0, 0.42);
    for (const sx of [-4.3, 4.3]) {
      const post = new THREE.Mesh(postG, trimM);
      post.position.set(sx, 3.5, -0.12);
      post.castShadow = true;
      sign.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.24, 0.3), trimM);
    rail.position.y = 7.66; rail.castShadow = true;
    sign.add(rail);
    sign.position.set(-240, 0, -312);
    sign.rotation.y = Math.PI;
    scene.add(sign);
  }

  let towerFoot = null;
  // ---- far campus ---------------------------------------------------------
  // From the driver's seat mid-avenue the road ran to a pale vanishing point: the blocks
  // at the north end of the axis are three floors, so at 250 m they are a smudge on the
  // horizon and nothing closes the view. A water tower stands on the axis beyond the end
  // of the avenue, tall enough to read from the gate, and two six-floor blocks flank it
  // so the skyline behind the front rank has layers instead of one low line.
  const stoneFar = new THREE.MeshStandardMaterial({ color: 0x9d8460, roughness: 0.93, map: stoneTex(5, 3) });
  const stoneFar2 = new THREE.MeshStandardMaterial({ color: 0x947c58, roughness: 0.93, map: stoneTex(5, 3) });
  const farTall = [
    { x: -38, z: -498, w: 30, d: 22, rot: 0.06, mat: stoneFar },
    { x: 48, z: -498, w: 30, d: 22, rot: -0.05, mat: stoneFar2 },
  ];
  for (const fb of farTall) {
    const blk = bandBlock({ w: fb.w, d: fb.d, floors: 7, groundH: 5.0, floorH: 3.3,
      stone: fb.mat, glass: glassM, trim: trimM, base: baseM, roof: trimM, spandrel: brickM,
      farBand: true });
    blk.position.set(fb.x, 0, fb.z);
    blk.rotation.y = fb.rot;
    scene.add(blk);
  }

  // the water tower: a tapered concrete shaft, a riveted steel tank and its cone roof,
  // with a railed walkway round the tank. Everything modelled, nothing textured on.
  {
    const TOWER = { x: AVENUE_X, z: -470, h: 26, r: 6.2 };
    const conc = new THREE.MeshStandardMaterial({ color: 0xcbc3b0, roughness: 0.95 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa2a6, roughness: 0.62, metalness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x5d6468, roughness: 0.8 });
    const parts = [];
    const shaft = new THREE.CylinderGeometry(2.0, 2.9, TOWER.h, 14);
    shaft.translate(0, TOWER.h / 2, 0); parts.push([shaft, conc]);
    // base plinth, so the shaft does not meet the lawn on a point
    const plinth = new THREE.CylinderGeometry(3.5, 3.9, 1.1, 14);
    plinth.translate(0, 0.55, 0); parts.push([plinth, conc]);
    // tank
    const tank = new THREE.CylinderGeometry(TOWER.r, TOWER.r, 7.6, 18);
    tank.translate(0, TOWER.h + 3.8, 0); parts.push([tank, steel]);
    // a darker band round the tank so it is not one flat drum
    const band = new THREE.CylinderGeometry(TOWER.r + 0.06, TOWER.r + 0.06, 0.9, 18);
    band.translate(0, TOWER.h + 3.8, 0); parts.push([band, dark]);
    // cone roof with a small vent on top
    const roof = new THREE.ConeGeometry(TOWER.r + 0.35, 2.9, 18);
    roof.translate(0, TOWER.h + 7.6 + 1.45, 0); parts.push([roof, steel]);
    const vent = new THREE.CylinderGeometry(0.55, 0.55, 1.1, 10);
    vent.translate(0, TOWER.h + 7.6 + 3.2, 0); parts.push([vent, dark]);
    // railing: a thin ring on posts round the tank top
    const rail = new THREE.TorusGeometry(TOWER.r + 0.3, 0.07, 5, 26);
    rail.rotateX(Math.PI / 2);
    rail.translate(0, TOWER.h + 7.9, 0); parts.push([rail, dark]);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const post = new THREE.CylinderGeometry(0.06, 0.06, 1.1, 5);
      post.translate(Math.cos(a) * (TOWER.r + 0.3), TOWER.h + 7.4, Math.sin(a) * (TOWER.r + 0.3));
      parts.push([post, dark]);
    }
    for (const [g, m] of parts) {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(TOWER.x, 0, TOWER.z);
      mesh.castShadow = true; mesh.receiveShadow = true;
      scene.add(mesh);
    }
    window.__tower = TOWER;
    towerFoot = [[TOWER.x - 3.6, TOWER.z - 3.6], [TOWER.x + 3.6, TOWER.z - 3.6],
                 [TOWER.x + 3.6, TOWER.z + 3.6], [TOWER.x - 3.6, TOWER.z + 3.6]];
  }

  // ---- the clock tower behind the gate --------------------------------------
  // Past the arch the frame ran to a pale horizon. The campus blocks are three floors
  // (11-16 m), the avenue palms are 8-11 m, and the next thing taller than either is the
  // water tower at -470, which is 400 m from the seat and reads as a smudge. So the middle
  // of the frame was empty sky. One modelled clock tower on an admin hall at 226 m closes
  // the vista on the axis, and it is boxes, cylinders and a half sphere - nothing painted
  // on a wall.
  let landmarkFoot = null;
  {
    const LX = -44, LZ = -292;
    const landStone = new THREE.MeshStandardMaterial({ color: 0xa58d68, roughness: 0.94, map: stoneTex(4, 3) });
    // the shaft is 7 m wide and 33 tall: the hall's 4x3 tile stretches into vertical streaks
    // on it and reads as wood grain up close, so it gets its own tile that keeps the course
    // square on a tall box
    const shaftStone = new THREE.MeshStandardMaterial({ color: 0xa58d68, roughness: 0.94, map: stoneTex(2, 9) });
    const landLight = new THREE.MeshStandardMaterial({ color: 0xbcac88, roughness: 0.92, map: stoneTex(4, 3) });
    const landTrim = new THREE.MeshStandardMaterial({ color: 0xe0d7bd, roughness: 0.9 });
    const landDark = new THREE.MeshStandardMaterial({ color: 0x33352f, roughness: 0.85 });
    const clockFace = new THREE.MeshStandardMaterial({ color: 0xf3ecd8, roughness: 0.8 });
    const hall = bandBlock({ w: 26, d: 18, floors: 3, groundH: 5.2, floorH: 3.6,
      stone: landStone, glass: glassM, trim: landTrim, base: baseM, roof: landTrim,
      spandrel: brickM, punched: true });
    hall.position.set(LX, 0, LZ); hall.rotation.y = 0.04; scene.add(hall);

    // the tower stands on the avenue corner of the hall, so it reads from the road and not
    // from behind the building
    const TX = LX + 9.5, TZ = LZ + 6.0;
    const TW = 7.4, H = 33;   // raised 6 m: the clock stage has to clear the palm line
    const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.set(TX, y, TZ); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    add(new THREE.BoxGeometry(TW, H, TW), shaftStone, H / 2);
    add(new THREE.BoxGeometry(TW + 1.9, 1.9, TW + 1.9), landTrim, 0.95);      // plinth
    add(new THREE.BoxGeometry(TW + 0.8, 0.6, TW + 0.8), landTrim, H * 0.44);   // string course
    add(new THREE.BoxGeometry(TW + 0.8, 0.6, TW + 0.8), landTrim, H * 0.72);
    // clock stage: a wider box, one face on each side
    const CH = H + 2.9;
    add(new THREE.BoxGeometry(TW + 1.5, 6.0, TW + 1.5), landLight, CH);
    add(new THREE.BoxGeometry(TW + 2.5, 0.8, TW + 2.5), landTrim, CH + 3.4);   // cornice
    // the clock itself: a pale disc, a dark rim, and two hands, on all four sides
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      const g = new THREE.Group();
      g.position.set(TX, CH, TZ);
      g.rotation.y = a;
      const out = (TW + 1.5) / 2;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(2.15, 30), clockFace);
      disc.position.z = out + 0.05; g.add(disc);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.15, 6, 32), landDark);
      rim.position.z = out + 0.09; g.add(rim);
      const hand = (len, wid, ang) => {
        const geo = new THREE.BoxGeometry(wid, len, 0.12);
        geo.translate(0, len / 2 - 0.12, 0);
        const m = new THREE.Mesh(geo, landDark);
        m.position.z = out + 0.14; m.rotation.z = ang; g.add(m);
      };
      hand(1.15, 0.24, -0.9);    // hour hand
      hand(1.75, 0.16, 1.15);    // minute hand
      scene.add(g);
    }
    // drum, dome and finial: the tower has to end in a shape, not a flat top
    add(new THREE.CylinderGeometry(TW * 0.44, TW * 0.5, 1.6, 18), landTrim, CH + 4.6);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(TW * 0.47, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), landLight);
    dome.position.set(TX, CH + 5.3, TZ); dome.castShadow = true; dome.receiveShadow = true; scene.add(dome);
    add(new THREE.CylinderGeometry(0.16, 0.16, 2.4, 8), landDark, CH + 5.3 + TW * 0.47 + 1.0);
    add(new THREE.SphereGeometry(0.34, 10, 8), landTrim, CH + 5.3 + TW * 0.47 + 2.2);
    window.__landmark = { x: TX, z: TZ, h: CH + 5.3 + TW * 0.47 + 2.4 };
    landmarkFoot = [[LX - 13, LZ - 9], [LX + 13, LZ - 9], [LX + 13, LZ + 9], [LX - 13, LZ + 9]];
    // the skyline behind the tower was one low line: the far blocks are 25 m and the water
    // tower 31, all 400 m out. Two six-floor halls at 370 m put a middle layer on the
    // horizon, one on each side of the axis, so the eye reads depth instead of a cut-out.
    const farLayer = [
      [-44.0, -430.0, 30.0, 20.0, 0.03],
      [34.0, -440.0, 30.0, 20.0, -0.02],
    ];
    for (const [bx, bz, bw, bd, br] of farLayer) {
      const blk = bandBlock({ w: bw, d: bd, floors: 6, groundH: 5.0, floorH: 3.5,
        stone: landLight, glass: glassM, trim: landTrim, base: baseM, roof: landTrim,
        spandrel: brickM, punched: false });
      blk.position.set(bx, 0, bz); blk.rotation.y = br; scene.add(blk);
    }

      // ---- the west corridor behind the tower ---------------------------------
    // The clock tower gives the axis one vertical, but on the west side of the avenue the
    // ground behind it was lawn all the way to the far blocks, so the frame read as a park
    // with one tower in it rather than a campus. Two four-floor halls on measured-clear
    // ground at 240 m and 310 m continue the corridor past the tower.
    const westHalls = [
      [-76.0, -284.0, 26.0, 18.0, 0.05],
      [-80.0, -370.0, 26.0, 18.0, -0.03],
    ];
    for (const [bx, bz, bw, bd, br] of westHalls) {
      const blk = bandBlock({ w: bw, d: bd, floors: 4, groundH: 5.0, floorH: 3.5,
        stone: landStone, glass: glassM, trim: landTrim, base: baseM, roof: landTrim,
        spandrel: brickM, punched: true });
      blk.position.set(bx, 0, bz); blk.rotation.y = br; scene.add(blk);
    }
  }

  const ramps = [
    { x: AVENUE_X, z: -150, w: 16, d: 10, rot: 0, h: 1.5 },
    { x: AVENUE_X, z: -310, w: 16, d: 10, rot: 0, h: 1.5 },
    { x: AVENUE_X, z: -100, w: 16, d: 10, rot: 0, h: 1.5 },
    { x: -420, z: -58, w: 11, d: 9, rot: 0.55, h: 1.4 },
  ];
  for (const r of ramps) scene.add(makeRamp(r));
  // painted speed bumps along the avenue
  const bumps = [
    { x: AVENUE_X, z: -70, w: 12, d: 1.7, rot: 0 },
    { x: AVENUE_X, z: -205, w: 12, d: 1.7, rot: 0 },
    { x: AVENUE_X, z: -430, w: 12, d: 1.7, rot: 0 },
  ];
  for (const b of bumps) scene.add(makeBump(b));
  window.__bumps = bumps;
  // Every block that was placed by hand - the faculties, the approach hall, the wings, the
  // compounds, the avenue frontage - reports its own footprint from bandBlock/facultyBlock,
  // so the collision test sees them exactly the way it sees the OSM outlines. Without this
  // the taxi drove straight through the engineering faculty.
  scene.updateMatrixWorld(true);
  const blockFoots = [];
  scene.traverse(o => {
    const b = o.userData && o.userData.block;
    if (!b || !Number.isFinite(b.w) || !Number.isFinite(b.d)) return;
    const hx = b.w / 2, hz = b.d / 2;
    blockFoots.push([[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => {
      const v = new THREE.Vector3(x, 0, z).applyMatrix4(o.matrixWorld);
      return [v.x, v.z];
    }));
  });
  const bpolys = data.buildings.map(b => b.p).filter(p => p && p.length > 2);
  for (const f of streetFoots) bpolys.push(f);
  for (const f of blockFoots) bpolys.push(f);
  if (towerFoot) bpolys.push(towerFoot);
  if (landmarkFoot) bpolys.push(landmarkFoot);
  if (approachFoot) bpolys.push(approachFoot);
  street = buildStreet(scene, data);
  // fold every static mesh into one geometry per material per cell, before the moving
  // things are added: the campus is ~1200 small meshes and the draw calls were the cost
  const batch = batchStatic(scene);
  window.__batch = batch;
  traffic = buildTraffic(scene, { z: 40, from: -290, to: 290 });
  parked = buildParkedCars(scene, { x: AVENUE_X });
  const gateBoxes = GATE_BOXES.map(b => [b[0] + AVENUE_X, b[1], b[2] + AVENUE_X, b[3]]);
  const streetBoxes = (street.footprints || []).concat(parked.boxes, gateBoxes);
  window.__streetBoxes = streetBoxes;
  const wallSegs = (scene.userData && scene.userData.wallSegs) || [];
  // the security cars are solid bodies too: policePos (module scope, refreshed every frame
  // from the chase update) keeps the taxi from being driven through one, and a chaser that
  // reaches the taxi has to shove it rather than pass through it
  window.__bpolys = bpolys; window.__wallSegs = wallSegs;
  const blocked = (x, z) => {
    for (let i = 0; i < policePos.length; i++) {
      const p = policePos[i];
      const dx = x - p[0], dz = z - p[1];
      if (dx * dx + dz * dz < 4.4) return true;   // ~2.1 m, a car's half-width plus the taxi's
    }
    for (let i = 0; i < bpolys.length; i++) if (pointInPolyLocal(x, z, bpolys[i])) return true;
    for (let i = 0; i < wallSegs.length; i++) {
      const w = wallSegs[i];
      const dx = w[2] - w[0], dz = w[3] - w[1];
      const l2 = dx * dx + dz * dz || 1;
      let t = ((x - w[0]) * dx + (z - w[1]) * dz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = w[0] + dx * t - x, pz = w[1] + dz * t - z;
      if (px * px + pz * pz < w[4] * w[4]) return true;
    }
    for (let i = 0; i < streetBoxes.length; i++) {
      const b = streetBoxes[i];
      if (x > b[0] - 0.6 && x < b[2] + 0.6 && z > b[1] - 0.6 && z < b[3] + 0.6) return true;
    }
    const mv = parked.movingBoxes;
    for (let i = 0; i < mv.length; i++) {
      const b = mv[i];
      if (x > b[0] - 0.6 && x < b[2] + 0.6 && z > b[1] - 0.6 && z < b[3] + 0.6) return true;
    }
    return false;
  };
  blockedFn = blocked;
  carRef = buildCar(scene, { ramps, bumps, blocked, start: [AVENUE_X, 30] });
  // nitro flame: two short additive cones under the rear bumper, so the boost is visible
  // from the chase camera and not only in the speed readout
  {
    const flameMat = new THREE.MeshBasicMaterial({ color: 0x6fd0ff, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false });
    const flameCore = new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false });
    nitroFlames = new THREE.Group();
    for (const s of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.9, 8, 1, true), flameMat);
      f.rotation.x = Math.PI / 2;
      f.position.set(s * 0.33, 0.5, 2.75);
      nitroFlames.add(f);
      // a short white core so the flame still reads when the chase camera is 12 m back
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.9, 8, 1, true), flameCore);
      core.rotation.x = Math.PI / 2;
      core.position.set(s * 0.33, 0.5, 2.25);
      nitroFlames.add(core);
    }
    nitroFlames.visible = false;
    carRef.car.add(nitroFlames);
  }
  chase = createChase(scene, data.roads, { start: [AVENUE_X, 30], campus: data.campus, buildings: data.buildings });
  people = createPeople(scene, { campus: data.campus, buildings: data.buildings, walks: walkNet, count: 56, focus: [AVENUE_X, 30],
    extra: [[-150, 62.4, 150, 67.6], [54, 40.4, 208, 45.6], [-24, 45, -8, 66]] });
  window.__people = people;
  document.getElementById('load').classList.add('hide');
  animate();
  window.__ready = true;
}

// ---- minimap + money ----
const mapCanvas = document.getElementById('map');
const mctx = mapCanvas.getContext('2d');
const moneyEl = document.getElementById('money');
let money = 0;
window.__game = { get money() { return money; }, add(n) { money += n; moneyEl.textContent = '$' + money; } };
const MAP_RANGE = 240;
function drawMap(px, pz, heading, info) {
  const W = mapCanvas.width, R = W / 2, s = R / MAP_RANGE;
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.clearRect(0, 0, W, W);
  mctx.save();
  mctx.beginPath(); mctx.arc(R, R, R - 2, 0, 7); mctx.clip();
  mctx.fillStyle = '#20261f'; mctx.fillRect(0, 0, W, W);
  mctx.translate(R, R); mctx.rotate(heading);
  mctx.strokeStyle = '#5a6068'; mctx.lineCap = 'round';
  for (const r of window.__roads || []) {
    mctx.lineWidth = Math.max(1.5, r.w * s);
    mctx.beginPath();
    for (let i = 0; i < r.p.length; i++) {
      const x = (r.p[i][0] - px) * s, z = (r.p[i][1] - pz) * s;
      i ? mctx.lineTo(x, z) : mctx.moveTo(x, z);
    }
    mctx.stroke();
  }
  mctx.fillStyle = '#8d8471';
  for (const b of window.__buildings || []) {
    mctx.beginPath();
    for (let i = 0; i < b.p.length; i++) {
      const x = (b.p[i][0] - px) * s, z = (b.p[i][1] - pz) * s;
      i ? mctx.lineTo(x, z) : mctx.moveTo(x, z);
    }
    mctx.closePath(); mctx.fill();
  }
  if (info && info.marker) {
    const mx = (info.marker[0] - px) * s, mz = (info.marker[1] - pz) * s;
    mctx.fillStyle = '#35e07a';
    mctx.beginPath(); mctx.arc(mx, mz, 7, 0, 7); mctx.fill();
  }
  if (info && info.cars) {
    mctx.fillStyle = '#ff3b52';
    for (const [cx, cz] of info.cars) {
      mctx.beginPath(); mctx.arc((cx - px) * s, (cz - pz) * s, 5, 0, 7); mctx.fill();
    }
  }
  mctx.restore();
  mctx.save(); mctx.translate(R, R);
  mctx.fillStyle = '#f2c53d';
  mctx.beginPath(); mctx.moveTo(0, -9); mctx.lineTo(7, 7); mctx.lineTo(0, 3); mctx.lineTo(-7, 7); mctx.closePath(); mctx.fill();
  mctx.restore();
}

const clock = new THREE.Clock();
let frame = 0;
const camPos = new THREE.Vector3(0, 3.8, 44);
// ---------------------------------------------------------------------------
// camera occlusion
//
// A palm crown or a tree canopy between the taxi and the lens used to swallow a third of
// a phone screen, and the player drives under those on the avenue within seconds. The lens
// is pulled in along the line of sight until the way is clear, and eases back out when it
// is. Every tree and palm is registered by world.js as a cylinder (x, z, canopy radius,
// crown height), which is far cheaper than raycasting the instanced meshes every frame.
const camOut = new THREE.Vector3();
const OCCL_MIN = 4.6;   // close enough to clear a crown, far enough to keep the taxi in frame
let occlDist = Infinity;   // distance the lens may sit at, along the line of sight
function occludeCam(pos, st, dt) {
  const dx = pos.x - st.x, dz = pos.z - st.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  let need = len, crownHit = false;
  const occ = window.__occluders;
  if (occ && pos.y < 13) {
    for (let i = 0; i < occ.length; i++) {
      const o = occ[i];
      const rx = o[0] - st.x, rz = o[1] - st.z;
      // at lens height a palm is a thin trunk; only above the crown base is it the wide
      // canopy, and the two need different radii or the camera stops a metre from a trunk
      const r = pos.y > 5.0 ? o[2] : 0.7;
      if (rx * rx + rz * rz > (len + r) * (len + r)) continue;
      const t = rx * ux + rz * uz;
      if (t < 1.2 || t > len + r) continue;
      const px = rx - ux * t, pz = rz - uz * t;
      if (px * px + pz * pz > r * r) continue;
      if (pos.y > o[3] + 1) continue;          // lens is above this crown
      const lim = Math.max(OCCL_MIN, t - r - 1.3);
      if (lim < need) { need = lim; if (r > 1) crownHit = true; }
    }
  }
  // snap in, ease out: a late pull-in shows the inside of a canopy for a frame
  if (need < occlDist) occlDist = need;
  else occlDist += (need - occlDist) * Math.min(1, dt * 2.5);
  if (!(occlDist <= len)) occlDist = len;      // never further out than the chase distance
  const k = Math.max(0, Math.min(1, occlDist / len));
  // a crown overhead is cleared by dipping under it rather than by pulling in further:
  // the crowns start about five metres up, so the lens drops below them and keeps the car
  let y = pos.y - (1 - k) * 1.0;
  if (crownHit) y = Math.min(y, 4.4);
  camOut.set(st.x + dx * k, y, st.z + dz * k);
  // the pull-in can leave the lens standing right beside a trunk, which fills half the
  // screen with bark; slide it out of the trunk's cylinder instead of sitting in it
  if (occ) {
    for (let i = 0; i < occ.length; i++) {
      const o = occ[i];
      const ox = camOut.x - o[0], oz = camOut.z - o[2];
      const d2 = Math.hypot(ox, oz);
      const clear = 2.1;
      if (d2 > 0.05 && d2 < clear) {
        camOut.x += (ox / d2) * (clear - d2);
        camOut.z += (oz / d2) * (clear - d2);
      }
    }
  }
  return camOut;
}
const lookAt = new THREE.Vector3(0, 1.5, 20);

// a soft round sprite for the point pools: without a map every particle is a hard
// square, which reads as paper scraps rather than dust or smoke
const softDot = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.72)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
})();

// impact sparks and breakdown smoke, two small recycled point pools
function makePool(n, color, size, grav) {
  const pos = new Float32Array(n * 3).fill(-9999);
  const vel = new Float32Array(n * 3);
  const life = new Float32Array(n);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color, size, map: softDot, transparent: true, opacity: 0,
    depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return { n, pos, vel, life, geo, mat, head: 0, grav, base: 0.92 };
}
const sparks = makePool(80, 0xffc06a, 0.30, -16);
const smokePuff = makePool(70, 0x9c9c9c, 0.85, 1.3);
smokePuff.base = 0.5;
const dustPuff = makePool(90, 0xd8c49c, 1.15, 1.1);
dustPuff.base = 0.38;
let dustAcc = 0, offRoad = false, roadSegs = null;
// how far the car is from the nearest kerb: negative means on the tarmac
function offRoadDist(x, z) {
  let best = Infinity;
  for (const s of roadSegs) {
    const [x1, z1, x2, z2, hw] = s;
    const vx = x2 - x1, vz = z2 - z1;
    const L2 = vx * vx + vz * vz;
    let u = L2 > 1e-6 ? ((x - x1) * vx + (z - z1) * vz) / L2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const d = Math.hypot(x1 + vx * u - x, z1 + vz * u - z) - hw;
    if (d < best) best = d;
  }
  return best;
}
// skid marks: a ring buffer of dark quads dropped under the rear wheels when the taxi is
// turning hard on tarmac. They cost one draw call and give the chase camera the line the
// car just took, which is the cheapest way to make a corner feel fast.
const SKID_N = 220;
const skidGeo = new THREE.PlaneGeometry(0.32, 1.05);
skidGeo.rotateX(-Math.PI / 2);
const skidMesh = new THREE.InstancedMesh(skidGeo,
  new THREE.MeshBasicMaterial({ color: 0x121209, transparent: true, opacity: 0.5, depthWrite: false }), SKID_N);
skidMesh.frustumCulled = false;
skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
{
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < SKID_N; i++) skidMesh.setMatrixAt(i, zero);
  skidMesh.instanceMatrix.needsUpdate = true;
}
scene.add(skidMesh);
let skidHead = 0, skidAcc = 0;
const _skidM = new THREE.Matrix4(), _skidQ = new THREE.Quaternion(),
  _skidP = new THREE.Vector3(), _skidS = new THREE.Vector3(1, 1, 1),
  _skidAxis = new THREE.Vector3(0, 1, 0);

let lastHit = false, smokeAcc = 0, lastPlayer = null, lastLevel = 0, winShown = false;
function emit(pool, x, y, z, count, spread, up) {
  for (let k = 0; k < count; k++) {
    const i = pool.head = (pool.head + 1) % pool.n;
    pool.pos[i * 3] = x + (Math.random() - 0.5) * 0.7;
    pool.pos[i * 3 + 1] = y + Math.random() * 0.4;
    pool.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.7;
    pool.vel[i * 3] = (Math.random() - 0.5) * spread;
    pool.vel[i * 3 + 1] = up * (0.4 + Math.random());
    pool.vel[i * 3 + 2] = (Math.random() - 0.5) * spread;
    pool.life[i] = 0.45 + Math.random() * 0.55;
  }
}
function stepPool(pool, dt) {
  let live = 0;
  for (let i = 0; i < pool.n; i++) {
    if (pool.life[i] <= 0) continue;
    pool.life[i] -= dt;
    if (pool.life[i] <= 0) { pool.pos[i * 3 + 1] = -9999; continue; }
    live++;
    pool.vel[i * 3 + 1] += pool.grav * dt;
    pool.pos[i * 3] += pool.vel[i * 3] * dt;
    pool.pos[i * 3 + 1] += pool.vel[i * 3 + 1] * dt;
    pool.pos[i * 3 + 2] += pool.vel[i * 3 + 2] * dt;
  }
  pool.geo.attributes.position.needsUpdate = true;
  pool.mat.opacity = live ? pool.base : 0;
}

const qs = new URLSearchParams(location.search);
const freeCam = qs.get('cam') ? qs.get('cam').split(',').map(Number) : null;
window.__freeCam = freeCam;
const backCam = qs.get('back') === '1';
const TSCALE = +(qs.get('ts') || 1);
let qAcc = 0, qN = 0, qCooldown = 3;

let hintT = 8;   // seconds of the opening hint

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05) * TSCALE;
  if (hintT > 0) hintT -= dt;
  window.__simT = (window.__simT || 0) + dt;
  // frame-time governor: drop detail if the phone cannot hold ~45 fps, creep back up when it can
  {
    const raw = dt / TSCALE;
    qAcc += raw; qN++;
    if (qAcc > 0.6) {
      const fps = qN / qAcc;
      window.__fps = +fps.toFixed(1);
      if (!qForce) {
        if (fps < 34 && qLevel < QUALITY.length - 1 && (qCooldown -= qAcc) <= 0) {
          qLevel++; qCooldown = 4; applyQuality();
        } else if (fps > 57 && qLevel > 0 && (qCooldown -= qAcc) <= 0) {
          qLevel--; qCooldown = 8; applyQuality();
        }
      }
      qAcc = 0; qN = 0;
    }
  }
  if (parked) parked.update(dt, lastPlayer);
  const st = carRef.update(dt, input);
  lastPlayer = { x: st.x, z: st.z };
  window.__st = st; window.__scene = scene; window.__dmg = st.dmg;
  {
    const hx = Math.sin(st.heading), hz = -Math.cos(st.heading);
    // one burst per impact, rate-independent so it looks the same at any frame rate
    const hitNow = (st.impact || 0) > 0.22;
    if (hitNow && !lastHit) {
      emit(sparks, st.x + hx * 1.9, 0.6 + (st.y || 0), st.z + hz * 1.9, 9, 7, 2.4);
      smokeAcc += 4;
      audio.hit(st.impact || 0);
    }
    lastHit = hitNow;
    if (st.dmg > 0.5 || st.broken) {
      smokeAcc += dt * (st.broken ? 30 : 12);
      while (smokeAcc >= 1) {
        emit(smokePuff, st.x - hx * 1.9, 0.9 + (st.y || 0), st.z - hz * 1.9, 1, 1.1, 1.6);
        smokeAcc -= 1;
      }
    } else {
      smokeAcc = Math.min(smokeAcc, 0);
    }
    // off-road: the lawns throw up a pale dust cloud behind the wheels, which is
    // also the only cue that says "you are not on the road" without a pop-up
    if (!roadSegs && window.__roads) {
      roadSegs = [];
      for (const r of window.__roads) {
        for (let i = 0; i < r.p.length - 1; i++) {
          const [x1, z1] = r.p[i], [x2, z2] = r.p[i + 1];
          roadSegs.push([x1, z1, x2, z2, (r.w || 3) / 2]);
        }
      }
    }
    if (roadSegs && (frame & 3) === 0) offRoad = offRoadDist(st.x, st.z) > 0.7 || qs.get('dust') === '1';
    const spdAbs = Math.abs(st.speed || 0);
    if (offRoad && spdAbs > 4 && !st.air) {
      dustAcc += dt * Math.min(34, spdAbs * 1.5);
      while (dustAcc >= 1) {
        const side = Math.random() < 0.5 ? -1 : 1;
        emit(dustPuff, st.x - hx * 1.4 + hz * side * 0.9, 0.22 + (st.y || 0), st.z - hz * 1.4 - hx * side * 0.9, 1, 1.7, 1.0);
        dustAcc -= 1;
      }
    } else dustAcc = 0;
    // hard cornering on tarmac leaves two dark marks behind, and so does standing on the
    // brakes from speed: the wheels lock and the car leaves a straight pair of marks
    const hardBrake = input.brake && !input.gas && Math.abs(st.speed || 0) > 8;
    const hardTurn = Math.abs(st.steer || 0) > 0.55 && Math.abs(st.speed || 0) > 12;
    if (!offRoad && !st.air && (hardTurn || hardBrake)) {
      skidAcc += dt;
      if (skidAcc > 0.035) {
        skidAcc = 0;
        const shx = Math.sin(st.heading), shz = -Math.cos(st.heading);
        const srx = Math.cos(st.heading), srz = Math.sin(st.heading);
        _skidQ.setFromAxisAngle(_skidAxis, st.heading);
        for (const side of [-1, 1]) {
          _skidP.set(st.x - shx * 1.25 + srx * side * 0.72, 0.175, st.z - shz * 1.25 + srz * side * 0.72);
          _skidM.compose(_skidP, _skidQ, _skidS);
          skidMesh.setMatrixAt(skidHead, _skidM);
          skidHead = (skidHead + 1) % SKID_N;
        }
        skidMesh.instanceMatrix.needsUpdate = true;
      }
    } else skidAcc = 0;
    if ((st.land || 0) > 0.3) {
      emit(dustPuff, st.x, 0.2, st.z, 6, 3.2, 0.8);
      st.land = 0;
    }
    stepPool(sparks, dt); stepPool(smokePuff, dt); stepPool(dustPuff, dt);
    window.__parts = [sparks.life.filter(v => v > 0).length, smokePuff.life.filter(v => v > 0).length, +smokeAcc.toFixed(2), +dt.toFixed(3)];
    window.__offRoad = offRoad; window.__dust = dustPuff.life.filter(v => v > 0).length;
    window.__offRoadAt = offRoadDist;
  }
  // scenery keeps moving in the free camera too, so a still frame shows traffic and
  // pedestrians where they actually are rather than frozen at their start positions
  if (street) street.update(dt);
  if (traffic) { traffic.update(dt, st); window.__traffic = traffic; }
  if (freeCam) {
    camera.position.set(freeCam[0], freeCam[1], freeCam[2]);
    camera.lookAt(freeCam[3], freeCam[4], freeCam[5]);
    if ((frame++ & 1) === 0) drawMap(st.x, st.z, st.heading, null);
    renderer.render(scene, camera);
    return;
  }
  const fx = Math.sin(st.heading), fz = -Math.cos(st.heading);
  const camBack = backCam ? -1 : 1;
  // the chase camera sits close: on a phone the player has to read the car, the wheels and
  // the steering in the first second. Portrait used to pull the lens back to 15.5 m to fit
  // more road in a tall frame, which turned the taxi into a white speck; it now keeps the
  // same 8 m the landscape frame uses and leans on the vertical field of view instead
  const tall = window.innerHeight > window.innerWidth;
  const camDist = tall ? 8.2 : 7.4, camHigh = tall ? 3.8 : 3.6, camAim = tall ? 6.5 : 6;
  // in portrait the lens was so tall and so wide that the sky took the top 40% of the
  // screen and the campus started at the middle of it. Portrait now uses a narrower lens
  // and aims lower, which lifts the horizon up the frame and fills it with buildings and
  // trees instead of empty sky. Landscape is untouched.
  const aimY = tall ? 1.15 : 1.7;
  const tx = st.x - fx * camDist * camBack, tz = st.z - fz * camDist * camBack;
  const camY = (st.y || 0) * 0.5;
  const camWant = new THREE.Vector3(tx, camHigh + camY, tz);
  // a respawn or a reset puts the car hundreds of metres from where the lens was; easing
  // across that distance would fly the camera over the campus, so anything that far snaps
  camPos.lerp(camWant, camPos.distanceTo(camWant) > 40 ? 1 : Math.min(1, dt * 4));
  camera.position.copy(occludeCam(camPos, st, dt));
  // A chaser on the taxi's bumper sits between the lens and the player's car: the camera is
  // bound to the taxi, but the player ends up looking at the roof of a police car with their
  // own car hidden behind it, which reads as the camera following the wrong vehicle. Lift the
  // lens over the obstruction and pull it in a little so the taxi stays in view.
  if (policePos.length) {
    const ax = camera.position.x, az = camera.position.z;
    const vx = st.x - ax, vz = st.z - az;
    const L2 = vx * vx + vz * vz || 1;
    let block = 0;
    for (const c of policePos) {
      const t = ((c[0] - ax) * vx + (c[1] - az) * vz) / L2;
      if (t < 0.05 || t > 0.9) continue;
      const perp = Math.hypot(c[0] - (ax + vx * t), c[1] - (az + vz * t));
      if (perp < 2.8) block = Math.max(block, 1 - perp / 2.8);
    }
    if (block > 0) {
      camera.position.y += 2.1 * block;
      const dx = camera.position.x - st.x, dz = camera.position.z - st.z;
      const d = Math.hypot(dx, dz) || 1;
      const want = Math.max(3.4, d * (1 - 0.22 * block));
      camera.position.x = st.x + (dx / d) * want;
      camera.position.z = st.z + (dz / d) * want;
    }
  }
  lookAt.lerp(new THREE.Vector3(st.x + fx * camAim * camBack, aimY + (st.y || 0) * 0.25, st.z + fz * camAim * camBack), Math.min(1, dt * 6));
  camera.lookAt(lookAt);
  // the lens opens a little with speed: it reads as speed on a phone screen without
  // touching the handling, and it closes again the moment the car slows
  {
    const spd = Math.abs(st.speed || 0);
    const fovT = (tall ? 52 : 62) + Math.min(1, spd / 38) * 8;
    if (Math.abs(camera.fov - fovT) > 0.02) {
      camera.fov += (fovT - camera.fov) * Math.min(1, dt * 2.5);
      camera.updateProjectionMatrix();
    }
    if (st.boosting) camera.position.y += Math.sin(performance.now() * 0.045) * 0.035;
    if (nitroFlames) {
      nitroFlames.visible = !!st.boosting;
      if (st.boosting) {
        const fl = 0.85 + Math.random() * 0.35;
        nitroFlames.children.forEach((f, i) => { f.scale.set(1, i % 2 ? 1 : fl, 1); });
      }
    }
  }
  sun.target.position.set(st.x, 0, st.z);
  sun.position.set(st.x - 150, 105, st.z + 120);
  document.getElementById('speed').textContent = Math.round(Math.abs(st.speed) * 3.6);
  // the bar is the taxi's condition, not its damage: it starts full and drains as the car
  // takes hits. It used to be drawn from `dmg` upwards, so at spawn it was an empty track
  // under the words "حالة التاكسي", which reads as a broken taxi before the player has
  // touched anything. Colour is written only when the band changes.
  const dmgFill = document.getElementById('dmgFill');
  if (dmgFill) {
    const cond = 1 - Math.max(0, Math.min(1, st.dmg || 0));
    const band = cond > 0.66 ? '#3fbf6a' : cond > 0.33 ? '#ffc247' : '#ff3b30';
    dmgFill.style.width = Math.round(cond * 100) + '%';
    if (band !== lastCondBand) { dmgFill.style.background = band; lastCondBand = band; }
  }
  // the nitro ring: written only when the number changes by a percent, so the phone is not
  // re-parsing a gradient sixty times a second
  if (bnEl) {
    const nPct = Math.round(Math.max(0, Math.min(1, st.nitro == null ? 1 : st.nitro)) * 100);
    if (nPct !== lastNitro) {
      lastNitro = nPct;
      bnEl.style.setProperty('--n', nPct + '%');
      bnEl.classList.toggle('low', nPct < 18);
    }
  }
  let info = null;
  if (chase) {
    info = chase.update(dt, st, (x, z) => (blockedFn ? !blockedFn(x, z) : true));
    policePos.length = 0;
    if (info && info.cars) for (const c of info.cars) policePos.push(c);
    window.__chaseInfo = info; window.__st = st; window.__scene = scene;
    if (people) people.update(dt, [{ x: st.x, z: st.z }, ...info.cars.map(c => ({ x: c[0], z: c[1] }))]);
    if (info.marker) {
      const d = Math.hypot(info.marker[0] - st.x, info.marker[1] - st.z);
      distEl.textContent = performance.now() < rewardUntil ? rewardText
        : 'للهروب ' + Math.round(d) + ' م';
      // a compass chevron next to the distance: up is straight ahead, so the target
      // is readable even when it is behind the car and off the screen
      if (arrowEl) {
        let rel = Math.atan2(info.marker[0] - st.x, -(info.marker[1] - st.z)) - st.heading;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        arrowEl.style.transform = 'rotate(' + Math.round(rel * 57.2958) + 'deg)';
      }
    }
    // a security car on your bumper costs bodywork, not just distance
    // bodywork only pays when the chaser is actually touching the taxi. It used to start at
    // 4.8 m, which meant the car chewed the player's health from a car length away.
    if (info.state === 'chase' && info.contact) {
      st.dmg = Math.min(1, st.dmg + dt * 0.35);
      st.crash = Math.max(st.crash || 0, 0.55);
      st.impact = Math.max(st.impact || 0, 0.5);
    }
    // a new chase is a new level: say so, because otherwise the only sign that it got
    // harder is that you lose
    if (info.level !== lastLevel) {
      lastLevel = info.level;
      if (badgeEl) badgeEl.textContent = 'جامعة أسيوط · مستوى ' + info.level;
      if (info.level > 1) showLevel(info.level);
    }
    if (lvlEl) lvlEl.classList.toggle('show', performance.now() < lvlUntil);
    if (info.state !== lastState) {
      if (info.state === 'escaped') {
        st.dmg = Math.max(0, st.dmg - 0.35);
        audio.chime();
        window.__game.add(250 + info.level * 150);
        rewardUntil = performance.now() + 1600;
        rewardText = '+$' + (250 + info.level * 150);
        distEl.textContent = rewardText;
      }
      lastState = info.state;
    }
    if (info.state === 'finished' && !winShown) {
      winShown = true;
      const money = document.getElementById('money');
      document.getElementById('winMoney').textContent = money ? money.textContent : '';
      document.getElementById('win').classList.add('show');
      if (lvlEl) lvlEl.classList.remove('show');
      if (badgeEl) badgeEl.textContent = 'جامعة أسيوط · خلصت';
      audio.chime();
    }
    const caught = info.state === 'caught';
    caughtEl.classList.toggle('show', caught);
    // the first eight seconds say what the objective actually is, once: the green portal is
    // the way out. After that the line goes back to the standing objective, so it stays one
    // line and never turns into a tutorial.
    missionEl.textContent = caught ? 'تم القبض عليك'
      : (hintT > 0 ? 'اهرب من البوابة الخضرا'
        : (info.state === 'escaped' ? 'هربت! مطاردة أصعب' : 'اهرب من الأمن'));
  }
  let nearest = Infinity;
  if (info && info.cars) for (const c of info.cars) {
    const d = Math.hypot(c[0] - st.x, c[1] - st.z);
    if (d < nearest) nearest = d;
  }
  {
    const chasing = !!(info && info.state === 'chase' && isFinite(nearest));
    if (copLineEl) {
      copLineEl.classList.toggle('hide', !chasing);
      if (chasing) {
        copMEl.textContent = String(Math.round(nearest));
        copLineEl.classList.toggle('hot', nearest < 25);
      }
    }
    if (vigEl) vigEl.style.opacity = chasing ? String(Math.max(0, Math.min(0.9, (55 - nearest) / 42))) : '0';
  }
  audio.update({ speed: st.speed, boosting: st.boosting, nearest, state: info ? info.state : 'chase' });
  const cf = document.getElementById('crashFlash');
  if (cf) cf.classList.toggle('on', (st.crash || 0) > 0.25);
  if ((frame++ & 1) === 0) drawMap(st.x, st.z, st.heading, info);
  renderer.render(scene, camera);

}

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

start().catch(e => {
  document.getElementById('load').textContent = 'خطأ: ' + e.message;
  console.error(e && e.stack || e);
});
