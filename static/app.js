/* Mountain Car 3D: the browser only draws. All learning happens in app.py. */
import { World, Surface } from '/static/scene3d.js';

const $ = s => document.querySelector(s);
const LAMS = [0, 0.4, 0.7, 0.9, 0.95];
const COLORS = { 0: '#4f8cf5', 0.4: '#38c172', 0.7: '#f0b429', 0.9: '#f2704f', 0.95: '#8b6cf0' };
const S = { gfx: (new URLSearchParams(location.search).get('gfx') || 'auto'), watch: 0.9, state: null, poll: null, playing: true, speed: 1, alpha: 0.5, loop: false, doneShown: false };
const BASE_SPS = 30;                                      // car steps per second at 1x

async function api(path, body) {
  const r = await fetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Error(r.statusText);
  return r.json();
}

/* ---------- 3D ---------- */
let world, surface;
try { world = new World($('#world')); surface = new Surface($('#surf')); }
catch (e) { $('#nogl').hidden = false; console.error(e); }
if (world) { world.setColor(COLORS[S.watch]);
  world.onQuality = q => { if (surface) surface.interval = [0.1, 0.05, 0.033][q]; };
  world.setQuality(2); }

/* ---------- replay of the agent's greedy trips ---------- */
let R = null, ri = 0, frac = 0, hold = 0, loading = false, sim = { p: -0.5, v: 0, act: 1 };
const ACT = ['◀ Left', 'Coast', 'Right ▶'];
async function nextRollout() {
  if (loading || !S.state || !S.state.agents.length) return; loading = true;
  try { const r = await api('/api/rollout?lam=' + S.watch); if (!r.reached && S.state.status !== 'done' && S.state.k < 10) { loading = false; return; }   // too early to be worth watching
    R = r; ri = 0; frac = 0; hold = 0; sim = { p: r.pos[0], v: 0, act: 1 }; world && world.resetTrail(); } catch (e) {}
  loading = false;
}
let lastKey = '';
function setCards(reward) {
  const key = [sim.p.toFixed(3), sim.v.toFixed(4), sim.act, S.watch, reward].join('|'); if (key === lastKey) return; lastKey = key;
  $('#sLam').textContent = S.watch; $('#sAl').textContent = S.state ? S.state.alpha : S.alpha; $('#sAct').textContent = ACT[sim.act]; $('#sRew').textContent = reward; updateMini();
}
function stepReplay(dt, now) {
  if (!R) {
    if (now > (S.retry || 0)) { S.retry = now + 1200; nextRollout(); }                                           // until Python sends the first trip, the car rocks in the valley (preview only)
    sim.p = -0.52 + 0.2 * Math.sin(now / 520); sim.act = Math.cos(now / 520) > 0 ? 2 : 0; world && world.setCar(sim.p, 0, sim.act); drawTiles(sim.p, 0); return;
  }
  let reward = '0';
  if (!R.finished && now >= hold) {
    const boost = (!R.reached && S.state && S.state.status !== 'done') ? 3 : 1;        // an agent that has not learned yet: skip ahead
    if (S.playing) frac += dt * BASE_SPS * S.speed * boost;
    while (frac >= 1 && ri < R.steps) { ri++; frac -= 1; }
    const i = Math.min(ri, R.steps), j = Math.min(i + 1, R.steps), f = ri < R.steps ? frac : 0;
    sim.p = R.pos[i] + (R.pos[j] - R.pos[i]) * f; sim.v = R.vel[i]; sim.act = R.act[Math.min(i, R.act.length - 1)];
    const giveUp = !R.reached && ri >= 100;               // an untrained agent: do not wait for the whole trip
    if (ri >= R.steps || giveUp) { R.finished = true; sim.act = 1; if (R.reached) celebrate(R.steps); hold = now + (R.reached ? 2000 : 600); }
  } else if (R.finished && now >= hold && S.playing && (S.loop || !S.state || S.state.status !== 'done')) nextRollout();   // after training: one trip, then the car stops
  reward = R.finished ? (R.reached ? 'Goal' : '0') : '−1';
  world && world.setCar(sim.p, sim.v, sim.act); setCards(reward); drawTiles(sim.p, sim.v);
}
let flashTimer;
function flash(t) { const el = $('#result'); el.hidden = false; el.dataset.msg = el.textContent; el.textContent = t; clearTimeout(flashTimer); flashTimer = setTimeout(() => renderResult(), 2200); }
// ---- goal celebration: banner, then three waves of confetti from the flag ----
let goalTimer = 0;
function celebrate(steps) {
  const b = $('#goalBanner'); $('#goalSub').textContent = `${steps} steps · trained for ${S.state ? S.state.k : 0} episodes · untrained car: 1000 steps`;
  b.hidden = false; b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); clearTimeout(goalTimer); goalTimer = setTimeout(() => b.hidden = true, 3800);
  if (world) { world.burst(); setTimeout(() => world.burst(), 900); setTimeout(() => world.burst(), 1800); }
}
// ---- tile coding view: which of the 8 shifted grids' tiles are active at the car's position and speed ----
const TILES = 8, TPOS = [-1.2, 0.6], TVEL = 0.07; let tileFrame = 0;
function drawTiles(p, v) {
  if (++tileFrame % 3) return; const cv = $('#tileCv'); if (!cv || cv.offsetParent === null) return;
  const d = Math.min(Math.max(devicePixelRatio || 1, 2), 3), W = cv.clientWidth, Hh = Math.round(W * 0.66); if (cv.width !== W * d) { cv.width = W * d; cv.height = Hh * d; cv.style.height = Hh + 'px'; }
  const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, Hh);
  const L = 34, B = 24, w = W - L - 8, h = Hh - B - 8, X = n => L + n * w, Y = n => 8 + (1 - n) * h;
  g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(L, 8, w, h); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1;
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(X(i / 8), 8); g.lineTo(X(i / 8), 8 + h); g.moveTo(L, Y(i / 8)); g.lineTo(L + w, Y(i / 8)); g.stroke(); }
  const nx = (p - TPOS[0]) / (TPOS[1] - TPOS[0]), ny = (v + TVEL) / (2 * TVEL), list = [];
  for (let t = 0; t < TILES; t++) {
    const ix = Math.floor(nx * 8 + t / 8), iy = Math.floor(ny * 8 + ((t * 3) % 8) / 8), ox = t / 8, oy = ((t * 3) % 8) / 8;
    const x0 = Math.max(0, (ix - ox) / 8), x1 = Math.min(1, (ix + 1 - ox) / 8), y0 = Math.max(0, (iy - oy) / 8), y1 = Math.min(1, (iy + 1 - oy) / 8);
    g.fillStyle = `hsla(${t * 45},90%,62%,.24)`; g.strokeStyle = `hsl(${t * 45},90%,66%)`; g.lineWidth = 1.5;
    g.fillRect(X(x0), Y(y1), (x1 - x0) * w, (y1 - y0) * h); g.strokeRect(X(x0), Y(y1), (x1 - x0) * w, (y1 - y0) * h); list.push(`${ix},${iy}`);
  }
  const cx = X(Math.max(0, Math.min(1, nx))), cy = Y(Math.max(0, Math.min(1, ny)));
  g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 4.5, 0, 7); g.fill(); g.strokeStyle = '#f2704f'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#aab6d3'; g.font = '11px Inter,system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('Position →', L + w / 2, Hh - 6);
  g.save(); g.translate(11, 8 + h / 2); g.rotate(-Math.PI / 2); g.fillText('Velocity →', 0, 0); g.restore();
  $('#tileNote').innerHTML = `The car lights <b>one tile in each of 8 shifted grids</b> (9×9 tiles each). Its value is the sum of those 8 weights. Active tiles: ${list.map((s, i) => `<i style="color:hsl(${i * 45},90%,70%)">(${s})</i>`).join(' ')}`;
}
function renderResult() { const el = $('#result'), st = S.state, s = st && [st.note, st.summary].filter(Boolean).join(' '); el.hidden = !s; if (s) el.textContent = s; }

let last = performance.now();
let frames = 0, bootTrain = false, qSum = 0, qN = 0;
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.25); last = now;
  stepReplay(dt, now); world && world.render(dt); surface && surface.render(dt); requestAnimationFrame(loop);
 frames++; if (frames === 4) $('#boot').classList.add('gone');                 // the 3D world is on screen
  if (bootTrain && frames >= 8) { bootTrain = false; train(); }                // start training only after the scene is smooth
}

/* ---------- learning curves (log scale so small differences stay visible) ---------- */
const cv = $('#chart'), cx = cv.getContext('2d');
function drawChart() {
  const r = cv.getBoundingClientRect(), d = Math.min(Math.max(devicePixelRatio || 1, 2), 3); cv.width = r.width * d; cv.height = r.height * d; cx.setTransform(d, 0, 0, d, 0, 0);
  const W = r.width, H = r.height, pad = { l: 34, r: 8, t: 6, b: 20 }, g = cx, st = S.state, N = st ? st.episodes : 200;
  const X = i => pad.l + i / (N - 1) * (W - pad.l - pad.r), Y = v => pad.t + (1 - (Math.log(Math.max(60, v)) - Math.log(60)) / (Math.log(1000) - Math.log(60))) * (H - pad.t - pad.b);
  g.font = '10.5px Inter,system-ui,sans-serif'; g.lineWidth = 1;
  for (const v of [100, 250, 500, 1000]) { g.strokeStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(pad.l, Y(v)); g.lineTo(W - pad.r, Y(v)); g.stroke(); g.fillStyle = '#aab6d3'; g.textAlign = 'right'; g.fillText(v, pad.l - 6, Y(v) + 3.5); }
  g.textAlign = 'center'; [0, 50, 100, 150, 200].forEach(e => g.fillText(e, X(Math.max(0, e - 1)), H - 5));
  if (!st) return;
  const order = [...st.agents].sort((a, b) => (a.lam === S.watch) - (b.lam === S.watch));
  for (const a of order) { if (a.curve.length < 2) continue; const on = a.lam === S.watch, c = COLORS[a.lam];
    g.beginPath(); a.curve.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)));
    g.strokeStyle = c; g.lineWidth = on ? 3 : 1.8; g.lineJoin = 'round'; g.lineCap = 'round'; g.globalAlpha = on ? 1 : 0.8; g.stroke(); g.globalAlpha = 1; }
}
function renderLegend() {
  $('#legend').innerHTML = LAMS.map(l => `<button class="lg ${l === S.watch ? 'on' : ''}" style="--c:${COLORS[l]}" data-l="${l}"><i></i>λ = ${l}</button>`).join('');
}

/* ---------- state, training, controls ---------- */
function renderCmp() {
  const st = S.state, t = $('#cmpTable'); if (!st || !st.agents.length) { t.innerHTML = ''; return; }
  t.innerHTML = '<thead><tr><th>λ</th><th>All avg</th><th>Last 20</th><th>To &lt;200</th><th></th></tr></thead><tbody>' + st.agents.map(a =>
    `<tr class="${a.lam === S.watch ? 'sel' : ''}" data-l="${a.lam}"><td><span class="dot" style="background:${COLORS[a.lam]}"></span>${a.lam}</td><td>${a.avg === null ? '–' : Math.round(a.avg)}</td><td>${a.last20 === null ? '–' : Math.round(a.last20)}</td><td>${a.to200 === null ? '–' : a.to200}</td><td>${st.best === a.lam ? '<span class="fast">Fastest</span>' : ''}</td></tr>`).join('') + '</tbody>';
}
function updateMini() {
  const st = S.state; if (!st) return;
  $('#mini').textContent = `Episode ${st.k} / ${st.episodes}  ·  λ = ${S.watch}  ·  ${ACT[sim.act]}`;
}
function renderState() {
  const st = S.state; if (!st) return; const tuning = st.status === 'tuning', training = st.status === 'training';
  $('#epTxt').textContent = `${st.k} / ${st.episodes}`; $('#pbar').style.width = (tuning ? st.tune : st.k / st.episodes) * 100 + '%';
  $('#phase').textContent = tuning ? `Finding best α… ${Math.round(st.tune * 100)}%` : training ? 'Training…' : 'Training finished · no more learning';
  $('#trainBtn').disabled = tuning || training;
  if (!tuning) $('#alHint').textContent = `α in use: ${st.alpha}` + (S.alpha === 'auto' ? ' (chosen automatically)' : ' (chosen by you)');
  const sc = st.scores || {}, keys = Object.keys(sc), mx = Math.max(1, ...Object.values(sc));
  $('#alScores').innerHTML = keys.length ? '<div class="sct">Learning-rate comparison: average steps per trip (lower is better)</div>' +
    keys.map(k => `<div class="sr ${+k === st.alpha ? 'best' : ''}"><span>α = ${k}</span><div><i style="width:${sc[k] / mx * 100}%"></i></div><em>${sc[k]}</em></div>`).join('') : '';
  renderCmp(); renderResult(); updateMini();
}
async function refreshSurface() {
  if (!S.state || !S.state.agents.length || !surface) return;
  try { const v = await api('/api/value?lam=' + S.watch); surface.set(v.grid); $('#surfLam').textContent = `λ = ${S.watch}`; } catch (e) {}
}
async function poll() {
  try { const first = !S.state || !S.state.agents.length; S.state = await api('/api/state'); renderState(); drawChart();
    if (first && S.state.agents.length) { nextRollout(); refreshSurface(); }
    if (S.state.status === 'done') { clearInterval(S.poll); S.poll = null; refreshSurface(); if (!S.doneShown) { S.doneShown = true; R = null; nextRollout(); } }
  } catch (e) { $('#phase').textContent = 'Backend not running. Start: python app.py'; }
}
async function train() {
  S.doneShown = false;
  $('#settings').classList.add('closed');          // settings fold away while the agent trains
  R = null; S.state = null; world && world.resetTrail(); sim = { p: -0.5, v: 0, act: 1 }; world && world.setCar(-0.5, 0, 1); $('#result').hidden = true;
  await api('/api/train', { alpha: S.alpha }); clearInterval(S.poll); S.poll = setInterval(poll, 450); poll();
}
function pick(l) { S.watch = +l; R = null; world && world.setColor(COLORS[S.watch]); renderLegend(); renderCmp(); drawChart(); nextRollout(); refreshSurface(); }
function seg(id, fn) { $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; document.querySelectorAll(id + ' button').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }); }

$('#cmpTable').addEventListener('click', e => { const r = e.target.closest('tr[data-l]'); if (r) pick(r.dataset.l); });
document.addEventListener('click', e => { const b = e.target.closest('[data-fold]'); if (!b) return;     // minimize / expand a graph panel
  document.getElementById(b.dataset.fold).classList.toggle('closed'); setTimeout(drawChart, 80); });
$('#legend').addEventListener('click', e => { const b = e.target.closest('.lg'); if (b) pick(b.dataset.l); });
$('#playBtn').addEventListener('click', () => { S.playing = !S.playing; $('#playBtn').textContent = S.playing ? 'Pause' : 'Play'; });
$('#replayBtn').addEventListener('click', () => { R = null; S.playing = true; $('#playBtn').textContent = 'Pause'; nextRollout(); });
$('#trainBtn').addEventListener('click', train);
const toggleHide = () => { document.body.classList.toggle('hide'); world && world.setCentered(document.body.classList.contains('hide')); };
$('#hideBtn').addEventListener('click', toggleHide);
$('#setBtn').addEventListener('click', () => $('#settings').classList.toggle('closed'));
window.addEventListener('keydown', e => { if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey) toggleHide(); });
$('#fsBtn').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); });
seg('#spSeg', v => S.speed = +v);
seg('#camSeg', v => world && world.setFollow(v === 'follow'));
seg('#loopSeg', v => { S.loop = v === 'loop'; if (S.loop && S.state && S.state.status === 'done') nextRollout(); });
seg('#alSeg', v => { S.alpha = v === 'auto' ? 'auto' : +v; train(); });
window.addEventListener('resize', drawChart);
setInterval(() => { if (S.state && S.state.status === 'training') refreshSurface(); }, 1800);

renderLegend(); drawChart(); requestAnimationFrame(loop);
api('/api/state').then(st => st.status === 'idle' ? (bootTrain = true) : (S.poll = setInterval(poll, 450), poll())).catch(() => { $('#phase').textContent = 'Backend not running. Start: python app.py'; });
