/* The world around the track: ground, highway with traffic, town, windmills, mountains, evening mode. */
import * as THREE from 'three';

export function buildCountry(scene, wx) {
  let seed = 5; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true, ...extra });
  const mesh = (geo, m, x, y, z, parent = scene) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const dummy = new THREE.Object3D();
  const many = (geo, m, list) => {                       // one draw call for many copies
    const im = new THREE.InstancedMesh(geo, m, list.length);
    list.forEach((p, i) => { dummy.position.set(p[0], p[1], p[2]); dummy.scale.set(p[3] || 1, p[4] || 1, p[5] || 1); dummy.rotation.set(0, p[6] || 0, 0); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (p[7]) im.setColorAt(i, new THREE.Color(p[7])); });
    scene.add(im); return im;
  };

  const canvasTex = (w, h, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); } return t; };
  const grass = canvasTex(1024, 1024, g => { g.fillStyle = '#6a9c3c'; g.fillRect(0, 0, 1024, 1024); for (let i = 0; i < 24000; i++) { g.fillStyle = ['#5c8c33', '#78a845', '#649638', '#83ad4c'][i % 4]; g.fillRect(rnd(0, 1020), rnd(0, 1020), 2, rnd(3, 9)); } }, 60);
  const ground = mesh(new THREE.PlaneGeometry(400, 400), mat(0xffffff, { map: grass }), 0, 0.08, 0); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;

  // highway in front of the hills, and a link road up to the end of the track
  const asphalt = mat(0x40454f), paint = mat(0xf4f1e4), yellow = mat(0xffc928), ZH = 9, XL = 8.6;
  mesh(box(160, 0.06, 1.9), asphalt, 0, 0.11, ZH);
  // one smooth road from the end of the track down to the highway
  const link = new THREE.CatmullRomCurve3([[7, 0.34, 0], [8.2, 0.24, 0.5], [8.8, 0.16, 2.5], [8.8, 0.15, 6], [9.6, 0.15, ZH]].map(p => new THREE.Vector3(...p)));
  const strip = (w, up, m, off = 0) => { const P = [], I = []; for (let i = 0; i <= 60; i++) { const p = link.getPointAt(i / 60), t = link.getTangentAt(i / 60); for (const e of [-w / 2, w / 2]) P.push(p.x - t.z * (e + off), p.y + up, p.z + t.x * (e + off)); if (i < 60) { const q = i * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); mesh(g, m, 0, 0, 0); };
  asphalt.side = paint.side = THREE.DoubleSide; strip(1.9, 0, asphalt); strip(0.08, 0.02, paint, 0.86); strip(0.08, 0.02, paint, -0.86);
  { const ds = []; for (let i = 0; i < 40; i++) { const u = i / 40 + 0.01, p = link.getPointAt(u), t = link.getTangentAt(u); ds.push([p.x, p.y + 0.03, p.z, 1, 1, 1, Math.atan2(-t.z, t.x)]); } many(box(0.55, 0.02, 0.07), yellow, ds); }
  const marks = []; for (let x = -70; x <= 70; x += 1.5) marks.push([x, 0.15, ZH]);
  many(box(0.75, 0.02, 0.07), yellow, marks);
  for (const z of [ZH - 0.86, ZH + 0.86]) mesh(box(160, 0.02, 0.08), paint, 0, 0.15, z);

  // ring road: highway (south), west road, north road and east road, all straight and joined
  const x0 = -30, x1 = 28, z0 = -26, z1 = 9, rr = 3.5, loop = [], seg = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5); for (let i = 0; i < n; i++) loop.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
  const arc = (cx, cz, a0, a1) => { for (let i = 0; i < 8; i++) { const a = (a0 + (a1 - a0) * i / 8) * Math.PI / 180; loop.push([cx + rr * Math.cos(a), cz + rr * Math.sin(a)]); } };
  seg([x0 + rr, z1], [x1 - rr, z1]); arc(x1 - rr, z1 - rr, 90, 0); seg([x1, z1 - rr], [x1, z0 + rr]); arc(x1 - rr, z0 + rr, 0, -90);
  seg([x1 - rr, z0], [x0 + rr, z0]); arc(x0 + rr, z0 + rr, -90, -180); seg([x0, z0 + rr], [x0, z1 - rr]); arc(x0 + rr, z1 - rr, 180, 90);
  { const out = { road: [[], []], edge: [[], []] }, dsh = [], n = loop.length;
    const quad = (A, off, w, y, a, b, tx, tz) => { const l = Math.hypot(tx, tz) + 1e-6, ox = -tz / l, oz = tx / l, P = A[0], I = A[1], q = P.length / 3;
      P.push(a[0] + ox * (off - w / 2), y, a[1] + oz * (off - w / 2), a[0] + ox * (off + w / 2), y, a[1] + oz * (off + w / 2), b[0] + ox * (off - w / 2), y, b[1] + oz * (off - w / 2), b[0] + ox * (off + w / 2), y, b[1] + oz * (off + w / 2)); I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); };
    for (let i = 0; i < n; i++) { const a = loop[i], b = loop[(i + 1) % n]; if (a[1] > 8.4 && b[1] > 8.4) continue; const tx = b[0] - a[0], tz = b[1] - a[1];
      quad(out.road, 0, 1.9, 0.155, a, b, tx, tz); quad(out.edge, 0.86, 0.08, 0.162, a, b, tx, tz); quad(out.edge, -0.86, 0.08, 0.162, a, b, tx, tz);
      if (a[1] < 8) dsh.push([(a[0] + b[0]) / 2, 0.17, (a[1] + b[1]) / 2, 1, 1, 1, Math.atan2(-tz, tx)]); }
    for (const [A, m] of [[out.road, asphalt], [out.edge, paint]]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A[0], 3)); g.setIndex(A[1]); g.computeVertexNormals(); mesh(g, m, 0, 0, 0); }
    many(box(0.75, 0.02, 0.07), yellow, dsh); }
  const route = new THREE.CatmullRomCurve3(loop.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal'), routeLen = route.getLength();

  // street lamps
  const poles = [], bulbs = [];
  for (let x = -24; x <= 24; x += 4) { poles.push([x, 0.9, ZH + 1.7]); bulbs.push([x, 1.8, ZH + 1.55]); }
  many(new THREE.CylinderGeometry(0.05, 0.07, 1.7, 5), mat(0x5b6270), poles);
  const bulbMat = mat(0xfff3c4, { emissive: 0xffcc55, emissiveIntensity: 0.2 });
  many(new THREE.SphereGeometry(0.14, 8, 6), bulbMat, bulbs);

  // town: textured houses with windows, doors, tiled gable roofs and chimneys
  const facade = (wall, night) => canvasTex(128, 128, g => {
    g.fillStyle = night ? '#000' : wall; g.fillRect(0, 0, 128, 128);
    if (!night) for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(90,60,40,.07)'; g.fillRect(rnd(0, 126), rnd(0, 126), 3, 2); }
    for (const y of [16, 66]) for (const x of [14, 52, 90]) {
      if (y === 66 && x === 52) { if (!night) { g.fillStyle = '#6b4128'; g.fillRect(52, 74, 24, 54); } continue; }
      if (!night) { g.fillStyle = '#f7f3ea'; g.fillRect(x - 3, y - 3, 30, 36); g.fillStyle = '#8a6a50'; g.fillRect(x - 5, y + 32, 34, 4); }
      g.fillStyle = night ? '#ffc766' : '#3d5874'; g.fillRect(x, y, 24, 30);
      g.fillStyle = night ? '#000' : '#f7f3ea'; g.fillRect(x + 11, y, 2, 30); g.fillRect(x, y + 14, 24, 2);
    }
  });
  const tiles = canvasTex(64, 64, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#b9b2ac'; for (let y = 0; y < 64; y += 8) { g.fillRect(0, y, 64, 2); for (let x = (y % 16) / 2; x < 64; x += 8) g.fillRect(x, y, 1, 8); } });
  const gable = new THREE.Shape(); gable.moveTo(-0.58, 0); gable.lineTo(0.58, 0); gable.lineTo(0, 0.55); gable.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(gable, { depth: 1.14, bevelEnabled: false }); roofGeo.translate(0, 0, -0.57);
  const night = facade('#000', true), styles = ['#e8d9b8', '#c9775a', '#dfe3e6', '#d8b27a'].map(c => mat(0xffffff, { map: facade(c), emissiveMap: night, emissive: 0xffffff, emissiveIntensity: 0, flatShading: false }));
  const lots = [[], [], [], []], roofs = [], chimneys = [];
  const house = (x, z) => {
    const w = rnd(1.3, 1.9), h = rnd(1.1, 1.8), d = rnd(1.1, 1.5);
    lots[Math.floor(rnd(0, 3.99))].push([x, h / 2 + 0.08, z, w, h, d]);
    roofs.push([x, h + 0.08, z, w, 1, d, 0, ['#a8452f', '#5a6472', '#7d4b34'][roofs.length % 3]]);
    chimneys.push([x + w / 4, h + 0.55, z]);
  };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) house(11.2 + i * 2.8 + rnd(-0.3, 0.3), -5 + j * 4 + rnd(-0.5, 0.5));
  for (let i = 0; i < 10; i++) house(-24 + i * 5.2 + rnd(-0.4, 0.4), -22.3 + rnd(-0.2, 0.3));
  for (let j = 0; j < 5; j++) house(-26.4, -19 + j * 4.4 + rnd(-0.3, 0.3));
  lots.forEach((l, i) => many(box(1, 1, 1), styles[i], l));
  many(roofGeo, mat(0xffffff, { map: tiles }), roofs);
  many(box(0.18, 0.5, 0.18), mat(0x8c5a48), chimneys);

  // countryside trees and a lake
  const pines = [];
  while (pines.length < 220) {
    const x = rnd(-45, 45), z = rnd(-32, 26), s = rnd(0.5, 1.1);
    if ((x > -15 && x < 23 && z > -15 && z < 11.5) || Math.abs(z - ZH) < 2.6 || (x > -27 && x < 11 && z > -17 && z < 8) || Math.abs(x + 30) < 2.6 || Math.abs(x - 28) < 2.6 || Math.abs(z + 24) < 4.5 || (x + 40) ** 2 + (z - 2) ** 2 < 40) continue;
    pines.push([x, s, z, s * 0.7, s, s * 0.7]);
  }
  many(new THREE.ConeGeometry(1, 2, 6), mat(0x2f7d2c), pines);
  mesh(new THREE.CircleGeometry(5.5, 28), mat(0x3f9bd8, { roughness: 0.25, flatShading: false }), -40, 0.1, 2).rotation.x = -Math.PI / 2;

  // broadleaf trees along the highway
  const crowns = [], stems = [];
  for (let x = -38; x <= 38; x += 3.1) { if (Math.abs(x - 8.6) < 2) continue; const s = rnd(0.55, 0.85), z = 12.4 + rnd(-0.4, 0.8); stems.push([x, 0.6, z]); crowns.push([x, 1.35 + s / 2, z, s, s * 1.1, s, rnd(0, 6), ['#4f8a2e', '#6a9a30', '#3f7a2c'][crowns.length % 3]]); }
  many(new THREE.CylinderGeometry(0.09, 0.13, 1.1, 6), mat(0x6b4a2f), stems);
  many(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff), crowns);

  // windmills
  const white = mat(0xf2f4f8), rotors = [];
  for (const [x, z] of [[18, -10], [23, -17], [-36, -8]]) {
    mesh(new THREE.CylinderGeometry(0.1, 0.24, 5, 8), white, x, 2.5, z);
    const rotor = new THREE.Group(); rotor.position.set(x, 5, z + 0.3); scene.add(rotor); rotors.push(rotor);
    for (let k = 0; k < 3; k++) { const arm = new THREE.Group(); arm.rotation.z = k * Math.PI * 2 / 3; mesh(box(0.2, 2.2, 0.05), white, 0, 1.1, 0, arm); rotor.add(arm); }
  }

  // a few cars so the world feels alive: some go round each way
  const cars = [];
  ['#2f6fe0', '#f0b429', '#38a169', '#f4f4f4', '#8b5cf6', '#ef7d2d', '#19b8c9'].forEach((c, i) => {
    const car = new THREE.Group(); mesh(box(1.5, 0.36, 0.78), mat(c), 0, 0.42, 0, car); mesh(box(0.8, 0.32, 0.7), mat(0x1a2436), -0.1, 0.74, 0, car);
    for (const x of [-0.48, 0.48]) mesh(box(0.34, 0.34, 0.86), mat(0x14171d), x, 0.3, 0, car);
    scene.add(car); cars.push({ car, u: i / 7, dir: i % 3 === 0 ? -1 : 1 });
  });
  return {
    update(dt) {
      for (const v of cars) { v.u = (v.u + v.dir * dt * 4.2 / routeLen + 1) % 1; const p = route.getPointAt(v.u), t = route.getTangentAt(v.u).multiplyScalar(v.dir), x = p.x - t.z * 0.45, z = p.z + t.x * 0.45; v.car.position.set(x, 0, z); v.car.rotation.y = Math.atan2(-t.z, t.x); }
      rotors.forEach(r => r.rotation.z -= dt * 1.1);
    },
    setEvening(on) { bulbMat.emissiveIntensity = on ? 2.4 : 0.2; styles.forEach(m => m.emissiveIntensity = on ? 1.3 : 0); }
  };
}
