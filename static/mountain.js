/* The big mountain behind the track, with a winding road and cars driving up and down it. */
import * as THREE from 'three';

export const PEAK = { x: -3, z: -18.5, R: 17, H: 19 };
const R0 = 16, R1 = 4, TURNS = 2.4, K = (R0 - R1) / (TURNS * Math.PI * 2), START = Math.PI / 2;

export function buildMountain(scene) {
  const { x: CX, z: CZ, R, H } = PEAK, level = r => H * Math.pow(Math.max(0, 1 - r / R), 1.12);
  const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });
  const rough = (a, r) => Math.abs(Math.sin(a * 5 + r * 0.7)) * 0.55 + Math.abs(Math.sin(a * 13 - r * 1.3)) * 0.3 + Math.abs(Math.sin(a * 29 + r * 2.9)) * 0.15 - 0.5;
  const height = (a, r) => {                               // rocky slope with a flat ledge cut for the road
    let h = Math.max(0, level(r) + rough(a, r) * 3 * Math.min(1, r / 3) * Math.min(1, (R - r) / 4));
    const t0 = (((a - START) % 6.2832) + 6.2832) % 6.2832;
    for (let n = 0; n < 3; n++) {
      const t = t0 + n * 6.2832; if (t > TURNS * 6.2832) break;
      const rr = R0 - K * t, d = Math.abs(r - rr);
      if (d < 1.9) { const f = Math.min(1, (1.9 - d) / 0.9); h += (level(rr) - 0.05 - h) * f; }
    }
    return h;
  };
  const NA = 220, NR = 110, P = [], C = [], I = [], c = new THREE.Color();
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
    const a = i / NA * Math.PI * 2, r = j / NR * R, h = height(a, r);
    P.push(CX + Math.cos(a) * r, h + 0.06, CZ + Math.sin(a) * r);
    const k = h + rough(a * 3, r * 2) * 2.2;
    c.set(k > 13.5 ? '#f4f7fb' : k > 9 ? '#8b8a8c' : k > 6 ? '#857461' : k > 2.5 ? '#4f7d36' : '#6a9c3c'); C.push(c.r, c.g, c.b);
    if (i < NA && j < NR) { const p = j * (NA + 1) + i, q = p + NA + 1; I.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  const make = (pos, idx, m, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const o = new THREE.Mesh(g, m); scene.add(o); return o; };
  make(P, I, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), C);

  // the road: s runs from 0 (foot) to 1 (near the summit); off moves across it
  const at = (s, off = 0, up = 0) => { const t = s * TURNS * 6.2832, r = R0 - K * t + off; return new THREE.Vector3(CX + Math.cos(START + t) * r, level(R0 - K * t) + 0.16 + up, CZ + Math.sin(START + t) * r); };
  const ribbon = (off, w, up, m) => { const pos = [], idx = []; for (let i = 0; i <= 600; i++) { for (const e of [-w / 2, w / 2]) pos.push(...at(i / 600, off + e, up).toArray()); if (i < 600) { const p = i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); } } make(pos, idx, m); };
  ribbon(0, 1.5, 0, mat(0x343944, { side: THREE.DoubleSide }));
  const paint = mat(0xf4f1e4, { side: THREE.DoubleSide });
  ribbon(0.68, 0.07, 0.02, paint); ribbon(-0.68, 0.07, 0.02, paint);
  const d = new THREE.Object3D();
  const many = (geo, m, n, place) => { const im = new THREE.InstancedMesh(geo, m, n); for (let i = 0; i < n; i++) { d.scale.set(1, 1, 1); d.rotation.set(0, 0, 0); place(i); d.updateMatrix(); im.setMatrixAt(i, d.matrix); } scene.add(im); };
  many(new THREE.BoxGeometry(0.4, 0.02, 0.07), mat(0xffc928), 190, i => { const s = (i + 0.5) / 190, p = at(s, 0, 0.03), q = at(s + 0.001, 0, 0.03); d.position.copy(p); d.rotation.y = Math.atan2(p.z - q.z, q.x - p.x); });
  many(new THREE.BoxGeometry(0.11, 0.34, 0.11), mat(0xf5f5f0), 210, i => d.position.copy(at(i / 210, 0.85, 0.15)));

  // pine forest on the lower slopes, clear of the road
  const spots = []; let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  while (spots.length < 260) {
    const a = rnd() * 6.2832, r = 5 + rnd() * 11.5, h = height(a, r), t0 = (((a - START) % 6.2832) + 6.2832) % 6.2832;
    if (h > 8 || [0, 1, 2].some(n => Math.abs(r - (R0 - K * (t0 + n * 6.2832))) < 1.5)) continue;
    spots.push([CX + Math.cos(a) * r, h, CZ + Math.sin(a) * r, 0.35 + rnd() * 0.3]);
  }
  many(new THREE.ConeGeometry(0.75, 2, 6), mat(0x2c6e2b), spots.length, i => { const [x, y, z, s] = spots[i]; d.position.set(x, y + s, z); d.scale.setScalar(s); });

  // other cars: half drive up on the outer lane, half come down on the inner lane
  const glass = mat(0x1a2436), tyre = mat(0x14171d), cars = [];
  ['#2f6fe0', '#f0b429', '#f4f4f4', '#22a06b', '#8b5cf6', '#ef7d2d', '#19b8c9', '#e8e8ee'].forEach((col, i) => {
    const car = new THREE.Group(), add = (w, h, z, m, x, y) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, z), m); o.position.set(x, y, 0); car.add(o); };
    add(1.05, 0.28, 0.55, mat(col), 0, 0.26); add(0.55, 0.25, 0.5, glass, -0.08, 0.52); add(0.22, 0.22, 0.62, tyre, -0.33, 0.14); add(0.22, 0.22, 0.62, tyre, 0.33, 0.14);
    scene.add(car); cars.push({ car, s: i / 8, dir: i % 2 ? -1 : 1 });
  });
  const drive = dt => { for (const v of cars) { v.s = (v.s + v.dir * dt * 0.018 + 1) % 1; const off = v.dir * 0.34, p = at(v.s, off), q = at(v.s + v.dir * 0.002, off); v.car.position.copy(p); v.car.rotation.set(0, Math.atan2(p.z - q.z, q.x - p.x), 0); } };
  drive(0);
  return { update: drive };
}
