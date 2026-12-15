import * as THREE from 'three';

function archShape(w, h, th) {
  const shape = new THREE.Shape();
  const N = 30;
  const outer = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = -w / 2 + t * w;
    const y = h * Math.pow(Math.max(0, 1 - Math.pow(2 * x / w, 2)), 0.6);
    outer.push([x, y]);
  }
  const iw = w - 2 * th, ih = h - th * 1.05;
  const inner = [];
  for (let i = N; i >= 0; i--) {
    const t = i / N, x = -iw / 2 + t * iw;
    const y = ih * Math.pow(Math.max(0, 1 - Math.pow(2 * x / iw, 2)), 0.6);
    inner.push([x, y]);
  }
  shape.moveTo(outer[0][0], outer[0][1]);
  outer.slice(1).forEach(p => shape.lineTo(p[0], p[1]));
  inner.forEach(p => shape.lineTo(p[0], p[1]));
  shape.closePath();
  return shape;
}

export function buildGate(scene, TEX) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.82, metalness: 0 });
  const concrete = new THREE.MeshStandardMaterial({ map: TEX.concrete || null, color: 0xfdfbf5, roughness: 0.86 });
  if (concrete.map) concrete.map.repeat.set(2, 2);

  const arches = [
    [0, 9.0, 8.6, 1.5],
    [-10.4, 7.0, 6.9, 1.2], [10.4, 7.0, 6.9, 1.2],
    [-19.0, 6.0, 6.0, 1.05], [19.0, 6.0, 6.0, 1.05],
  ];
  for (const [x, w, h, th] of arches) {
    const geo = new THREE.ExtrudeGeometry(archShape(w, h, th), { depth: 1.7, bevelEnabled: false, curveSegments: 10 });
    geo.translate(0, 0, -0.85);
    const m = new THREE.Mesh(geo, concrete);
    m.position.x = x;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }

  const glass = new THREE.MeshStandardMaterial({ color: 0x2b3a44, roughness: 0.2, metalness: 0.5 });
  const baseM = new THREE.MeshStandardMaterial({ color: 0x6f3c2e, roughness: 0.9 });
  for (const x of [-5.7, 5.7, -14.9, 14.9]) {
    const kiosk = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.15, 3.4), baseM);
    b.position.y = 0.575; kiosk.add(b);
    const gl = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 3.3), glass);
    gl.position.y = 1.75; kiosk.add(gl);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.4, 3.6), white);
    top.position.y = 2.55; kiosk.add(top);
    kiosk.position.x = x;
    kiosk.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(kiosk);
  }

  for (const s of [-1, 1]) {
    const wl = new THREE.Mesh(new THREE.BoxGeometry(22, 2.6, 0.6), white);
    wl.position.set(s * 33, 1.3, 0);
    wl.castShadow = true; wl.receiveShadow = true;
    g.add(wl);
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.2, 1.2), white);
    pillar.position.set(s * 22.4, 1.6, 0);
    pillar.castShadow = true; g.add(pillar);
  }

  const poleM = new THREE.MeshStandardMaterial({ color: 0xcfd6da, roughness: 0.5, metalness: 0.6 });
  const flagCanvas = document.createElement('canvas');
  flagCanvas.width = 60; flagCanvas.height = 40;
  const fc = flagCanvas.getContext('2d');
  fc.fillStyle = '#ce1126'; fc.fillRect(0, 0, 60, 13);
  fc.fillStyle = '#ffffff'; fc.fillRect(0, 13, 60, 14);
  fc.fillStyle = '#111111'; fc.fillRect(0, 27, 60, 13);
  const flagTex = new THREE.CanvasTexture(flagCanvas);
  flagTex.colorSpace = THREE.SRGBColorSpace;
  const flagM = new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.9 });
  for (let i = -2; i <= 2; i++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 9.5, 8), poleM);
    pole.position.set(i * 6, 4.75, 14);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.45), flagM);
    flag.position.set(i * 6 + 1.15, 8.6, 14);
    g.add(flag);
  }
  scene.add(g);
  return g;
}
