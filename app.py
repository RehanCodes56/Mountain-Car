#!/usr/bin/env python3
"""
Mountain Car with Tile Coding and SARSA(lambda)
===============================================
All the learning is written here in Python (NumPy):
  1. Mountain Car environment
  2. Tile coding for the continuous state (position, velocity)
  3. SARSA(lambda) with eligibility traces
  4. Training of several lambda values side by side
The browser files in ./static only draw the results.

Run:   pip install numpy
       python app.py        (opens http://127.0.0.1:8765)
"""
import argparse
import gzip
import json
import os
import sys
import math
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np

# ----------------------------- settings -------------------------------------
LAMBDAS = [0.0, 0.4, 0.7, 0.9, 0.95]     # the lambda values we compare
ALPHA = 0.5                              # default learning rate (split over the 8 tilings)
EPISODES = 200                           # episodes per run
RUNS = 3 if os.environ.get("PORT") else 5   # independent runs per lambda (averaged); 3 on free hosting, which has a very weak CPU
MAX_STEPS = 1000                         # step limit per episode

# ----------------------------- 1. environment -------------------------------
POS_MIN, POS_MAX, GOAL, VEL_MAX = -1.2, 0.6, 0.5, 0.07


def env_step(pos, vel, action):
    """action: 0 = push left, 1 = coast, 2 = push right. Reward is -1 per step."""
    vel += (action - 1) * 0.001 - 0.0025 * math.cos(3 * pos)
    vel = min(max(vel, -VEL_MAX), VEL_MAX)
    pos = min(max(pos + vel, POS_MIN), POS_MAX)
    if pos <= POS_MIN and vel < 0:
        vel = 0.0
    return pos, vel, pos >= GOAL


# ----------------------------- 2. tile coding -------------------------------
# 8 grids ("tilings") of 9x9 tiles, each shifted a little.
# A state switches on exactly one tile in every grid -> 8 active tiles.
N_TILINGS, GRID, N_ACT = 8, 9, 3
N_WEIGHTS = N_TILINGS * GRID * GRID * N_ACT
_T = np.arange(N_TILINGS)
_OFF_X = _T / 8.0
_OFF_Y = ((_T * 3) % 8) / 8.0
_ACTIONS = np.arange(N_ACT)


def tiles(pos, vel):
    ix = np.floor((pos - POS_MIN) / (POS_MAX - POS_MIN) * 8 + _OFF_X).astype(np.int64)
    iy = np.floor((vel + VEL_MAX) / (2 * VEL_MAX) * 8 + _OFF_Y).astype(np.int64)
    return ((_T * GRID + ix) * GRID + iy) * N_ACT


def q_values(w, active):
    """Q(s, a) for the 3 actions = sum of the 8 active weights of each action."""
    return w[active[:, None] + _ACTIONS].sum(axis=0)


# ----------------------------- 3. SARSA(lambda) -----------------------------
def run_episode(w, e, lam, alpha, rng=np.random):
    """One training episode (gamma = 1, greedy actions). Returns steps to the flag."""
    if alpha == 0:
        # Weights start at 0 and never change, so the greedy car always pushes left and
        # never reaches the flag. Skip the 1000 pointless steps.
        return MAX_STEPS
    e[:] = 0.0
    pos, vel = -0.6 + 0.2 * rng.random_sample(), 0.0
    active = tiles(pos, vel)
    a = int(q_values(w, active).argmax())
    for n in range(1, MAX_STEPS + 1):
        pos, vel, done = env_step(pos, vel, a)
        delta = -1.0 - w[active + a].sum()               # reward - Q(s, a)
        if not done:
            nxt = tiles(pos, vel)
            a2 = int(q_values(w, nxt).argmax())
            delta += w[nxt + a2].sum()                   # + Q(s', a')   (SARSA)
        e *= lam                                         # traces fade by lambda
        e[active + a] = 1.0                              # replacing trace
        w += alpha * delta * e                           # update every weight by its trace
        if done:
            return n
        active, a = nxt, a2
    return MAX_STEPS


def rollout(w, max_steps=250):
    """Play one greedy episode with the current weights (used for the animation).
    Returns the position, velocity and chosen action at every step."""
    pos, vel = float(np.random.uniform(-0.6, -0.4)), 0.0
    P, V, A, reached = [pos], [vel], [], False
    for _ in range(max_steps):
        a = int(q_values(w, tiles(pos, vel)).argmax())
        pos, vel, reached = env_step(pos, vel, a)
        P.append(round(pos, 4)); V.append(round(vel, 5)); A.append(a)
        if reached:
            break
    return dict(pos=P, vel=V, act=A, steps=len(A), reached=reached)


def value_grid(w, n=36):
    """Cost-to-go  -max_a Q(s, a)  on an n x n grid (rows = velocity, columns = position)."""
    P, V = np.meshgrid(np.linspace(POS_MIN, POS_MAX, n), np.linspace(-VEL_MAX, VEL_MAX, n))
    ix = np.floor((P - POS_MIN) / (POS_MAX - POS_MIN) * 8 + _OFF_X[:, None, None]).astype(np.int64)
    iy = np.floor((V + VEL_MAX) / (2 * VEL_MAX) * 8 + _OFF_Y[:, None, None]).astype(np.int64)
    base = ((_T[:, None, None] * GRID + ix) * GRID + iy) * N_ACT
    best = np.max([w[base + a].sum(axis=0) for a in range(N_ACT)], axis=0)
    return np.round(-best, 1).tolist()


def smooth(x, k=5):
    return [float(np.mean(x[max(0, i - k + 1):i + 1])) for i in range(len(x))]


# ----------------------------- 4. the experiment ----------------------------
def lower_priority():
    """Give the training thread a lower priority, so the browser (3D animation) always gets the CPU first."""
    try:
        if hasattr(os, "setpriority"):                                   # Linux, macOS
            os.setpriority(os.PRIO_PROCESS, threading.get_native_id(), 5)
        else:                                                            # Windows
            import ctypes
            k = ctypes.windll.kernel32
            k.SetThreadPriority(k.GetCurrentThread(), -1)                # THREAD_PRIORITY_BELOW_NORMAL
    except Exception:
        pass


ALPHA_GRID = [0.1, 0.25, 0.5, 0.75, 1.0]   # learning rates tested by "Auto"


class Lab:
    def __init__(self):
        self.generation, self.status, self.k, self.alpha = 0, "idle", 0, ALPHA
        self.tune_k, self.note, self.scores = 0.0, "", {}
        self.sums, self.W = {}, {}

    def start(self, alpha=ALPHA):
        """alpha = a number, or None for 'Auto' (test several values first and keep the best)."""
        self.generation += 1
        gen = self.generation
        self.auto = alpha is None
        self.alpha = ALPHA if alpha is None else alpha
        self.sums = {l: np.zeros(EPISODES) for l in LAMBDAS}
        self.W = {l: [np.zeros(N_WEIGHTS) for _ in range(RUNS)] for l in LAMBDAS}
        self.k, self.tune_k, self.note, self.scores = 0, 0.0, "", {}
        self.status = "tuning" if self.auto else "training"
        threading.Thread(target=self._train, args=(gen,), daemon=True).start()

    def _tune(self, gen):
        """Auto mode: train lambda = 0.9 for a short time with each learning rate and keep the fastest."""
        e, scores, total, done = np.zeros(N_WEIGHTS), {}, len(ALPHA_GRID) * 3, 0
        for a in ALPHA_GRID:
            steps = []
            for r in range(3):
                w = np.zeros(N_WEIGHTS)
                for k in range(50):
                    if gen != self.generation:
                        return None
                    steps.append(run_episode(w, e, 0.9, a / N_TILINGS, np.random.RandomState(1000 * r + k)))
                done += 1
                self.tune_k = done / total
            scores[a] = float(np.mean(steps))             # average steps: lower = learns faster
        self.scores = {str(a): round(v) for a, v in scores.items()}
        return min(scores, key=scores.get), scores

    def _train(self, gen):
        lower_priority()
        if self.auto:
            res = self._tune(gen)
            if res is None:
                return
            self.alpha = res[0]
            self.note = f"Auto chose α = {res[0]}, the fastest of {', '.join(map(str, ALPHA_GRID))}."
            self.status = "training"
        e = np.zeros(N_WEIGHTS)
        for k in range(EPISODES):
            for lam in LAMBDAS:
                for r in range(RUNS):
                    if gen != self.generation:
                        return
                    self.sums[lam][k] += run_episode(self.W[lam][r], e, lam, self.alpha / N_TILINGS,
                                                     np.random.RandomState(1000 * r + k))     # same starts for every lambda and alpha
            self.k = k + 1
        if gen == self.generation:
            self.status = "done"

    def snapshot(self):
        k, agents = self.k, []
        for lam in LAMBDAS if self.status != "idle" else []:
            curve = smooth(self.sums[lam][:k] / RUNS) if k else []
            last20 = float(self.sums[lam][max(0, k - 20):k].mean() / RUNS) if k else None
            to200 = next((i + 1 for i, v in enumerate(curve) if v <= 200), None)
            avg = round(float(self.sums[lam][:k].mean() / RUNS), 1) if k else None
            agents.append(dict(avg=avg, lam=lam, curve=[round(v, 1) for v in curve],
                               last20=None if last20 is None else round(last20, 1), to200=to200))
        reached = [a for a in agents if a["to200"] is not None]
        best = min(reached, key=lambda a: (a["to200"], a["last20"]))["lam"] if reached and k >= 20 else None
        return dict(status=self.status, k=k, episodes=EPISODES, alpha=self.alpha, tune=self.tune_k, note=self.note, scores=self.scores,
                    agents=agents, best=best, summary="" if self.alpha and best is None else self.summary(agents, best))

    @staticmethod
    def summary(agents, best):
        if agents and all(a["to200"] is None for a in agents) and agents[0]["last20"] == MAX_STEPS:
            return "The weights never change, so nothing is learned and the car never reaches the flag."
        if best is None:
            return ""
        by = {a["lam"]: a for a in agents}
        text = f"λ = {best} learned fastest: it needed {by[best]['to200']} episodes to get below 200 steps."
        z = by.get(0.0)
        if best != 0.0 and z and z["to200"] and z["to200"] > by[best]["to200"]:
            text += f" λ = 0 needed {z['to200']}."
        return text

    def weights(self, lam):
        return self.W[lam][0].copy() if lam in self.W else np.zeros(N_WEIGHTS)


SWEEP_ALPHAS = [0.1, 0.25, 0.5, 0.75, 1.0]


class Sweep:
    """Compare learning rates: train every (lambda, alpha) pair a few times and average the steps."""
    RUNS, EPS = 3, 100

    def __init__(self):
        self.status, self.progress, self.grid, self.best = "idle", 0.0, None, None

    def start(self):
        if self.status == "running":
            return
        self.status, self.progress, self.grid, self.best = "running", 0.0, None, None
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self):
        lower_priority()
        e, grid, total, done = np.zeros(N_WEIGHTS), [], len(LAMBDAS) * len(SWEEP_ALPHAS) * self.RUNS, 0
        for lam in LAMBDAS:
            row = []
            for a in SWEEP_ALPHAS:
                curve = np.zeros(self.EPS)
                for r in range(self.RUNS):
                    w = np.zeros(N_WEIGHTS)
                    for k in range(self.EPS):
                        curve[k] += run_episode(w, e, lam, a / N_TILINGS, np.random.RandomState(1000 * r + k)) / self.RUNS
                    done += 1
                    self.progress = done / total
                # episodes needed to get below 200 steps (EPS + 1 = not reached)
                row.append(next((i + 1 for i, v in enumerate(smooth(curve)) if v <= 200), self.EPS + 1))
            grid.append(row)
        v, li, ai = min((v, li, ai) for li, r in enumerate(grid) for ai, v in enumerate(r))
        self.grid, self.best = grid, dict(lam=LAMBDAS[li], alpha=SWEEP_ALPHAS[ai], episodes=v)
        self.status = "done"

    def snapshot(self):
        return dict(status=self.status, progress=self.progress, lambdas=LAMBDAS, alphas=SWEEP_ALPHAS,
                    runs=self.RUNS, episodes=self.EPS, grid=self.grid, best=self.best)


LAB, SWEEP = Lab(), Sweep()

# ----------------------------- tiny web server ------------------------------
BASE = Path(__file__).resolve().parent
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
         ".png": "image/png", ".ico": "image/x-icon"}


def find_asset(name):
    """Web files live in ./static/ (or next to app.py if you saved them in one folder)."""
    for folder in (BASE / "static", BASE):
        f = (folder / name).resolve()
        if f.suffix in TYPES and f.is_file() and folder in f.parents:
            return f
    return None


ZIPPED = {}                              # compressed copies of the web files


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, body, ctype, code=200, cache="no-store", key=None):
        squeeze = len(body) > 1000 and "gzip" in self.headers.get("Accept-Encoding", "")
        if squeeze:                      # about 4x smaller, so the page starts much sooner
            body = (ZIPPED.get(key) if key else None) or gzip.compress(body, 6)
            if key:
                ZIPPED[key] = body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        if squeeze:
            self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/api/sweep":
            return self.reply(json.dumps(SWEEP.snapshot()).encode(), "application/json")
        if path == "/api/state":
            return self.reply(json.dumps(LAB.snapshot()).encode(), "application/json")
        if path == "/api/value":
            lam = float(dict(p.split("=") for p in query.split("&") if "=" in p).get("lam", 0))
            return self.reply(json.dumps(dict(grid=value_grid(LAB.weights(lam)))).encode(), "application/json")
        if path == "/api/rollout":
            lam = float(dict(p.split("=") for p in query.split("&") if "=" in p).get("lam", 0))
            return self.reply(json.dumps(rollout(LAB.weights(lam))).encode(), "application/json")
        name = "index.html" if path in ("/", "") else path.removeprefix("/static/").lstrip("/")
        f = find_asset(name)
        if f is None:
            return self.send_error(404)
        # the two libraries never change, so the browser may keep them for a day
        keep = "public, max-age=86400" if f.name in ("three.module.min.js", "OrbitControls.js") else "no-cache"
        self.reply(f.read_bytes(), TYPES[f.suffix], cache=keep, key=(f.name, f.stat().st_mtime))

    def do_POST(self):
        if self.path == "/api/sweep":
            SWEEP.start()
            return self.reply(b'{"ok": true}', "application/json")
        if self.path != "/api/train":
            return self.send_error(404)
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            raw = body.get("alpha", ALPHA)
            alpha = None if raw == "auto" else min(max(float(raw), 0.0), 1.0)
        except (ValueError, TypeError):
            alpha = ALPHA
        LAB.start(alpha)
        self.reply(b'{"ok": true}', "application/json")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default=None)
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    sys.setswitchinterval(0.002)          # let the web server answer quickly while training runs
    missing = [n for n in ("index.html", "style.css", "app.js") if find_asset(n) is None]
    if missing:
        raise SystemExit("Missing files next to app.py (or in a 'static' folder): " + ", ".join(missing))
    cloud = "PORT" in os.environ                      # hosting sites (Render, Railway ...) give the port in $PORT
    port = int(os.environ.get("PORT", args.port))
    host = args.host or ("0.0.0.0" if cloud else "127.0.0.1")
    server = ThreadingHTTPServer((host, port), Handler)
    url = f"http://127.0.0.1:{port}"
    print(f"Mountain Car running at {url}   (press Ctrl+C to stop)")
    if not args.no_browser and not cloud:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
