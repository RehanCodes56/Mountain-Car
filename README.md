# Mountain Car RL Lab

3D reinforcement learning lab: tile coding + SARSA(λ) with eligibility traces.

A car in a valley must learn to rock back and forth to reach the flag.
The agent uses **tile coding** for the continuous state (position, velocity) and **SARSA(λ) with eligibility traces**.
Five λ values (0, 0.4, 0.7, 0.9, 0.95) are trained side by side and compared.

All learning is written in Python (NumPy) in `app.py`. The browser (`static/`) only draws the results in 3D.

**Live demo:** https://mountain-car.onrender.com (free hosting: the first visit can take about a minute to wake up)

## Run it on your computer

```
git clone https://github.com/RehanCodes56/Mountain-Car.git
cd Mountain-Car
pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:8765 in Chrome or Edge. Training starts by itself.

If the 3D view is slow on your computer, the page lowers its graphics automatically. You can also choose **Graphics → Smooth (low)** in Settings, or open `http://127.0.0.1:8765/?gfx=low`.

## The world

Asphalt mountain road with guard rail, highway traffic, town, lake, windmills, mountains and a Day/Evening switch (Settings).

## Algorithm

- State: position and velocity, coded with 8 tilings of 9×9 tiles. Q(s,a) is the sum of the 8 active weights.
- Update: `δ = r + γ·Q(s′,a′) − Q(s,a)`, then `w ← w + α·δ·e`.
- Traces: replacing traces. `e ← γλ·e`, and the tiles just used are set to 1.
- γ = 1, reward −1 per step, greedy actions (ε = 0) with zero-initialised weights.
- Each λ is trained with 5 independent runs of 200 episodes, and the curves show the average.

## Files

| File | Purpose |
|---|---|
| `app.py` | Environment, tile coding, SARSA(λ), training, web server |
| `static/` | 3D page (three.js), charts and controls |
