import * as THREE from 'three';

// Contact shading. The sun throws a long shadow, but nothing has a dark seam where it
// meets the ground, and that missing seam is what makes objects read as pasted onto the
// lawn. These are soft black blobs laid flat under each object: one instanced mesh, one
// texture, no lighting, no depth writes.

let tex = null;
function blobTexture() {
  if (tex) return tex;
  const s = 64, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(0,0,0,0.58)');
  grd.addColorStop(0.5, 'rgba(0,0,0,0.30)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  tex = new THREE.CanvasTexture(c);
  return tex;
}

const geo = () => {
  const g = new THREE.PlaneGeometry(1, 1);
  g.rotateX(-Math.PI / 2);
  return g;
};

// spots: [x, z, radius] or [x, z, radius, stretch] where stretch elongates along z
export function makeBlobs(scene, spots) {
  const mat = new THREE.MeshBasicMaterial({
    map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.9,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  const im = new THREE.InstancedMesh(geo(), mat, Math.max(spots.length, 1));
  im.count = spots.length;
  im.frustumCulled = false;
  im.renderOrder = 2;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach(([x, z, r, stretch], i) => {
    m.compose(new THREE.Vector3(x, 0.04, z), q, new THREE.Vector3(r * 2, 1, r * 2 * (stretch || 1)));
    im.setMatrixAt(i, m);
  });
  im.instanceMatrix.needsUpdate = true;
  scene.add(im);
  return im;
}

// a blob mesh whose instances are rewritten every frame (the people)
export function makeMovingBlobs(scene, n, radius) {
  const im = makeBlobs(scene, Array.from({ length: Math.max(n, 1) }, () => [0, -999, radius]));
  im.count = n;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  im.userData.set = (i, x, z, r) => {
    m.compose(new THREE.Vector3(x, 0.04, z), q, new THREE.Vector3(r * 2, 1, r * 2));
    im.setMatrixAt(i, m);
  };
  im.userData.flush = () => { im.instanceMatrix.needsUpdate = true; };
  return im;
}
