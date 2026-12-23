import * as THREE from 'three';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

// Real modelled assets instead of primitives. Everything here is CC0 (public domain),
// see CREDITS.md: vehicles, the date palm and the walking person come from Quaternius
// through poly.pizza. They are loaded once at start-up and then cloned per instance,
// so the campus pays one download and one geometry per model, not one per object.

const FILES = {
  taxi: 'assets/vehicle_taxi.glb',
  police: 'assets/vehicle_police.glb',
  palm: 'assets/palm.glb',
  person: 'assets/person.glb',
  person2: 'assets/person_human.glb',
  person3: 'assets/person_man.glb',
  person4: 'assets/person_woman2.glb',
  tree: 'assets/tree.glb',
};

const GLB = {};
const loader = new GLTFLoader();

export async function loadAssets(names = Object.keys(FILES)) {
  await Promise.all(names.map(async n => {
    try {
      GLB[n] = await loader.loadAsync(FILES[n]);
    } catch (e) {
      console.warn('asset failed to load:', n, e && e.message);
    }
  }));
  return GLB;
}

export function getAsset(n) { return GLB[n] || null; }

// ---------------------------------------------------------------------------
// vehicles
//
// The glTF cars are single meshes with the wheels baked into world space, so a wheel
// cannot be turned: its pivot sits at the model origin. Each wheel mesh is re-centred
// on its own bounding box and hung off a pivot at that point, which is what lets the
// wheels spin and the front pair steer. Geometry is cloned first so the shared template
// is not rewritten for the next car.

function centrePivot(mesh) {
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.computeBoundingBox();
  const c = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
  mesh.geometry.translate(-c.x, -c.y, -c.z);
  mesh.geometry.computeBoundingBox();
  const pivot = new THREE.Group();
  pivot.name = 'wheelPivot';
  pivot.position.copy(c);
  const parent = mesh.parent;
  parent.add(pivot);
  pivot.add(mesh);
  mesh.position.set(0, 0, 0);
  return pivot;
}

export function prepVehicle(gltf, opts = {}) {
  const root = gltf.scene.clone(true);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // body colour: the taxi is white, the police car keeps its black-and-white livery
  if (opts.body) {
    root.traverse(o => {
      if (!o.isMesh || !o.material) return;
      if (opts.bodyMaterial && o.material.name !== opts.bodyMaterial) return;
      o.material = o.material.clone();
      o.material.color = new THREE.Color(opts.body);
      o.material.roughness = opts.roughness ?? 0.45;
      o.material.metalness = opts.metalness ?? 0.12;
    });
  }

  const wheels = [], steer = [];
  const lightMeshes = [];
  const meshes = [];
  root.traverse(o => { if (o.isMesh && !meshes.includes(o)) meshes.push(o); });
  for (const m of meshes) {
    if (m.parent && m.parent.isGroup && m.parent.name === 'wheelPivot') continue;
    const n = (m.name || '').toLowerCase();
    if (n.includes('wheel')) {
      const pivot = centrePivot(m);
      wheels.push(pivot);
      if (n.includes('front')) steer.push(pivot);
    } else if (opts.lightName && m.material && m.material.name === opts.lightName) {
      lightMeshes.push(centrePivot(m));
    }
  }

  // scale to the length the physics already uses, measured along the model's long axis
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  if (opts.length) root.scale.setScalar(opts.length / size.z);
  root.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(root);
  // sit the tyres on the road, not the body
  root.position.y = -box2.min.y;

  let lightBar = null;
  if (lightMeshes.length) {
    lightBar = new THREE.Group();
    for (const p of lightMeshes) lightBar.add(p);
    root.add(lightBar);
  }

  // the game drives along -Z at heading 0, and these models point their nose at +Z
  const wrap = new THREE.Group();
  wrap.add(root);
  root.rotation.y = Math.PI;

  return { group: wrap, model: root, wheels, steer, lightBar, size: box2.getSize(new THREE.Vector3()) };
}

// ---------------------------------------------------------------------------
// the palm: one mesh, one texture, so every palm in the campus is one instanced draw

export function palmTemplate(gltf) {
  return templateFromGLTF(gltf);
}

// One geometry plus its materials for an InstancedMesh. A glTF mesh with several
// primitives (a tree is a brown trunk and green leaves) arrives as several meshes, so
// they are merged with groups and the material array is kept: taking only the first
// mesh is what turned the first pass at the trees into bare trunks.
export function templateFromGLTF(gltf) {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const geos = [], mats = [];
  root.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    geos.push(g);
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    mats.push(m.clone());
  });
  if (!geos.length) return null;
  for (const m of mats) {
    m.roughness = 0.9;
    m.metalness = 0;
    m.side = THREE.DoubleSide;          // leaf cards and fronds are single planes
    m.shadowSide = THREE.DoubleSide;
  }
  const geo = mergeGeometries(geos, true);
  if (!geo) return null;
  geo.computeVertexNormals();
  const box = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
  const size = box.getSize(new THREE.Vector3());
  return {
    geo,
    mat: mats.length === 1 ? mats[0] : mats,
    height: size.y,
    width: Math.max(size.x, size.z),
  };
}
