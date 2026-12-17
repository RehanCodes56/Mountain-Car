/* The world around the track: ground, highway with traffic, town, windmills, mountains, evening mode. */
import * as THREE from 'three';
import { buildMountain, PEAK } from '/static/mountain.js';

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

  const canvasTex = (w, h, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); } return t; };
  const grass = canvasTex(256, 256, g => { g.fillStyle = '#6a9c3c'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { g.fillStyle = ['#5c8c33', '#78a845', '#649638', '#83ad4c'][i % 4]; g.fillRect(rnd(0, 254), rnd(0, 254), 2, rnd(2, 5)); } }, 60);
  const ground = mesh(new THREE.PlaneGeometry(400, 400), mat(0xffffff, { map: grass }), 0, 0.08, 0); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;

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
  lots.forEach((l, i) => many(box(1, 1, 1), styles[i], l));
  many(roofGeo, mat(0xffffff, { map: tiles }), roofs);
  many(box(0.18, 0.5, 0.18), mat(0x8c5a48), chimneys);

  // countryside trees and a lake
  const pines = [];
  while (pines.length < 220) {
    const x = rnd(-45, 45), z = rnd(-32, 26), s = rnd(0.5, 1.1);
    if ((x > -15 && x < 23 && z > -15 && z < 11.5) || Math.abs(z - ZH) < 2.6 || Math.hypot(x - PEAK.x, z - PEAK.z) < PEAK.R || (x + 22) ** 2 + (z - 2) ** 2 < 40) continue;
    pines.push([x, s, z, s * 0.7, s, s * 0.7]);
  }
  many(new THREE.ConeGeometry(1, 2, 6), mat(0x2f7d2c), pines);
  mesh(new THREE.CircleGeometry(5.5, 28), mat(0x3f9bd8, { roughness: 0.25, flatShading: false }), -22, 0.1, 2).rotation.x = -Math.PI / 2;

  // mountain range: one continuous ridged mesh with forest, rock and snow by height
  const NA = 220, NR = 18, mp = [], mc = [], mi = [], tint = new THREE.Color();
  const noise = (a, r) => Math.abs(Math.sin(a * 7 + r * 3)) * 0.45 + Math.abs(Math.sin(a * 17 - r * 9)) * 0.3 + Math.abs(Math.sin(a * 37 + r * 19)) * 0.15 + Math.abs(Math.sin(a * 83 - r * 41)) * 0.07;
  for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
    const a = i / NA * Math.PI * 2, t = j / NR, r = 46 + t * 48, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const open = Math.max(0, Math.min(1, (22 - z) / 30));                  // keep the camera side flat
    const h = Math.pow(Math.sin(t * Math.PI), 1.6) * (3 + 15 * noise(a, t)) * open;
    mp.push(x, h, z);
    const k = h + Math.sin(a * 61 + t * 47) * 0.9;
    tint.set(k > 11.5 ? '#f3f6fa' : k > 7 ? '#7d7f86' : k > 4 ? '#6f7360' : k > 1.2 ? '#3f6b38' : '#649638'); mc.push(tint.r, tint.g, tint.b);
    if (i < NA && j < NR) { const p = j * (NA + 1) + i, q = p + NA + 1; mi.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setAttribute('color', new THREE.Float32BufferAttribute(mc, 3)); mg.setIndex(mi); mg.computeVertexNormals();
  mesh(mg, mat(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), 0, 0, 0);

  // broadleaf trees along the highway
  const crowns = [], stems = [];
  for (let x = -38; x <= 38; x += 3.1) { if (Math.abs(x - 8.6) < 2) continue; const s = rnd(0.55, 0.85), z = 12.4 + rnd(-0.4, 0.8); stems.push([x, 0.6, z]); crowns.push([x, 1.35 + s / 2, z, s, s * 1.1, s, rnd(0, 6), ['#4f8a2e', '#6a9a30', '#3f7a2c'][crowns.length % 3]]); }
  many(new THREE.CylinderGeometry(0.09, 0.13, 1.1, 6), mat(0x6b4a2f), stems);
  many(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff), crowns);

  const mountain = buildMountain(scene);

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
      mountain.update(dt);
      for (const t of traffic) { const p = t.car.position; p.x += t.v * dt; if (p.x > 45) p.x = -45; else if (p.x < -45) p.x = 45; }
      rotors.forEach(r => r.rotation.z -= dt * 1.1);
    },
    setEvening(on) { bulbMat.emissiveIntensity = on ? 2.4 : 0.2; styles.forEach(m => m.emissiveIntensity = on ? 1.3 : 0); head.emissiveIntensity = on ? 2 : 0.6; }
  };
}
