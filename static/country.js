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

  const ground = mesh(new THREE.PlaneGeometry(400, 400), mat(0x62ad33), 0, 0.08, 0); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;

  // highway in front of the hills, and a link road up to the end of the track
  const asphalt = mat(0x3b404a), paint = mat(0xf4f1e4), ZH = 9, XL = 8.6;
  mesh(box(160, 0.06, 2.6), asphalt, 0, 0.11, ZH);
  mesh(box(1.9, 0.06, ZH), asphalt, XL, 0.115, ZH / 2);
  mesh(box(XL - 6.8, 0.3, 1.9), asphalt, (XL + 6.8) / 2, 0.15, 0);
  const marks = []; for (let x = -70; x <= 70; x += 2) marks.push([x, 0.15, ZH]);
  many(box(1, 0.02, 0.09), paint, marks);
  for (const z of [ZH - 1.15, ZH + 1.15]) mesh(box(160, 0.02, 0.08), paint, 0, 0.15, z);

  // street lamps
  const poles = [], bulbs = [];
  for (let x = -24; x <= 24; x += 4) { poles.push([x, 0.9, ZH + 1.7]); bulbs.push([x, 1.8, ZH + 1.55]); }
  many(new THREE.CylinderGeometry(0.05, 0.07, 1.7, 5), mat(0x5b6270), poles);
  const bulbMat = mat(0xfff3c4, { emissive: 0xffcc55, emissiveIntensity: 0.2 });
  many(new THREE.SphereGeometry(0.14, 8, 6), bulbMat, bulbs);

  // town: houses beside the link road and behind the hills
  const walls = [], roofs = [], windows = [], W = ['#f3e3c3', '#e9a178', '#cfe0ee', '#f6f1e7', '#d9c2e0'], R = ['#b4432f', '#3f5b7a', '#8a5a3b'];
  const house = (x, z) => {
    const w = rnd(1, 1.7), h = rnd(0.8, 1.9), d = rnd(1, 1.5);
    walls.push([x, h / 2, z, w, h, d, 0, W[walls.length % 5]]);
    roofs.push([x, h + 0.35, z, w * 0.76, 0.7, d * 0.76, 0, R[roofs.length % 3]]);
    for (let y = 0.45; y < h - 0.1; y += 0.6) for (const dx of [-w / 4, w / 4]) windows.push([x + dx, y, z + d / 2 + 0.01]);
  };
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) house(11 + i * 2.4 + rnd(-0.3, 0.3), -5 + j * 4 + rnd(-0.5, 0.5));
  for (let i = 0; i < 14; i++) for (let j = 0; j < 2; j++) house(-15 + i * 2.5 + rnd(-0.4, 0.4), -10 - j * 3.4 + rnd(-0.5, 0.5));
  many(box(1, 1, 1), mat(0xffffff), walls);
  const roofGeo = new THREE.ConeGeometry(1, 1, 4); roofGeo.rotateY(Math.PI / 4);
  many(roofGeo, mat(0xffffff), roofs);
  const winMat = mat(0x35507a, { emissive: 0xffc25a, emissiveIntensity: 0 });
  many(box(0.24, 0.3, 0.02), winMat, windows);

  // countryside trees and a lake
  const pines = [];
  while (pines.length < 220) {
    const x = rnd(-45, 45), z = rnd(-32, 26), s = rnd(0.5, 1.1);
    if ((x > -15 && x < 23 && z > -15 && z < 11.5) || Math.abs(z - ZH) < 2.6 || (x + 22) ** 2 + (z - 2) ** 2 < 40) continue;
    pines.push([x, s, z, s * 0.7, s, s * 0.7]);
  }
  many(new THREE.ConeGeometry(1, 2, 6), mat(0x2f7d2c), pines);
  mesh(new THREE.CircleGeometry(5.5, 28), mat(0x3f9bd8, { roughness: 0.25, flatShading: false }), -22, 0.1, 2).rotation.x = -Math.PI / 2;

  // mountain ring on the horizon
  const peaks = [], caps = [];
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2, r = rnd(62, 74), h = rnd(9, 19), w = rnd(9, 15), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 20) continue;                               // keep the camera side open
    peaks.push([x, h / 2, z, w, h, w]); caps.push([x, h * 0.86, z, w * 0.29, h * 0.29, w * 0.29]);
  }
  const cone = new THREE.ConeGeometry(1, 1, 7);
  many(cone, mat(0x6f8899), peaks); many(cone, mat(0xf4f8fc), caps);

  // windmills
  const white = mat(0xf2f4f8), rotors = [];
  for (const [x, z] of [[-19, -9], [-23, -15], [22, -13]]) {
    mesh(new THREE.CylinderGeometry(0.1, 0.24, 5, 8), white, x, 2.5, z);
    const rotor = new THREE.Group(); rotor.position.set(x, 5, z + 0.3); scene.add(rotor); rotors.push(rotor);
    for (let k = 0; k < 3; k++) { const arm = new THREE.Group(); arm.rotation.z = k * Math.PI * 2 / 3; mesh(box(0.2, 2.2, 0.05), white, 0, 1.1, 0, arm); rotor.add(arm); }
  }

  // traffic
  const glass = mat(0x1a2436), tyre = mat(0x14171d), head = mat(0xfff7d6, { emissive: 0xffeaa0, emissiveIntensity: 0.6 }), traffic = [];
  ['#2f6fe0', '#f0b429', '#38a169', '#f4f4f4', '#8b5cf6', '#ef7d2d'].forEach((c, i) => {
    const car = new THREE.Group(), dir = i % 2 ? 1 : -1;
    mesh(box(1.5, 0.36, 0.78), mat(c), 0, 0.42, 0, car); mesh(box(0.8, 0.32, 0.7), glass, -0.1, 0.74, 0, car);
    for (const x of [-0.48, 0.48]) mesh(box(0.34, 0.34, 0.86), tyre, x, 0.3, 0, car);
    mesh(box(0.05, 0.1, 0.6), head, 0.77, 0.45, 0, car);
    car.rotation.y = dir > 0 ? 0 : Math.PI; car.position.set(-40 + i * 14, 0, ZH - dir * -0.6); scene.add(car);
    traffic.push({ car, v: dir * (2 + (i % 3) * 0.5) });
  });

  return {
    update(dt) {
      for (const t of traffic) { const p = t.car.position; p.x += t.v * dt; if (p.x > 45) p.x = -45; else if (p.x < -45) p.x = 45; }
      rotors.forEach(r => r.rotation.z -= dt * 1.1);
    },
    setEvening(on) { bulbMat.emissiveIntensity = on ? 2.4 : 0.2; winMat.emissiveIntensity = on ? 1.6 : 0; head.emissiveIntensity = on ? 2 : 0.6; }
  };
}
