import { guard } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, check, DT, GREEN, OCHRE, onWall, pick, RED, search, SUB } from './common.js';

const R = 0.115; const PR = 0.14; const DX = 0.72; const DY = 0.5; const ROWS = 10; const TOP = 3.0; const FLOOR = -6.1; const Z = 0.42; const G = 9; const H = 7; // 한 기록 간격을 H 번 쪼갠다
const BINS = 13; const W = BINS * DX; const EDGE = W / 2 - 0.5; const binTop = TOP - (ROWS - 1) * DY - 0.55;
function play(rng, seed, params) {
  const p = { count: 220, every: 0.058, bounce: 0.6, rub: 0.6, ...params }; const DUR = 21; const START = 0.5; const h = DT / H;
  const pegs = []; for (let r = 0; r < ROWS; r++) { const odd = r % 2; for (let i = -6; i <= 6; i++) { const x = (i + (odd ? 0.5 : 0)) * DX; if (Math.abs(x) < EDGE) pegs.push([x, TOP - r * DY]); } }
  const walls = Array.from({ length: BINS + 1 }, (_, i) => -W / 2 + i * DX);
  const n = p.count; const x = new Float64Array(n); const y = new Float64Array(n).fill(20); const vx = new Float64Array(n); const vy = new Float64Array(n); const rest = new Float64Array(n); const still = new Uint8Array(n); const born = Array.from({ length: n }, (_, i) => START + i * p.every);
  const steps = Math.round(DUR / DT) + SUB; const hist = new Float32Array((steps + 1) * n * 2);
  const hit = (i, nx, ny, e, rub = 1) => { const v = vx[i] * nx + vy[i] * ny; if (v < 0) { const k = (1 + (v < -0.5 ? e : 0)) * v; vx[i] -= k * nx; vy[i] -= k * ny; if (rub < 1 && v < -0.5) { const s = (-vx[i] * ny + vy[i] * nx) * (1 - rub); vx[i] += s * ny; vy[i] -= s * nx; } } };
  const cell = 0.25; const NX = 44; const NY = 60; const grid = new Map(); const key = (a, b) => Math.floor((a + 5.5) / cell) + NX * Math.floor((b + 7) / cell);
  let live = 0;
  for (let s = 0; s <= steps; s++) {
    for (let i = 0; i < n; i++) { hist[(s * n + i) * 2] = x[i]; hist[(s * n + i) * 2 + 1] = y[i]; }
    for (let q = 0; q < H; q++) {
      const t = s * DT + q * h;
      while (live < n && born[live] <= t) { x[live] = rng.range(-0.05, 0.05); y[live] = TOP + 1.15; vx[live] = rng.range(-0.25, 0.25); vy[live] = -0.6; live++; }
      grid.clear();
      for (let i = 0; i < live; i++) { if (!still[i]) { vy[i] -= G * h; x[i] += vx[i] * h; y[i] += vy[i] * h; } const k = key(x[i], y[i]); const c = grid.get(k); if (c) c.push(i); else grid.set(k, [i]); }
      for (let i = 0; i < live; i++) {
        if (still[i]) continue; let touch = false;
        if (y[i] > binTop - 0.3) { // 못
          const r = Math.round((TOP - y[i]) / DY);
          for (let a = Math.max(0, r - 1); a <= Math.min(ROWS - 1, r + 1); a++) { const o = a % 2 ? 0.5 : 0; const px = (Math.round(x[i] / DX - o) + o) * DX; if (Math.abs(px) >= EDGE) continue; const dx = x[i] - px; const dy = y[i] - (TOP - a * DY); const d = Math.hypot(dx, dy); if (d < R + PR) { const nx = dx / d; const ny = dy / d; x[i] = px + nx * (R + PR); y[i] = TOP - a * DY + ny * (R + PR); hit(i, nx, ny, p.bounce, p.rub); } }
        }
        if (y[i] < binTop + 0.05) { const b = Math.max(0, Math.min(BINS - 1, Math.floor((x[i] + W / 2) / DX))); if (x[i] < walls[b] + 0.03 + R) { x[i] = walls[b] + 0.03 + R; hit(i, 1, 0, 0.3); } if (x[i] > walls[b + 1] - 0.03 - R) { x[i] = walls[b + 1] - 0.03 - R; hit(i, -1, 0, 0.3); } }
        if (Math.abs(x[i]) > W / 2 - 0.03 - R) { const sg = Math.sign(x[i]); x[i] = sg * (W / 2 - 0.03 - R); hit(i, -sg, 0, 0.3); }
        if (y[i] < FLOOR + R) { y[i] = FLOOR + R; hit(i, 0, 1, 0.2); touch = true; }
        const k = key(x[i], y[i]);
        for (const o of [0, 1, -1, NX, -NX, NX + 1, NX - 1, -NX + 1, -NX - 1]) for (const j of grid.get(k + o) ?? []) {
          if (j === i || (!still[j] && j < i)) continue; const dx = x[i] - x[j]; const dy = y[i] - y[j]; const d2 = dx * dx + dy * dy; if (d2 >= 4 * R * R || d2 < 1e-12) continue;
          const d = Math.sqrt(d2); const nx = dx / d; const ny = dy / d; const pen = 2 * R - d; if (ny > 0.2 && still[j]) touch = true;
          const v = (vx[i] - (still[j] ? 0 : vx[j])) * nx + (vy[i] - (still[j] ? 0 : vy[j])) * ny; const e = v < -0.5 ? 0.25 : 0;
          if (still[j]) { x[i] += nx * pen; y[i] += ny * pen; if (v < 0) { vx[i] -= (1 + e) * v * nx; vy[i] -= (1 + e) * v * ny; } } else { x[i] += (nx * pen) / 2; y[i] += (ny * pen) / 2; x[j] -= (nx * pen) / 2; y[j] -= (ny * pen) / 2; if (v < 0) { const m = ((1 + e) * v) / 2; vx[i] -= m * nx; vy[i] -= m * ny; vx[j] += m * nx; vy[j] += m * ny; } }
        }
        if (touch && y[i] < binTop) { vx[i] *= 0.997; if (Math.hypot(vx[i], vy[i]) < 0.12) { rest[i] += h; if (rest[i] > 0.12) { still[i] = 1; vx[i] = 0; vy[i] = 0; } } else rest[i] = 0; }
      }
    }
    guard([Math.max(...vx), Math.min(...vx), Math.max(...vy), Math.min(...vy)], 'galton-board', 60);
  }
  const bins = Array(BINS).fill(0); let landed = 0;
  for (let i = 0; i < n; i++) if (y[i] < binTop) { landed++; bins[Math.max(0, Math.min(BINS - 1, Math.floor((x[i] + W / 2) / DX)))]++; }
  const mean = bins.reduce((a, c, i) => a + c * i, 0) / landed; const sd = Math.sqrt(bins.reduce((a, c, i) => a + c * (i - mean) ** 2, 0) / landed);
  const bell = (u) => (landed / (sd * Math.sqrt(2 * Math.PI))) * Math.exp(-((u - mean) ** 2) / 2 / sd ** 2);
  const avg = landed / BINS; const fit = 1 - bins.reduce((a, c, i) => a + (c - bell(i)) ** 2, 0) / bins.reduce((a, c) => a + (c - avg) ** 2, 0);
  let top = FLOOR; for (let i = 0; i < n; i++) if (still[i]) top = Math.max(top, y[i] + R);
  const done = START + n * p.every;
  return { seed, params: p, hist, n, pegs, walls, bins, landed, mean, sd, fit, bell, color: pick(rng, [RED, BLUE, OCHRE, GREEN]), heightPer: (top - FLOOR) / Math.max(...bins), duration: DUR, revealAt: done + 2.6, coverAt: done * 0.88 };
}
export default {
  id: 'galton-board', title: 'Galton Board', hook: ['Pure luck.', 'Every bounce.'], reveal: ['Luck always', 'draws this.'], duration: [21, 21],
  captionTemplate: 'Every bounce is random. The result never is.\n\nEach ball takes ten chance bounces, and together they always pile up into the bell curve.\n\n#physics #galtonboard #probability #bellcurve #satisfying',
  simulate(seed, params = {}) {
    // 공이 못에 걸리거나 우연히 심하게 치우친 판은 같은 난수열로 다시 떨어뜨린다
    const rng = makeRng(seed); return search(() => { const r = play(rng, seed, params); return r.landed === r.n && r.fit > 0.88 ? r : null; }, 12);
  },
  verify: (s) => [check('모든 공이 칸에 도착', s.landed === s.n, `${s.landed}/${s.n}`), check('정규분포와 일치', s.fit > 0.85, `R² ${s.fit.toFixed(3)}, 표준편차 ${s.sd.toFixed(2)}칸`)],
  buildScene(s) {
    // 다 쌓인 뒤 벽에 이론 곡선을 긋는다 (평균·표준편차로 계산)
    const ink = []; const pt = (u) => onWall(-W / 2 + (u + 0.5) * DX, FLOOR + s.bell(u) * s.heightPer + 0.22, Z);
    for (let i = 0; i < 160; i++) { const a = pt(-0.5 + (i / 160) * BINS); const b = pt(-0.5 + ((i + 1) / 160) * BINS); ink.push([s.revealAt + (i / 160) * 1.1, ...a, ...b, 0.045, s.color === RED ? BLUE : RED]); }
    const post = (x, y0, y1, seed) => ({ pts: [[x, y0], [x, y1]], hh: 0.03, zc: 0.4, hd: 0.36, color: -1, seed });
    return {
      balls: Array.from({ length: s.n }, () => ({ r: R, color: s.color })), pegs: s.pegs.map(([x, y]) => [x, y, PR, 0.72]), ink, inkDecay: 0,
      ribbons: [...s.walls.map((x, i) => post(x, FLOOR, binTop, 60 + i)), { pts: [[-W / 2 - 0.05, FLOOR - 0.09], [W / 2 + 0.05, FLOOR - 0.09]], hh: 0.09, zc: 0.4, hd: 0.4, color: -1, seed: 90 }, post(-0.24, TOP + 0.45, TOP + 1.2, 91), post(0.24, TOP + 0.45, TOP + 1.2, 92)],
      frame: (t) => { const k = Math.round(t / DT) * s.n; const b = []; for (let i = 0; i < s.n; i++) b.push([s.hist[(k + i) * 2], s.hist[(k + i) * 2 + 1], Z, i]); return { balls: b }; },
    };
  },
};
