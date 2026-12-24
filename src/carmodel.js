import * as THREE from 'three';
import { getAsset, prepVehicle } from './assets.js';

// A modelled saloon shell: side profile with real wheel arches, extruded across
// the width, plus raked screens, side glass, sills, bumpers and lights.
// Not a box with parts stuck on it.

function quad(p1, p2, p3, p4, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2],
    p1[0], p1[1], p1[2], p3[0], p3[1], p3[2], p4[0], p4[1], p4[2],
  ], 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function shellGeometry(o) {
  const { L2, W, sill, belt, roofY, wheelR, wbF, wbR, archR } = o;
  const s = new THREE.Shape();
  s.moveTo(L2, sill);
  s.lineTo(L2, sill + 0.30);
  s.lineTo(L2 - 0.15, belt - 0.07);
  s.lineTo(0.62, belt);
  s.lineTo(-0.10, roofY - 0.04);
  s.lineTo(-1.00, roofY);
  s.lineTo(-1.58, belt + 0.05);
  s.lineTo(-L2 + 0.04, belt - 0.02);
  s.lineTo(-L2, sill + 0.28);
  s.lineTo(-L2, sill);
  const a0 = Math.asin((sill - wheelR) / archR);
  const dz = Math.sqrt(archR * archR - (sill - wheelR) * (sill - wheelR));
  s.lineTo(wbR - dz, sill);
  s.absarc(wbR, wheelR, archR, Math.PI - a0, a0, true);
  s.lineTo(wbF - dz, sill);
  s.absarc(wbF, wheelR, archR, Math.PI - a0, a0, true);
  s.lineTo(L2, sill);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: W, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.028,
    bevelSegments: 1, curveSegments: 10,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(W / 2, 0, 0);
  return geo;
}


// small canvas textures for livery: a checker band, and lettering
function checkerTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 16;
  const c = cv.getContext('2d');
  c.fillStyle = '#f4f2ea'; c.fillRect(0, 0, 128, 16);
  c.fillStyle = '#151517';
  for (let i = 0; i < 8; i++) {
    c.fillRect(i * 16, 0, 8, 8);
    c.fillRect(i * 16 + 8, 8, 8, 8);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1);
  t.anisotropy = 4;
  return t;
}

function textTexture(text, bg, fg, w = 512, h = 128, px = 78) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.fillStyle = fg;
  c.font = 'bold ' + px + 'px "Noto Naskh Arabic","Amiri",Tahoma,Arial,sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}

export function buildSaloon(opts = {}) {
  const paint = new THREE.MeshStandardMaterial({
    color: opts.paint ?? 0xece9e0, roughness: opts.rough ?? 0.30, metalness: 0.35,
  });
  const accent = new THREE.MeshStandardMaterial({ color: opts.accent ?? 0x2a2a2c, roughness: 0.62, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x1d2a33, roughness: 0.08, metalness: 0.65, side: THREE.DoubleSide,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xc4cace, roughness: 0.22, metalness: 0.92 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.92 });

  const L = opts.length ?? 4.1, W = opts.width ?? 1.66;
  const o = {
    L2: L / 2, W,
    sill: 0.40, belt: 0.95, roofY: 1.46,
    wheelR: 0.33, wbF: L / 2 - 0.76, wbR: -(L / 2 - 0.74), archR: 0.45,
  };
  if (opts.big) { o.belt = 1.00; o.roofY = 1.52; o.wheelR = 0.35; o.sill = 0.42; o.archR = 0.47; }
  const g = new THREE.Group();

  const shell = new THREE.Mesh(shellGeometry(o), paint);
  shell.castShadow = true; shell.receiveShadow = true;
  g.add(shell);

  const hw = W / 2 + 0.048;   // outside the extrude bevel, or the glass hides inside the shell
  const yb = o.belt, yr = o.roofY;

  // windscreen and rear screen, sitting on the raked faces of the shell
  g.add(quad([-0.68, yb + 0.08, 0.63], [0.68, yb + 0.08, 0.63],
    [0.62, yr + 0.00, -0.05], [-0.62, yr + 0.00, -0.05], glass));
  g.add(quad([-0.66, yr + 0.00, -1.05], [0.66, yr + 0.00, -1.05],
    [0.68, yb + 0.10, -1.59], [-0.68, yb + 0.10, -1.59], glass));

  // side glass: front door, rear door, with a painted B pillar between them
  for (const s of [-1, 1]) {
    const x = s * hw;
    g.add(quad([x, yb + 0.04, 0.46], [x, yb + 0.04, -0.08], [x, yr - 0.09, -0.08], [x, yr - 0.12, 0.30], glass));
    g.add(quad([x, yb + 0.04, -0.16], [x, yb + 0.04, -1.44], [x, yr - 0.10, -1.44], [x, yr - 0.09, -0.16], glass));
    // window surround / drip rail
    g.add(quad([x, yb + 0.02, 0.48], [x, yb + 0.02, -1.46], [x, yb + 0.07, -1.46], [x, yb + 0.07, 0.48], accent));
    // door shut lines
    for (const z of [0.52, -0.12, -1.50]) {
      g.add(quad([x, 0.42, z + 0.012], [x, 0.42, z - 0.012], [x, yb, z - 0.012], [x, yb, z + 0.012], accent));
    }
    // sill rubbing strip
    g.add(quad([x, 0.44, o.wbF - 0.55], [x, 0.44, o.wbR + 0.55],
      [x, 0.52, o.wbR + 0.55], [x, 0.52, o.wbF - 0.55], accent));
    // door handle
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.17), chrome);
    h.position.set(s * (hw + 0.01), yb - 0.10, -0.34); g.add(h);
    // mirror on a stalk
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.04), accent);
    st.position.set(s * (hw + 0.05), yb - 0.02, 0.42); g.add(st);
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.16), paint);
    mir.position.set(s * (hw + 0.13), yb + 0.01, 0.40); g.add(mir);
  }

  // bumpers, grille, lights
  const bmpF = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.17, 0.13), chrome);
  bmpF.position.set(0, 0.60, L / 2 - 0.02); g.add(bmpF);
  const bmpR = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.17, 0.13), chrome);
  bmpR.position.set(0, 0.60, -L / 2 + 0.02); g.add(bmpR);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.05), accent);
  grille.position.set(0, 0.74, L / 2 - 0.03); g.add(grille);
  const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.03),
    new THREE.MeshStandardMaterial({ color: 0xf3f0e4, roughness: 0.6 }));
  plateF.position.set(0, 0.60, L / 2 + 0.07); g.add(plateF);

  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff6d6, emissive: 0xfff2b8, emissiveIntensity: 0.7, roughness: 0.3 });
  const tailM = new THREE.MeshStandardMaterial({ color: 0x9d1a1a, emissive: 0x6a0000, emissiveIntensity: 0.6, roughness: 0.4 });
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.17, 0.05), lampM);
    hl.position.set(s * 0.55, 0.78, L / 2 + 0.005); g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.16, 0.05), tailM);
    tl.position.set(s * 0.58, 0.80, -L / 2 - 0.005); g.add(tl);
  }
  const plateR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.03),
    new THREE.MeshStandardMaterial({ color: 0xf3f0e4, roughness: 0.6 }));
  plateR.position.set(0, 0.62, -L / 2 - 0.07); g.add(plateR);

  // wheels: tyre, rim and a dark arch liner so the opening reads as depth
  const wheels = [];
  const steer = [];
  const tyreG = new THREE.CylinderGeometry(o.wheelR, o.wheelR, 0.21, 20);
  const rimG = new THREE.CylinderGeometry(o.wheelR * 0.58, o.wheelR * 0.58, 0.215, 14);
  const hubG = new THREE.CylinderGeometry(o.wheelR * 0.2, o.wheelR * 0.2, 0.23, 10);
  for (const [x, z] of [[-hw + 0.02, o.wbF], [hw - 0.02, o.wbF], [-hw + 0.02, o.wbR], [hw - 0.02, o.wbR]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, o.wheelR, z);
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(tyreG, rubber));
    grp.add(new THREE.Mesh(rimG, chrome));
    grp.add(new THREE.Mesh(hubG, accent));
    grp.rotation.z = Math.PI / 2;
    grp.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    pivot.add(grp);
    g.add(pivot); wheels.push(grp);
    if (z === o.wbF) steer.push(pivot);
  }

  let roofSign = null, lightBar = null;
  if (opts.checker) {
    const tex = checkerTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 });
    for (const s of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.13), mat);
      band.position.set(s * (hw + 0.006), yb - 0.30, -0.48);
      band.rotation.y = s * Math.PI / 2;
      g.add(band);
    }
  }
  if (opts.roofSign) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.05, 0.24), accent);
    base.position.set(0, yr + 0.03, -0.22); g.add(base);
    const signMat = new THREE.MeshStandardMaterial({ color: 0xf2c53d, emissive: 0x6a4a00, emissiveIntensity: 0.9, roughness: 0.5 });
    const faceMat = new THREE.MeshStandardMaterial({ map: textTexture(opts.roofSign, '#f2c53d', '#20201c', 512, 160, 96),
      emissive: 0x6a4a00, emissiveIntensity: 0.55, roughness: 0.5 });
    roofSign = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.19, 0.30),
      [signMat, signMat, signMat, signMat, faceMat, faceMat]);
    roofSign.position.set(0, yr + 0.15, -0.22);
    roofSign.castShadow = true; g.add(roofSign);
  }
  if (opts.lightBar) {
    const tray = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.06, 0.26), accent);
    tray.position.set(0, yr + 0.04, -0.10); g.add(tray);
    // two-tone bar: red on one side, blue on the other, in a dark tray
    lightBar = new THREE.Group();
    for (const [sx, col] of [[-1, 0xff2b3d], [1, 0x2f6bff]]) {
      const half = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.13, 0.20),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.6, roughness: 0.3 }));
      half.position.set(sx * 0.26, yr + 0.12, -0.10);
      half.castShadow = true;
      lightBar.add(half);
    }
    g.add(lightBar);
    // push bar
    const pb = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.09), accent);
    pb.position.set(0, 0.72, L / 2 + 0.10); g.add(pb);
    for (const s of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.24), accent);
      br.position.set(s * 0.42, 0.55, L / 2 + 0.04); g.add(br);
    }
  }
  if (opts.doorPanel) {
    // white door panels with the force stripe, both sides
    for (const s of [-1, 1]) {
      const x = s * (hw + 0.004);
      g.add(quad([x, 0.50, 0.50], [x, 0.50, -1.48], [x, yb - 0.02, -1.48], [x, yb - 0.02, 0.50],
        new THREE.MeshStandardMaterial({ color: 0xececec, roughness: 0.55 })));
      g.add(quad([x, 0.86, 0.50], [x, 0.86, -1.48], [x, 0.98, -1.48], [x, 0.98, 0.50],
        new THREE.MeshStandardMaterial({ color: opts.doorPanel, roughness: 0.5 })));
      if (opts.doorText) {
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.28),
          new THREE.MeshStandardMaterial({ map: textTexture(opts.doorText, '#ececec', '#1b2a4a', 512, 128, 76), roughness: 0.55 }));
        plate.position.set(x + s * 0.004, 0.68, -0.50);
        plate.rotation.y = s * Math.PI / 2;
        g.add(plate);
      }
    }
  }
  g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  // the game drives along -Z at heading 0, so the nose has to point that way
  g.rotation.y = Math.PI;
  return { group: g, wheels, steer, roofSign, lightBar };
}

// ---------------------------------------------------------------------------
// the modelled cars
//
// The hand-built saloon below is kept as the fallback, but the taxi and the security
// cars are now real glTF models (CC0, see CREDITS.md): a body with creases, raked
// screens, a proper boot and bonnet, and four separate wheels. The taxi keeps its
// roof sign and the black-and-white checker band; the police car keeps its livery and
// gets a flashing bar built out of its own blue light meshes.

function dressTaxi(v) {
  const g = v.group;
  const s = v.size;
  const baseY = v.model.position.y;
  const halfW = s.x / 2;
  const tex = checkerTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.1 });
  for (const sx of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(s.z * 0.80, 0.14), mat);
    band.position.set(sx * (halfW + 0.014), baseY + 0.60, 0);
    band.rotation.y = sx * Math.PI / 2;
    g.add(band);
  }
  const topY = baseY + s.y;
  const signMat = new THREE.MeshStandardMaterial({ color: 0xf2c53d, emissive: 0x6a4a00, emissiveIntensity: 0.9, roughness: 0.5 });
  const faceMat = new THREE.MeshStandardMaterial({ map: textTexture('تاكسي', '#f2c53d', '#20201c', 512, 160, 96),
    emissive: 0x6a4a00, emissiveIntensity: 0.55, roughness: 0.5 });
  const roofSign = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.20, 0.30),
    [signMat, signMat, signMat, signMat, faceMat, faceMat]);
  roofSign.position.set(0, topY + 0.10, 0.15);
  roofSign.castShadow = true;
  g.add(roofSign);
  return roofSign;
}

// the rear of the taxi is the part the player looks at for the whole game, and the CC0
// shell is a plain white box from behind: two dull red rectangles and nothing else. These
// are the details that make it read as a car at 8 m: real lamp clusters, a plate, a bumper
// crease and its lower valance, an exhaust, and road grime along the sills and the boot.

// a vertical gradient as a texture: sky sheen on glass, a soft contact shadow, panel
// lines that only need to darken what is under them
function vGradient(top, bottom) {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 128;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  x.fillStyle = g;
  x.fillRect(0, 0, 8, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function flatQuad(pts, mat) {
  const g = new THREE.BufferGeometry();
  const pos = [];
  for (const p of pts) pos.push(p[0], p[1], p[2]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 1, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

function dressTaxiRear(v) {
  const g = v.group;
  const s = v.size;
  const baseY = v.model.position.y;
  const halfW = s.x / 2;
  const rearZ = s.z / 2;          // the model points its nose at -z once it is wrapped
  // measured off the glTF: the flat rear panel is only 1.10 wide (the bounding box is 1.81,
  // which includes the mirrors and the widest part of the doors) and spans 0.30-0.84 high
  const RW = 1.10;
  const RW_Y = (m) => baseY + m * (s.y / 1.157);

  // measured off the glTF: the shell is 1.78 x 1.16 x 4.15 and its own lamp band sits at
  // 0.586 of the height, 1.27 wide, 0.13-0.29 inside the rear face
  const LAMP_Y = baseY + s.y * 0.586;

  // the shell's own lamps: give them a red lens and a little emissive instead of the
  // dull maroon box the model ships with, so they read at 8 m in daylight
  v.model.traverse(o => {
    if (!o.isMesh || !o.material || o.material.name !== 'TailLights') return;
    o.material = o.material.clone();
    o.material.color = new THREE.Color(0xb3121a);
    o.material.emissive = new THREE.Color(0xff2a20);
    o.material.emissiveIntensity = 0.72;
    // a low roughness throws a specular streak across one lamp and not the other, which
    // made the pair look mismatched; flat-ish and matte reads as two equal lamps
    o.material.roughness = 0.62;
    o.material.metalness = 0.0;
  });

  const dark = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.78 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xb9bfc3, roughness: 0.32, metalness: 0.85 });

  // number plate, in the middle of the rear panel under the lamps
  const plateTex = textTexture('أ س ٤٧٢٨', '#f4f2e6', '#1a1a18', 512, 128, 76);
  // the back of the car is in shade whenever it drives north, so the plate carries its own
  // small emissive or it reads as a grey rectangle
  const plateM = new THREE.MeshStandardMaterial({
    map: plateTex, roughness: 0.55, emissive: 0x8f8b7e, emissiveIntensity: 0.30,
  });
  // a dark surround, or a white plate on a white boot is just floating characters
  const plateBack = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.15, 0.015), dark);
  plateBack.name = 'dressR_plateback';
  plateBack.position.set(0, RW_Y(0.50), rearZ + 0.012);
  g.add(plateBack);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.105, 0.02), plateM);
  plate.name = 'dressR_plate';
  plate.position.set(0, RW_Y(0.50), rearZ + 0.022);
  g.add(plate);

  // bumper: a dark rubbing strip along the bottom of the rear panel and a chrome crease
  // above it. Both are cut to RW, the measured width of the panel: using the model's full
  // bounding width here is what made the first pass stick out past the body like a plank.
  const rub = new THREE.Mesh(new THREE.BoxGeometry(RW * 0.96, 0.05, 0.03), dark);
  rub.name = 'dressR_rub';
  rub.position.set(0, RW_Y(0.295), rearZ + 0.012);
  g.add(rub);
  const crease = new THREE.Mesh(new THREE.BoxGeometry(RW * 0.92, 0.02, 0.02), chrome);
  crease.name = 'dressR_crease';
  crease.position.set(0, RW_Y(0.325), rearZ + 0.014);
  g.add(crease);

  // exhaust: a short dark pipe under the right of the valance, tipped in chrome
  // it has to hang below the bumper line or the body hides it from a camera that sits
  // higher than the car
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 12), dark);
  pipe.name = 'dressR_pipe';
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(0.34, baseY + 0.085, rearZ + 0.06);
  g.add(pipe);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12),
    new THREE.MeshStandardMaterial({ color: 0xa9a9a2, roughness: 0.5, metalness: 0.3 }));
  tip.name = 'dressR_pipetip';
  tip.rotation.x = Math.PI / 2;
  tip.position.set(0.34, baseY + 0.085, rearZ + 0.175);
  g.add(tip);

  // road dust: the rims, the sills and the lower boot. Nothing on this campus is clean.
  const dust = new THREE.MeshStandardMaterial({
    color: 0x6b6150, roughness: 1, transparent: true, opacity: 0.30, depthWrite: false,
  });
  for (const sx of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.22, s.z * 0.62), dust);
    sill.name = 'dressR_dustside';
    sill.position.set(sx * (halfW + 0.006), baseY + 0.16, 0.02);
    g.add(sill);
  }
  const rearDust = new THREE.Mesh(new THREE.BoxGeometry(RW * 0.94, 0.09, 0.02), dust);
  rearDust.name = 'dressR_dustrear';
  rearDust.position.set(0, RW_Y(0.385), rearZ + 0.026);
  g.add(rearDust);


  // --- the rear screen and the boot ---
  // measured off the glTF: the rear screen runs from (y 1.04, z -0.79) at the roof edge
  // down to (y 0.79, z -1.35) at the boot edge, and the boot lid is a near-flat plane,
  // y = 0.059 z + 0.916, between z -1.34 and -1.94
  const k = s.z / 4.221;
  const P = (x, y, z) => [x * k, baseY + y * k, -z * k];

  // a sheet of sky across the glass, brighter at the top, so it stops reading as a hole
  const sheenMat = new THREE.MeshBasicMaterial({
    map: vGradient('rgba(198,217,238,0.66)', 'rgba(198,217,238,0.03)'),
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  // 1 cm was inside the glass mesh and the depth test ate it; 5 cm clears the surface
  const ny = 0.048, nz = 0.021;     // push it off the glass along its own normal
  const sheen = flatQuad([
    P(-0.60, 1.015, -0.82).map((v, i) => v + (i === 1 ? ny : i === 2 ? nz : 0)),
    P(-0.68, 0.805, -1.31).map((v, i) => v + (i === 1 ? ny : i === 2 ? nz : 0)),
    P(0.68, 0.805, -1.31).map((v, i) => v + (i === 1 ? ny : i === 2 ? nz : 0)),
    P(0.60, 1.015, -0.82).map((v, i) => v + (i === 1 ? ny : i === 2 ? nz : 0)),
  ], sheenMat);
  sheen.name = 'dressR_sheen';
  g.add(sheen);

  // the boot is a flat white plate in full sun; a soft contact shadow under the glass and
  // two faint shut lines give it a surface
  const bootY = (zm) => baseY + (0.059 * zm + 0.916) * k;
  const shadowMat = new THREE.MeshBasicMaterial({
    map: vGradient('rgba(24,26,28,0.42)', 'rgba(24,26,28,0.0)'),
    transparent: true, depthWrite: false,
  });
  const sh = flatQuad([
    [-0.56, bootY(-1.34) + 0.010, 1.34 * k],
    [-0.56, bootY(-1.74) + 0.010, 1.74 * k],
    [0.56, bootY(-1.74) + 0.010, 1.74 * k],
    [0.56, bootY(-1.34) + 0.010, 1.34 * k],
  ], shadowMat);
  sh.name = 'dressR_bootshade';
  g.add(sh);

  const lineMat = new THREE.MeshBasicMaterial({
    color: 0x4a4a46, transparent: true, opacity: 0.30, depthWrite: false,
  });
  for (const zm of [-1.50, -1.72]) {
    const line = flatQuad([
      [-0.52, bootY(zm) + 0.008, -zm * k - 0.007],
      [-0.52, bootY(zm) + 0.008, -zm * k + 0.007],
      [0.52, bootY(zm) + 0.008, -zm * k + 0.007],
      [0.52, bootY(zm) + 0.008, -zm * k - 0.007],
    ], lineMat);
    line.name = 'dressR_bootline';
    g.add(line);
  }

  // dusty rims: the model's rim material is a clean grey; knock it back toward road dust
  v.model.traverse(o => {
    if (!o.isMesh || !o.material || o.material.name !== 'Grey') return;
    if (!/wheel/i.test(o.name)) return;
    o.material = o.material.clone();
    o.material.color = new THREE.Color(0x8e8878);
    o.material.roughness = 0.95;
    o.material.metalness = 0.0;
  });
}

function buildTaxiAsset(gltf) {
  const v = prepVehicle(gltf, { body: 0xf2efe6, bodyMaterial: 'Blue', length: 4.15, roughness: 0.42, metalness: 0.10 });
  const roofSign = dressTaxi(v);
  dressTaxiRear(v);
  return { group: v.group, wheels: v.wheels, steer: v.steer, roofSign, lightBar: null, asset: true };
}

function buildPoliceAsset(gltf) {
  const v = prepVehicle(gltf, { length: 4.45 });
  // the model carries its own blue roof lens; the bar is a red twin beside it, both
  // pulsed by the chase code, which is what made the old hand-built bar read at speed
  const bar = new THREE.Group();
  const lenses = [];
  v.model.traverse(o => { if (o.isMesh && o.material && o.material.name === 'BlueLights') lenses.push(o); });
  v.model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(v.model);
  const mid = box.getCenter(new THREE.Vector3());
  v.model.worldToLocal(mid);
  const h = box.max.y - box.min.y;
  for (const [sx, col] of [[-1, 0xff2b3d], [1, 0x2f6bff]]) {
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.11, 0.20),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.7, roughness: 0.3 }));
    lens.position.set(mid.x + sx * 0.17, mid.y + h * 0.5 - 0.20, mid.z);
    lens.castShadow = true;
    bar.add(lens);
  }
  for (const l of lenses) l.visible = false;   // the new bar replaces the baked lens
  v.model.add(bar);
  return { group: v.group, wheels: v.wheels, steer: v.steer, roofSign: null, lightBar: bar, asset: true };
}

export function buildTaxi() {
  const a = getAsset('taxi');
  if (a) return buildTaxiAsset(a);
  return buildSaloon({ paint: 0xf0ede4, accent: 0x232326, roofSign: 'تاكسي', checker: true, length: 4.1, width: 1.66 });
}

export function buildPoliceCar() {
  const a = getAsset('police');
  if (a) return buildPoliceAsset(a);
  return buildSaloon({
    paint: 0x1b2a49, accent: 0x101014, lightBar: true, big: true,
    length: 4.5, width: 1.82, doorPanel: 0xe8e8e8, doorText: 'شرطة', rough: 0.36,
  });
}
