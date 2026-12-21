import * as THREE from 'three';
import { buildSaloon } from './carmodel.js';
import { batchGroup } from './batch.js';

// Traffic on the street outside the gate. Eight saloons running both ways in two lanes,
// wrapping at the ends of the street. They are scenery, not obstacles: they slow and stop
// when the player is in their lane ahead, which is what keeps them from driving through
// the taxi, and they never chase or collide.
const PAINTS = [0xe8e6df, 0xb9bcc0, 0x7a2b25, 0x1f3350, 0xcfc3a3, 0x2d4a3a, 0x8f9296];

export function buildTraffic(scene, opts = {}) {
  const z0 = opts.z ?? 40;
  const from = opts.from ?? -290, to = opts.to ?? 290;
  const lanes = [
    { z: z0 - 3.7, dir: 1 },    // eastbound, north lane
    { z: z0 + 3.7, dir: -1 },   // westbound, south lane
  ];
  const cars = [];
  let seed = 20251219;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const lane of lanes) {
    for (let i = 0; i < 4; i++) {
      const paint = PAINTS[Math.floor(rnd() * PAINTS.length)];
      const body = buildSaloon({ paint, accent: 0x24242a, length: 4.2, width: 1.7, rough: 0.34 });
      const g = body.group;
      g.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      batchGroup(g, body.wheels);
      scene.add(g);
      cars.push({
        g, wheels: body.wheels,
        x: from + (to - from) * ((i + rnd() * 0.6) / 4),
        z: lane.z, dir: lane.dir,
        speed: 9 + rnd() * 4, cruise: 9 + rnd() * 4, spin: 0,
      });
    }
  }

  function update(dt, player) {
    for (const c of cars) {
      // a car ahead in the same lane, or the player crossing in front, makes it stop
      let want = c.cruise;
      if (player) {
        const ahead = (player.x - c.x) * c.dir;
        const dz = Math.abs(player.z - c.z);
        if (ahead > -2 && ahead < 22 && dz < 4.5) want = 0;
        else if (ahead > -2 && ahead < 12 && dz < 9) want = Math.min(want, 3);
      }
      c.speed += Math.max(-9 * dt, Math.min(4.5 * dt, want - c.speed));
      c.x += c.dir * c.speed * dt;
      if (c.dir > 0 && c.x > to) c.x = from;
      if (c.dir < 0 && c.x < from) c.x = to;
      c.g.position.set(c.x, 0, c.z);
      c.spin += c.speed * dt / 0.33;
      for (const w of c.wheels) w.rotation.x = c.spin;
    }
  }

  return { update, cars, get count() { return cars.length; } };
}
