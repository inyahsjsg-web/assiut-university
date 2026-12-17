import * as THREE from 'three';
import { mergeGeoms } from './facade.js';

// Cars parked along the avenue kerbs. Three instanced meshes for the whole row
// (paint, glass, wheels) so a dozen cars cost three draw calls, and each car
// reports a collision box so the taxi cannot drive through it.
export function buildParkedCars(scene, opts = {}) {
  const AX = opts.x ?? -16;
  const spots = opts.spots || [
    [-7.0, 8, 0], [7.0, -14, Math.PI], [-7.0, -46, 0], [7.0, -78, Math.PI],
    [-7.0, -112, 0], [7.0, -150, Math.PI], [-7.0, -196, 0], [7.0, -238, Math.PI],
    [-7.0, -286, 0], [7.0, -330, Math.PI], [-7.0, -376, 0], [7.0, -420, Math.PI],
  ];

  const paintG = new THREE.BoxGeometry(1.72, 0.62, 4.0);
  paintG.translate(0, 0.62, 0);
  const glassG = new THREE.BoxGeometry(1.66, 0.44, 1.9);
  glassG.translate(0, 1.2, -0.15);
  const wheelParts = [];
  for (const [sx, sz] of [[-0.82, 1.25], [0.82, 1.25], [-0.82, -1.3], [0.82, -1.3]]) {
    const w = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10);
    w.rotateZ(Math.PI / 2);
    w.translate(sx, 0.34, sz);
    wheelParts.push(w);
  }
  const wheelG = mergeGeoms(wheelParts);

  const paintM = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.35 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x22303a, roughness: 0.1, metalness: 0.6 });
  const wheelM = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.95 });

  const n = spots.length;
  const paint = new THREE.InstancedMesh(paintG, paintM, n);
  const glass = new THREE.InstancedMesh(glassG, glassM, n);
  const wheels = new THREE.InstancedMesh(wheelG, wheelM, n);
  paint.castShadow = true; paint.receiveShadow = true;
  glass.castShadow = true;
  wheels.castShadow = true;

  const cols = [0xb8bcc0, 0x2f3a44, 0xd8d2c4, 0x6d2f2c, 0x2c4a3a, 0xc9a03a, 0x8a8f93, 0xe8e6df];
  const boxes = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  spots.forEach(([off, z, rot], i) => {
    const x = AX + off;
    q.setFromAxisAngle(up, rot);
    m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(1, 1, 1));
    paint.setMatrixAt(i, m); glass.setMatrixAt(i, m); wheels.setMatrixAt(i, m);
    col.setHex(cols[i % cols.length]);
    paint.setColorAt(i, col);
    boxes.push([x - 1.1, z - 2.3, x + 1.1, z + 2.3]);
  });
  if (paint.instanceColor) paint.instanceColor.needsUpdate = true;
  scene.add(paint); scene.add(glass); scene.add(wheels);
  return { boxes };
}
