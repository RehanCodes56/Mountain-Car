/* 3D low-poly diorama for Mountain Car (three.js). It only draws what Python computed. */
import * as THREE from 'three';
import { OrbitControls } from '/static/OrbitControls.js';
import { buildCountry } from '/static/country.js';

export const hill = x => 0.38 * Math.sin(3 * x) + 0.45;      // same curve as the Python environment
const SX = 7, SY = 4.2;                                       // world scale of the track
const wx = x => x * SX, wy = x => hill(x) * SY;
const slope = x => Math.atan((SY * 0.38 * 3 * Math.cos(3 * x)) / SX);
const LIFT = 0.03;
const XMIN = -13.4, XMAX = 7.2, ZMAX = 6.6, BASE = -2.2;      // size of the floating island
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const col = h => new THREE.Color(h);

function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
function roundedBox(w, h, d, r, bevel = 0.05) {
  const g = new THREE.ExtrudeGeometry(roundedShape(w, h, r), { depth: d, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -d / 2); return g;
}
function checkerTexture(cols, rows, a = '#1f2430', b = '#ffffff') {
  const c = document.createElement('canvas'); c.width = cols * 32; c.height = rows * 32; const g = c.getContext('2d');
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * 32, j * 32, 32, 32); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---- the island: a ridge that follows the Mountain Car curve exactly along z = 0 ---- */
function crest(X) {
  if (X >= wx(-1.2) && X <= wx(0.6)) return wy(X / SX);                 // the real track curve
  if (X < wx(-1.2)) { const u = wx(-1.2) - X, top = 4.3;                   // rocky left peak behind the wall
    return u <= 2 ? wy(-1.2) + (top - wy(-1.2)) * Math.sin(u / 2 * Math.PI / 2) : top * (1 - smooth((u - 2) / 3.4)) + 0.3 * smooth((u - 2) / 3.4); }
  const u = X - wx(0.6); return wy(0.6) * (1 - smooth(u / 3.2)) + 0.3 * smooth(u / 3.2);
}
const prof = Z => { const a = Math.abs(Z); return a <= 0.95 ? 1 : Math.exp(-(((a - 0.95) / 1.7) ** 2)); };
function baseH(X, Z) {                                     // smooth shape of the mountain, track at Z = 0
  const c = crest(Math.max(wx(-1.2) - 1.7, Math.min(XMAX, X))), lane = c - 0.31, az = Math.abs(Z);
  const edge = smooth((10.5 - X) / 6) * smooth((X + 31) / 8) * smooth((Z + 34) / 8);
  if (Z > 0) return lane * (1 - smooth((az - 1.2) / 5.6) * 1) * (X > XMAX - 0.5 ? smooth((10.5 - X) / 3) : 1);
  const peak = 0.4 + 18 * Math.exp(-(((X + 6) / 10.5) ** 2) - ((Z + 18) / 9.5) ** 2);
  const t = smooth((az - 1.2) / 8);
  return lane * (1 - t) * smooth((X + 22) / 9) + peak * t * edge;
}
// the road that climbs from behind the barrier towards the summit
const CLIMB = new THREE.CatmullRomCurve3([[-10.3, 0], [-13.5, -2.5], [-11, -5.5], [-4, -5.6], [2, -7.5], [1, -11], [-5, -11], [-10, -12.5], [-9.5, -15], [-6, -15.5]].map(p => new THREE.Vector3(p[0], 0, p[1])));
const BENCH = CLIMB.getSpacedPoints(160).map(p => { p.y = baseH(p.x, p.z); return p; });
function terrainH(X, Z) {
  let h = baseH(X, Z);
  if (Z < -1.2) {
    const rough = Math.abs(Math.sin(X * 0.9 + Z * 0.4)) * 0.5 + Math.abs(Math.sin(X * 0.37 - Z * 1.1)) * 0.35 + Math.abs(Math.sin(X * 2.1 + Z * 1.7)) * 0.15 - 0.5;
    h += rough * Math.min(2.6, h * 0.22) * smooth((-Z - 2) / 4);
    let d = 9, y = 0; for (const p of BENCH) { const q = Math.hypot(p.x - X, p.z - Z); if (q < d) { d = q; y = p.y; } }
    if (d < 2) h += (y - 0.08 - h) * Math.min(1, (2 - d) / 0.9);
  }
  return Math.max(0.12, h);
}

/* ------------------------------------------------------------------ main scene */
export class World {
  constructor(canvas) {
    this.canvas = canvas; this.quality = 2; this.dprBase = window.devicePixelRatio || 1; this.shadowEvery = 2; this.follow = false; this.t = 0; this.celebrate = 0; this.offx = 0.1; this.offxTarget = 0.1;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02; r.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.Fog(0xaabfd6, 38, 118);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 220); this.homePos = new THREE.Vector3(7, 15, 34); this.camera.position.copy(this.homePos);
    this.lookAt = new THREE.Vector3(-2.6, 4.8, -4);
    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.target.copy(this.lookAt); c.enableDamping = true; c.dampingFactor = 0.07; c.enablePan = false; c.minDistance = 9; c.maxDistance = 50;
    c.maxPolarAngle = Math.PI * 0.47; c.minPolarAngle = 0.2;
    this.buildLights(); this.buildTerrain(); this.buildScenery(); this.buildFlag(); this.buildCar(); this.buildTrail(); this.buildConfetti(); this.buildClouds(); this.country = buildCountry(this.scene, wx);
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement || canvas); this.resize();
    this.setCar(-0.5, 0, 1);
    this.confetti.visible = true; this.renderer.compile(this.scene, this.camera); this.confetti.visible = false;   // pre-compile shaders: no hitch at the first goal
  }
  buildLights() {
    const s = this.scene; s.add(new THREE.HemisphereLight(0xbfd4f2, 0x8f8660, 1.0));
    const d = new THREE.DirectionalLight(0xffc178, 2.9); d.position.set(-17, 12, 11); d.castShadow = true;
    d.shadow.mapSize.set(1024, 1024); Object.assign(d.shadow.camera, { left: -21, right: 14, top: 13, bottom: -13, near: 1, far: 70 });
    d.shadow.bias = -0.0005; d.shadow.normalBias = 0.04; d.shadow.radius = 4; s.add(d); this.sun = d;
    const fill = new THREE.DirectionalLight(0xc3d6ff, 0.5); fill.position.set(8, 6, 16); s.add(fill);
  }
  buildTerrain() {
    const nx = 120, nz = 110, dx = 41.5 / nx, dz = 41.6 / (nz - 1), V = [], rand = rng(11);
    for (let i = 0; i <= nx; i++) { V[i] = []; for (let j = 0; j < nz; j++) { const X = -31 + i * dx, Z = -34 + j * dz; V[i][j] = new THREE.Vector3(X, terrainH(X, Z), Z); } }
    const pos = [], colr = [];
    const tri = (a, b, c) => {
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
      const X = (a.x + b.x + c.x) / 3, Z = (a.z + b.z + c.z) / 3, H = (a.y + b.y + c.y) / 3, r = rand();
      const shoulder = Math.abs(Z) < 1.5 && X > wx(-1.2) - 1.8 && X < wx(0.6) + 1.2, y = H + (r - 0.5) * 1.6;
      const k = col(shoulder ? (r < 0.5 ? '#b4a47c' : '#a89871') : y > 12 ? (n.y > 0.55 ? '#f5f8fc' : '#cdd3da') : y > 8 ? '#948b84' : y > 5.5 && n.y < 0.85 ? '#917b63' : r < 0.33 ? '#768040' : r < 0.66 ? '#838b49' : '#6a753a');
      k.offsetHSL(0, 0, (rand() - 0.5) * 0.05);
      for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); colr.push(k.r, k.g, k.b); }
    };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz - 1; j++) {
      const a = V[i][j], b = V[i + 1][j], c = V[i + 1][j + 1], d = V[i][j + 1];
      if ((i + j) % 2) { tri(a, d, b); tri(b, d, c); } else { tri(a, d, c); tri(a, c, b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.computeVertexNormals();
    const nor = g.attributes.normal, sum = new Map(), key = i => pos[i * 3].toFixed(3) + ',' + pos[i * 3 + 2].toFixed(3);
    for (let i = 0; i < nor.count; i++) { const k = key(i), v = sum.get(k) || new THREE.Vector3(); sum.set(k, v.add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)))); }
    for (let i = 0; i < nor.count; i++) { const v = sum.get(key(i)).clone().normalize(); nor.setXYZ(i, v.x, v.y, v.z); }
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: false, roughness: 0.95, side: THREE.DoubleSide }));
    m.castShadow = m.receiveShadow = true; this.scene.add(m);
    this.buildRoad();
    // climbing road (closed to our car by the barrier) and a forest on the slopes: no other vehicles
    const rib = (off, w, up, color) => { const P = [], I = []; for (let i = 0; i <= 300; i++) { const u = i / 300, p = CLIMB.getPointAt(u), t = CLIMB.getTangentAt(u), y = terrainH(p.x, p.z) + up;
        for (const e of [off - w / 2, off + w / 2]) P.push(p.x - t.z * e, y, p.z + t.x * e); if (i < 300) { const q = i * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rg.setIndex(I); rg.computeVertexNormals();
      this.scene.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }))); };
    rib(0, 1.7, 0.16, 0x343944); rib(0.74, 0.08, 0.18, 0xf4f1e4); rib(-0.74, 0.08, 0.18, 0xf4f1e4); rib(0, 0.08, 0.18, 0xffc928);
    const steel = new THREE.MeshStandardMaterial({ color: 0xd5dbe3, metalness: 0.72, roughness: 0.26, emissive: 0x20252c });
    for (const e of [-0.92, 0.92]) { const line = []; for (let i = 0; i <= 120; i++) { const u = i / 120, p = CLIMB.getPointAt(u), t = CLIMB.getTangentAt(u); line.push(new THREE.Vector3(p.x - t.z * e, terrainH(p.x, p.z) + 0.42, p.z + t.x * e)); }
      this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 240, 0.045, 5), steel)); }
    const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(0.6, 1.7, 6), new THREE.MeshStandardMaterial({ color: 0x4a5f35, flatShading: true }), 420), d = new THREE.Object3D(), rn = rng(23);
    for (let n = 0, tries = 0; n < 420 && tries < 9000; tries++) {
      const X = -29 + rn() * 38, Z = -32 + rn() * 29, h = terrainH(X, Z), sc = 0.5 + rn() * 0.6;
      if (h < 0.3 || h > 8 || BENCH.some(p => Math.hypot(p.x - X, p.z - Z) < 1.7)) continue;
      d.position.set(X, h + 0.75 * sc, Z); d.scale.setScalar(sc); d.updateMatrix(); pines.setMatrixAt(n++, d.matrix); pines.count = n;
    }
    this.scene.add(pines);
    // checkered finish zone across the road
    const n = 24, p = [], uv = [], idx = [], x0 = 0.5, x1 = 0.6;
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; p.push(wx(x), wy(x) + 0.02, -0.9, wx(x), wy(x) + 0.02, 0.9); uv.push(i / n, 0, i / n, 1); if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); bg.setIndex(idx); bg.computeVertexNormals();
    const fin = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ map: checkerTexture(2, 6), roughness: 0.9, side: THREE.DoubleSide })); fin.receiveShadow = true; this.scene.add(fin);
  }
  buildRoad() {
    const N = 260, x0 = wx(-1.2) - 1.7, x1 = XMAX, hw = 0.95, th = 0.34, top = [], uv = [], idx = [], side = [], sidx = [];
    for (let i = 0; i <= N; i++) { const X = x0 + (x1 - x0) * i / N, y = crest(X);
      top.push(X, y, -hw, X, y, hw); uv.push(i / N * 26, 0, i / N * 26, 1);
      side.push(X, y, -hw, X, y - th, -hw, X, y, hw, X, y - th, hw);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); const b = i * 4; sidx.push(b, b + 1, b + 4, b + 1, b + 5, b + 4, b + 2, b + 6, b + 3, b + 3, b + 6, b + 7); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const k = c.getContext('2d');
    k.fillStyle = '#40454f'; k.fillRect(0, 0, 256, 64); k.fillStyle = '#4a505b'; for (let i = 0; i < 90; i++) k.fillRect(Math.random() * 256, Math.random() * 64, 4, 2);
    k.fillStyle = '#f4f1e4'; k.fillRect(0, 3, 256, 3); k.fillRect(0, 58, 256, 3); k.fillStyle = '#ffc928'; k.fillRect(8, 30, 130, 4);
    // red and white kerbs on both edges, and a solid barrier where the car's left limit is
    const paintR = new THREE.MeshStandardMaterial({ color: 0xd62f2f, roughness: 0.6 }), paintW = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.6 });
    const block = (X, z, w, h, d, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(X, crest(X) + h / 2, z); o.rotation.z = Math.atan2(crest(X + 0.1) - crest(X - 0.1), 0.2); o.castShadow = true; this.scene.add(o); };
    for (let i = 0, X = x0; X < wx(0.6) + 0.5; i++, X += 0.32) for (const z of [-0.9, 0.9]) block(X, z, 0.34, 0.09, 0.14, i % 2 ? paintR : paintW);
    for (let k = 0; k < 6; k++) block(wx(-1.2) - 1.55, -0.8 + k * 0.32, 0.26, 0.85, 0.32, k % 2 ? paintR : paintW);
    const rail = new THREE.MeshStandardMaterial({ color: 0xd5dbe3, metalness: 0.72, roughness: 0.26, emissive: 0x20252c }), pts = [];
    for (let i = 0; i <= 60; i++) { const X = x0 + (x1 - x0) * i / 60; pts.push(new THREE.Vector3(X, crest(X) + 0.34, -1.04)); }
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.05, 5), rail));
    for (let i = 0; i <= 60; i += 3) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.07), rail); post.position.set(pts[i].x, pts[i].y - 0.17, -1.04); this.scene.add(post); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 4;
    const road = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide })); road.receiveShadow = true; this.scene.add(road);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(side, 3)); sg.setIndex(sidx); sg.computeVertexNormals();
    const wall = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: 0x6f747d, roughness: 1, side: THREE.DoubleSide })); wall.castShadow = wall.receiveShadow = true; this.scene.add(wall);
  }
  buildScenery() {
    const rand = rng(7), trees = [];
    for (let t = 0; t < 6000 && trees.length < 75; t++) {
      const X = XMIN + 1 + rand() * (XMAX - XMIN - 2), Z = (rand() * 2 - 1) * (ZMAX - 0.8);
      if (Z > 0 ? Z < 4.2 : Z > -2.6) continue;                         // keep the road and the view of the car clear
      const H = terrainH(X, Z); if (H > 1.45 || H < 0.1 || (X < -8 && H > 1.0)) continue;
      if (trees.some(q => (q.X - X) ** 2 + (q.Z - Z) ** 2 < 0.9)) continue; trees.push({ X, Z, H, s: 0.42 + rand() * 0.42 });
    }
    const coneG = new THREE.ConeGeometry(1, 1.9, 6, 1), trunkG = new THREE.CylinderGeometry(0.13, 0.17, 0.7, 5);
    const cones = new THREE.InstancedMesh(coneG, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 }), trees.length * 3);
    const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x6b4a2f, flatShading: true, roughness: 1 }), trees.length);
    const greens = ['#51663a', '#5d7240', '#465a33', '#697c45'].map(col), M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    trees.forEach((t, i) => { q.setFromEuler(new THREE.Euler(0, rand() * 6, 0)); const g = greens[Math.floor(rand() * 4)];
      ps.set(t.X, t.H + 0.35 * t.s, t.Z); sc.set(t.s * 0.9, t.s, t.s * 0.9); M.compose(ps, q, sc); trunks.setMatrixAt(i, M);
      for (let k = 0; k < 3; k++) { const r = (1 - 0.24 * k) * t.s; ps.set(t.X, t.H + (0.75 + k * 0.72) * t.s, t.Z); sc.set(r, t.s * (1 - 0.1 * k), r); M.compose(ps, q, sc); cones.setMatrixAt(i * 3 + k, M); cones.setColorAt(i * 3 + k, g); } });
    cones.castShadow = trunks.castShadow = true; cones.receiveShadow = true; this.scene.add(cones, trunks);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xc7c1b6, flatShading: true, roughness: 1 });
    for (let t = 0, n = 0; t < 400 && n < 14; t++) {
      const X = XMIN + 1.5 + rand() * (XMAX - XMIN - 3), Z = (rand() * 2 - 1) * (ZMAX - 1); if (Math.abs(Z) < 2.4 || (Z > 0 && Z < 4)) continue;
      const H = terrainH(X, Z); if (H > 1.3) continue; const s = 0.35 + rand() * 0.6, r = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rockMat);
      r.position.set(X, H + s * 0.3, Z); r.scale.set(1.3, 0.85, 1); r.rotation.set(rand() * 3, rand() * 6, rand() * 3); r.castShadow = r.receiveShadow = true; this.scene.add(r); n++;
    }
  }
  buildFlag() {
    const g = new THREE.Group(), x = 0.5, z = -1.45;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.5, 10), new THREE.MeshStandardMaterial({ color: 0xe9edf5, roughness: 0.4, metalness: 0.3 }));
    pole.position.y = 1.25; pole.castShadow = true; g.add(pole);
    this.cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.86, 18, 8), new THREE.MeshStandardMaterial({ map: checkerTexture(8, 5), side: THREE.DoubleSide, roughness: 0.8 }));
    this.cloth.position.set(0.7, 2.05, 0); this.cloth.castShadow = true; g.add(this.cloth);
    this.clothBase = Float32Array.from(this.cloth.geometry.attributes.position.array);
    const by = terrainH(wx(x), z) - 0.05; g.position.set(wx(x), by, z); this.scene.add(g); this.flagPos = new THREE.Vector3(wx(x), by + 2.6, z);
  }
  buildCar() {
    const car = this.car = new THREE.Group(), body = new THREE.Group();
    const red = new THREE.MeshPhysicalMaterial({ color: 0xd4232a, metalness: 0.35, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.07 });
    const white = new THREE.MeshPhysicalMaterial({ color: 0xf7f7f5, metalness: 0.1, roughness: 0.35, clearcoat: 1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x111a29, metalness: 0.3, roughness: 0.05, clearcoat: 1 });
    const black = new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.55 });
    const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    // side silhouette of a hatchback rally car, extruded across the width
    const sh = new THREE.Shape(); sh.moveTo(-2.1, 0.4); sh.lineTo(2.0, 0.4); sh.quadraticCurveTo(2.26, 0.42, 2.28, 0.62); sh.quadraticCurveTo(2.29, 0.83, 2.06, 0.89);
    sh.lineTo(1.05, 1.04); sh.lineTo(0.42, 1.58); sh.lineTo(-0.9, 1.66); sh.lineTo(-1.8, 1.16); sh.lineTo(-2.13, 1.12); sh.quadraticCurveTo(-2.28, 1.0, -2.28, 0.8); sh.lineTo(-2.28, 0.56); sh.quadraticCurveTo(-2.28, 0.4, -2.1, 0.4);
    const bg = new THREE.ExtrudeGeometry(sh, { depth: 1.76, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 4, curveSegments: 10 }); bg.translate(0, 0, -0.88);
    add(bg, red, 0, 0, 0);
    // windows (a little wider than the body so they show on the sides) + white roof
    const gs = new THREE.Shape(); gs.moveTo(1.0, 1.07); gs.lineTo(0.43, 1.575); gs.lineTo(-0.88, 1.65); gs.lineTo(-1.72, 1.17); gs.lineTo(-0.2, 1.08); gs.closePath();
    const gg = new THREE.ExtrudeGeometry(gs, { depth: 1.98, bevelEnabled: false }); gg.translate(0, 0, -0.99); add(gg, glass, 0, 0, 0);
    add(new THREE.BoxGeometry(1.45, 0.07, 1.82), white, -0.3, 1.675, 0).rotation.z = 0.045;
    // livery: white stripe on the sides and on the hood
    add(new THREE.BoxGeometry(4.15, 0.1, 2.0), white, 0, 0.66, 0);
    add(new THREE.BoxGeometry(1.1, 0.03, 0.5), white, 1.55, 0.975, 0).rotation.z = -0.146;
    // lights, grille, bumpers, mirrors, spoiler
    const lamp = new THREE.MeshStandardMaterial({ color: 0xfff7d6, emissive: 0xffeaa0, emissiveIntensity: 1.8 }), tail = new THREE.MeshStandardMaterial({ color: 0xff4040, emissive: 0xff1a1a, emissiveIntensity: 1.3 });
    for (const z of [-0.62, 0.62]) { add(new THREE.BoxGeometry(0.1, 0.17, 0.4), lamp, 2.3, 0.8, z); add(new THREE.BoxGeometry(0.08, 0.19, 0.46), tail, -2.31, 0.9, z); add(new THREE.BoxGeometry(0.2, 0.12, 0.22), red, 0.5, 1.28, z * 1.7); add(new THREE.BoxGeometry(0.06, 0.3, 0.06), black, -2.05, 1.3, z * 0.95); }
    add(new THREE.BoxGeometry(0.06, 0.18, 0.9), black, 2.3, 0.6, 0);
    add(new THREE.BoxGeometry(0.16, 0.15, 1.9), black, 2.22, 0.46, 0); add(new THREE.BoxGeometry(0.16, 0.15, 1.9), black, -2.22, 0.46, 0);
    add(new THREE.BoxGeometry(0.58, 0.07, 1.78), white, -2.12, 1.47, 0);
    car.add(body);
    // wheels with dark arches
    this.wheels = [];
    for (const [x, z] of [[-1.38, -1], [1.38, -1], [-1.38, 1], [1.38, 1]]) {
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 28), black); arch.rotation.x = Math.PI / 2; arch.position.set(x, 0.46, z * 0.99); body.add(arch);
      const w = new THREE.Group(), tire = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.34, 30), new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.75 }));
      tire.rotation.x = Math.PI / 2; tire.castShadow = true; w.add(tire);
      const rim = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, metalness: 0.8, roughness: 0.25 });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.36, 24), rim); disc.rotation.x = Math.PI / 2; w.add(disc);
      for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.02), black); sp.rotation.z = k * Math.PI / 5; sp.position.z = z * 0.185; w.add(sp); }
      w.position.set(x, 0.46, z * 0.9); car.add(w); this.wheels.push(w);
    }
    car.scale.setScalar(0.6); this.scene.add(car);
  }
  buildTrail() {
    this.N = 150; const n = this.N;
    this.trailGeo = new THREE.BufferGeometry(); this.trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 8), 4));
    const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } this.trailGeo.setIndex(idx);
    this.trail = new THREE.Mesh(this.trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false; this.scene.add(this.trail); this.hist = []; this.color = new THREE.Color(0x4f8cf5);
  }
  buildConfetti() {
    const n = 140; this.cf = { n, pos: new Float32Array(n * 3), vel: new Float32Array(n * 3), col: new Float32Array(n * 3) };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.cf.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.cf.col, 3));
    this.confetti = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, depthWrite: false })); this.confetti.frustumCulled = false; this.confetti.visible = false; this.scene.add(this.confetti);
  }
  buildClouds() {
    this.clouds = []; const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'), rand = rng(3);
    for (let i = 0; i < 28; i++) { const x = 50 + rand() * 156, y = 50 + rand() * 30, r = 18 + rand() * 30, f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, 'rgba(255,255,255,.55)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 256, 128); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (const [x, y, z, s] of [[-50, 24, -70, 30], [5, 28, -80, 38], [48, 22, -60, 26], [-20, 31, -90, 34], [72, 26, -30, 28]]) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })); m.position.set(x, y, z); m.scale.set(s, s / 2, 1); this.scene.add(m); this.clouds.push(m); }
  }
  resize() {
    const p = this.canvas.parentElement || this.canvas, w = p.clientWidth, h = p.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.zoom = Math.min(1, w / h / 1.5);   // zoom out on tall screens so the whole track fits
    this.narrow = window.matchMedia('(max-width:1180px), (max-height:560px)').matches; this.w = w; this.h = h; this.applyOffset();
  }
  applyOffset() { if (!this.w) return; this.camera.setViewOffset(this.w, this.h, this.narrow ? 0 : -this.w * this.offx, -this.h * 0.04, this.w, this.h); this.camera.updateProjectionMatrix(); }
  setCentered(on) { this.offxTarget = on ? 0 : 0.1; }
  /* graphics quality: 2 = high, 1 = medium, 0 = low (no shadows, fewer pixels). The page lowers it by itself on slow computers. */
  setQuality(q) {
    this.quality = q; this.renderer.setPixelRatio([0.75, 1, Math.min(this.dprBase, 1.5)][q]);
    this.sun.castShadow = q > 0; this.shadowEvery = q === 2 ? 2 : 3; this.resize();
    document.body.classList.toggle('lowgfx', q === 0); if (this.onQuality) this.onQuality(q);
  }
  setColor(hex) { this.color.set(hex); }                    // the trail shows which lambda is driving
  resetTrail() { this.hist = []; }
  setCar(p, v, act) {
    const x = Math.max(-1.2, Math.min(0.6, p)), Xc = wx(x), d = 1.38 * 0.6;            // d = half the wheel base (world units)
    const yF = crest(Xc + d), yR = crest(Xc - d);                                        // road height under front and rear wheels
    this.car.position.set(Xc, (yF + yR) / 2 + 0.005, 0); this.car.rotation.z = Math.atan2(yF - yR, 2 * d); this.pos = x;
    if (this.lastX !== undefined) this.wheels.forEach(w => w.rotation.z -= (wx(x) - wx(this.lastX)) / (0.46 * 0.6)); this.lastX = x;
    const last = this.hist[this.hist.length - 1];
    if (last === undefined) this.hist.push(x);
    else if (Math.abs(x - last) > 0.003) { const k = Math.ceil(Math.abs(x - last) / 0.004); for (let i = 1; i <= k; i++) this.hist.push(last + (x - last) * i / k); }
    if (this.hist.length > this.N) this.hist.splice(0, this.hist.length - this.N);
  }
  burst() {
    const c = this.cf, cols = [0xf2704f, 0xf0b429, 0x38c172, 0x4f8cf5, 0x8b6cf0, 0xffffff].map(h => new THREE.Color(h));
    for (let i = 0; i < c.n; i++) { c.pos.set([this.flagPos.x + (Math.random() - .5) * .6, this.flagPos.y, this.flagPos.z + (Math.random() - .5) * 2], i * 3);
      c.vel.set([(Math.random() - 0.5) * 5, 3 + Math.random() * 5, (Math.random() - 0.5) * 4], i * 3); const k = cols[i % cols.length]; c.col.set([k.r, k.g, k.b], i * 3); }
    this.celebrate = 1.8; this.confetti.visible = true; this.confetti.geometry.attributes.color.needsUpdate = true;
  }
  render(dt) {
    this.t += dt; const t = this.t; this.country.update(dt);
    if (Math.abs(this.offx - this.offxTarget) > 0.0005) { this.offx += (this.offxTarget - this.offx) * Math.min(1, dt * 5); this.applyOffset(); }
    this.clouds.forEach((c, i) => { c.position.x += dt * (0.25 + i * 0.04); if (c.position.x > 90) c.position.x = -90; });
    const pa = this.cloth.geometry.attributes.position, b = this.clothBase;
    for (let i = 0; i < pa.count; i++) { const x = b[i * 3], y = b[i * 3 + 1]; pa.setZ(i, Math.sin(x * 3.2 - t * 5 + y) * 0.11 * (x + 0.7) / 1.4); } pa.needsUpdate = true;
    const pos = this.trailGeo.attributes.position.array, cl = this.trailGeo.attributes.color.array, h = this.hist, n = h.length;
    for (let i = 0; i < n; i++) { const x = h[i], px = wx(x), py = wy(x) + 0.05, al = Math.pow(i / Math.max(1, n - 1), 2.2) * 0.75;
      pos.set([px, py, -0.34, px, py, 0.34], i * 6); for (let k = 0; k < 2; k++) cl.set([this.color.r, this.color.g, this.color.b, al], i * 8 + k * 4); }
    this.trailGeo.attributes.position.needsUpdate = this.trailGeo.attributes.color.needsUpdate = true; this.trailGeo.setDrawRange(0, Math.max(0, (n - 1) * 6));
    if (this.celebrate > 0) { this.celebrate -= dt; const c = this.cf;
      for (let i = 0; i < c.n; i++) { c.vel[i * 3 + 1] -= 9 * dt; for (let k = 0; k < 3; k++) c.pos[i * 3 + k] += c.vel[i * 3 + k] * dt; }
      this.confetti.geometry.attributes.position.needsUpdate = true; this.confetti.material.opacity = Math.max(0, Math.min(1, this.celebrate)); if (this.celebrate <= 0) this.confetti.visible = false; }
    if (this.follow && this.pos !== undefined) { const tg = new THREE.Vector3(wx(this.pos), wy(this.pos) + 0.8, 0);
      this.controls.target.lerp(tg, 0.06); const off = this.camera.position.clone().sub(this.controls.target); const want = new THREE.Vector3(6, 4.2, 10);
      this.camera.position.copy(this.controls.target).add(off.lerp(want, 0.03)); }
    this.frameNo = (this.frameNo || 0) + 1; if (this.sun.castShadow && this.frameNo % this.shadowEvery === 0) this.renderer.shadowMap.needsUpdate = true;     // shadows are refreshed every 2nd or 3rd frame
    this.controls.update(); this.renderer.render(this.scene, this.camera);
  }
  setFollow(on) { this.follow = on; if (!on) { this.controls.target.copy(this.lookAt); this.camera.position.copy(this.homePos); } }
}

/* ------------------------------------------------------------------ 3D value surface */
export class Surface {
  constructor(canvas) {
    this.canvas = canvas; const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5)); r.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100); this.camera.position.set(12.8, 10.4, 14); this.camera.lookAt(0, 1.4, 0);
    this.n = 36; const n = this.n, geo = this.geo = new THREE.PlaneGeometry(10, 10, n - 1, n - 1); geo.rotateX(-Math.PI / 2);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
    const edges = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (j < n - 1) edges.push(i * n + j, i * n + j + 1); if (i < n - 1) edges.push(i * n + j, (i + 1) * n + j); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', geo.attributes.position); lg.setIndex(edges);
    this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x40507a, transparent: true, opacity: 0.28 }));
    this.group = new THREE.Group(); this.group.add(this.mesh, this.lines);
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(10, 5, 10)), new THREE.LineBasicMaterial({ color: 0x9aa7c4, transparent: true, opacity: 0.55 })); box.position.y = 2.5; this.group.add(box);
    this.scene.add(this.group); new ResizeObserver(() => this.resize()).observe(canvas); this.resize(); this.t = 0; this.set(Array.from({ length: n }, () => new Array(n).fill(0)));
  }
  resize() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  set(grid) {
    const n = this.n, p = this.geo.attributes.position, c = this.geo.attributes.color; let mx = 1; for (const r of grid) for (const v of r) mx = Math.max(mx, v);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = Math.max(0, grid[i][j]), t = Math.min(1, v / mx), k = i * n + j;
      p.setY(k, t * 4.6); col.setHSL(0.62 - 0.62 * t, 0.62, 0.74 - 0.08 * t); c.setXYZ(k, col.r, col.g, col.b); }
    p.needsUpdate = c.needsUpdate = true;
  }
  render(dt) {
    this.t += dt; this.acc = (this.acc || 0) + dt; if (this.acc < (this.interval || 0.033)) return; this.acc = 0;
    if (!this.canvas.offsetParent || document.body.classList.contains('hide')) return;
    this.group.rotation.y = Math.sin(this.t * 0.35) * 0.55 - 0.1; this.renderer.render(this.scene, this.camera);
  }
}
