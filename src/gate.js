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

// Collision boxes for the gate, in the gate group's local frame: [x0, z0, x1, z1].
// The arches are rings, so only the legs are solid; the kiosks, side walls and
// pillars are solid too, otherwise the taxi drives through them.
export const GATE_BOXES = (() => {
  const b = [];
  const arch = (cx, w, th) => {
    for (const s of [-1, 1]) {
      const legX = cx + s * (w / 2 - th / 2);
      b.push([legX - th / 2, -0.95, legX + th / 2, 0.95]);
    }
  };
  arch(0, 15.0, 1.6);
  arch(-10.4, 6.9, 1.2); arch(10.4, 6.9, 1.2);
  arch(-19.0, 6.0, 1.05); arch(19.0, 6.0, 1.05);
  // kiosks sit on the verges outside the 16 m carriageway, never in a traffic lane
  for (const cx of [-9.6, 9.6, -14.9, 14.9]) b.push([cx - 1.4, -1.85, cx + 1.4, 1.85]);
  for (const s of [-1, 1]) {
    b.push([s * 33 - 11, -0.45, s * 33 + 11, 0.45]);
    b.push([s * 22.4 - 0.75, -0.75, s * 22.4 + 0.75, 0.75]);
  }
  return b;
})();

export function buildGate(scene, TEX) {
  const g = new THREE.Group();
  // the arches were flat white plastic; they are cast concrete with a grain and a joint
  // The arches are extruded in metres, so their UVs are metres, and the plaster texture
  // was tiled every half metre on them: its 25-70 px tonal blotches landed as a regular
  // grid of spots across the whole band, which is the "visible tiling" on the gate. The
  // arch faces now use the ashlar texture at one tile per 3 m, so the eye follows stone
  // courses instead of a dot pattern. The boxes below keep the plaster: their UVs are 0-1
  // per face, so the same texture needs the repeat it had.
  const archTex = TEX.stone ? TEX.stone.clone() : null;
  if (archTex) { archTex.needsUpdate = true; archTex.wrapS = archTex.wrapT = THREE.RepeatWrapping; archTex.repeat.set(1 / 3, 1 / 3); }
  const archM = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.88, metalness: 0, map: archTex });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.88, metalness: 0, map: TEX.concrete ? TEX.concrete.clone() : null });
  if (white.map) { white.map.needsUpdate = true; white.map.wrapS = white.map.wrapT = THREE.RepeatWrapping; white.map.repeat.set(2, 2); }
  const concrete = new THREE.MeshStandardMaterial({ map: TEX.concrete || null, color: 0xfdfbf5, roughness: 0.86 });
  if (concrete.map) concrete.map.repeat.set(2, 2);

  const arches = [
    [0, 15.0, 9.6, 1.6],
    [-10.4, 7.0, 6.9, 1.2], [10.4, 7.0, 6.9, 1.2],
    [-19.0, 6.0, 6.0, 1.05], [19.0, 6.0, 6.0, 1.05],
  ];
  for (const [x, w, h, th] of arches) {
    const geo = new THREE.ExtrudeGeometry(archShape(w, h, th), { depth: 1.7, bevelEnabled: false, curveSegments: 10 });
    geo.translate(0, 0, -0.85);
    const m = new THREE.Mesh(geo, archM);
    m.position.x = x;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }

  const glass = new THREE.MeshStandardMaterial({ color: 0x2b3a44, roughness: 0.2, metalness: 0.5 });
  const baseM = new THREE.MeshStandardMaterial({ color: 0x6f3c2e, roughness: 0.9 });
  for (const x of [-9.6, 9.6, -14.9, 14.9]) {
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
  // flag poles stand on the verges, clear of the carriageway (the road is 16 m
  // wide, so anything inside +/-8 of the centre is in the traffic lanes)
  for (const px of [-16.5, -11.5, 11.5, 16.5]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 9.5, 8), poleM);
    pole.position.set(px, 4.75, 12);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.45), flagM);
    flag.position.set(px + 1.15, 8.6, 12);
    g.add(flag);
  }
  // name board on the central arch
  const signCv = document.createElement('canvas');
  signCv.width = 1024; signCv.height = 256;
  const sc = signCv.getContext('2d');
  sc.fillStyle = '#123a5e'; sc.fillRect(0, 0, 1024, 256);
  sc.strokeStyle = '#c9a24a'; sc.lineWidth = 10; sc.strokeRect(14, 14, 996, 228);
  sc.fillStyle = '#f6f3ea';
  sc.textAlign = 'center'; sc.textBaseline = 'middle';
  sc.font = 'bold 124px "Noto Naskh Arabic", "Geeza Pro", serif';
  sc.fillText('كلية الهندسة', 512, 96);
  sc.font = '600 46px "Noto Naskh Arabic", "Geeza Pro", serif';
  sc.fillStyle = '#d8c48a';
  sc.fillText('جامعة أسيوط', 512, 196);
  const signTex = new THREE.CanvasTexture(signCv);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 4;
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 2.0),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 }));
  signMesh.position.set(0, 6.85, 0.95);   // clear of the sign back's front face at 0.90: coplanar they z-fight into stripes
  g.add(signMesh);
  const signBack = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.2, 0.16), white);
  signBack.position.set(0, 6.85, 0.82);
  signBack.castShadow = true;
  g.add(signBack);
  const signMesh2 = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 2.0),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.7 }));
  signMesh2.position.set(0, 6.85, -0.95);
  signMesh2.rotation.y = Math.PI;
  g.add(signMesh2);
  const signBack2 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.2, 0.16), white);
  signBack2.position.set(0, 6.85, -0.82);
  g.add(signBack2);

  // guard booth beside the carriageway
  const booth = new THREE.Group();
  const boothWall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 3.0),
    new THREE.MeshStandardMaterial({ color: 0xe8e3d4, roughness: 0.9 }));
  boothWall.position.y = 1.3; booth.add(boothWall);
  const boothWin = new THREE.Mesh(new THREE.BoxGeometry(3.44, 0.95, 2.1),
    new THREE.MeshStandardMaterial({ color: 0x2b3a44, roughness: 0.18, metalness: 0.5 }));
  boothWin.position.set(0, 1.75, 0.3); booth.add(boothWin);
  const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.24, 3.5),
    new THREE.MeshStandardMaterial({ color: 0x8a4a34, roughness: 0.85 }));
  boothRoof.position.y = 2.72; booth.add(boothRoof);
  const boothStep = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.9), baseM);
  boothStep.position.set(0, 0.11, 1.9); booth.add(boothStep);
  booth.position.set(11.4, 0, 4.2);
  booth.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(booth);

  scene.add(g);
  return g;
}
