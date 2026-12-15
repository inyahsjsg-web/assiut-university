import * as THREE from 'three';
import { loadTextures, TEX } from './tex.js';
import { buildWorld } from './world.js';
import { buildGate } from './gate.js';
import { buildCar } from './car.js';
import { facultyBlock } from './facade.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd6cdb8, 200, 1100);
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 4000);

const skyGeo = new THREE.SphereGeometry(2000, 32, 16);
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(0x4f8fd0) }, bot: { value: new THREE.Color(0xe9dcc2) } },
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 bot; void main(){ float h = normalize(vP).y; float t = clamp(h*1.7+0.12,0.0,1.0); gl_FragColor = vec4(mix(bot,top,t),1.0); }'
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

const hemi = new THREE.HemisphereLight(0xcfe0ff, 0xb39a74, 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d6, 2.5);
sun.position.set(-140, 170, 110);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
const sc = sun.shadow.camera;
sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 1; sc.far = 600;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(sun.target);

const input = { gas: false, brake: false, left: false, right: false };
function bind(id, key) {
  const el = document.getElementById(id);
  const on = e => { e.preventDefault(); input[key] = true; };
  const off = e => { e.preventDefault(); input[key] = false; };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
bind('bg', 'gas'); bind('bb', 'brake'); bind('bl', 'left'); bind('br', 'right');
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowUp' || e.key === 'w') input.gas = true;
  if (e.key === 'ArrowDown' || e.key === 's') input.brake = true;
  if (e.key === 'ArrowLeft' || e.key === 'a') input.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd') input.right = true;
});
window.addEventListener('keyup', e => {
  if (e.key === 'ArrowUp' || e.key === 'w') input.gas = false;
  if (e.key === 'ArrowDown' || e.key === 's') input.brake = false;
  if (e.key === 'ArrowLeft' || e.key === 'a') input.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd') input.right = false;
});

let carRef = null;

async function start() {
  await loadTextures();
  const data = await fetch('data/campus.json').then(r => r.json());
  data.roads.push({ t: 'main', w: 16, p: [[0, 46], [0, -420]] });
  data.roads.push({ t: 'street', w: 15, p: [[-280, 40], [280, 40]] });
  window.__roads = data.roads;
  window.__buildings = data.buildings;
  buildWorld(scene, data, TEX);
  buildGate(scene, TEX);
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfc4ae, roughness: 0.92 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x7f97a8, roughness: 0.15, metalness: 0.15, emissive: 0x1b2a34, emissiveIntensity: 0.6 });
  const trimM = new THREE.MeshStandardMaterial({ color: 0xe8dfcc, roughness: 0.9 });
  const baseM = new THREE.MeshStandardMaterial({ color: 0xa89d8b, roughness: 0.95 });
  const eng = facultyBlock({ w: 64, d: 22, floors: 4, stone, glass: glassM, trim: trimM, base: baseM, roof: trimM });
  eng.position.set(-381, 0, -83);
  eng.rotation.y = 0.05;
  scene.add(eng);
  carRef = buildCar(scene);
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
function drawMap(px, pz, heading) {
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
  mctx.restore();
  mctx.save(); mctx.translate(R, R);
  mctx.fillStyle = '#f2c53d';
  mctx.beginPath(); mctx.moveTo(0, -9); mctx.lineTo(7, 7); mctx.lineTo(0, 3); mctx.lineTo(-7, 7); mctx.closePath(); mctx.fill();
  mctx.restore();
}

const clock = new THREE.Clock();
let frame = 0;
const camPos = new THREE.Vector3(0, 5.2, 44);
const lookAt = new THREE.Vector3(0, 1.5, 20);

const qs = new URLSearchParams(location.search);
const freeCam = qs.get('cam') ? qs.get('cam').split(',').map(Number) : null;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const st = carRef.update(dt, input);
  if (freeCam) {
    camera.position.set(freeCam[0], freeCam[1], freeCam[2]);
    camera.lookAt(freeCam[3], freeCam[4], freeCam[5]);
    renderer.render(scene, camera);
    return;
  }
  const fx = Math.sin(st.heading), fz = -Math.cos(st.heading);
  const tx = st.x - fx * 11, tz = st.z - fz * 11;
  camPos.lerp(new THREE.Vector3(tx, 5.2, tz), Math.min(1, dt * 4));
  camera.position.copy(camPos);
  lookAt.lerp(new THREE.Vector3(st.x + fx * 7, 1.7, st.z + fz * 7), Math.min(1, dt * 6));
  camera.lookAt(lookAt);
  sun.target.position.set(st.x, 0, st.z);
  sun.position.set(st.x - 140, 170, st.z + 110);
  document.getElementById('speed').textContent = Math.round(Math.abs(st.speed) * 3.6);
  if ((frame++ & 1) === 0) drawMap(st.x, st.z, st.heading);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
});

start().catch(e => {
  document.getElementById('load').textContent = 'خطأ: ' + e.message;
  console.error(e);
});
