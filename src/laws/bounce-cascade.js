import { guard, symplecticEuler } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, check, CORD, DT, frames, GREEN, OCHRE, RED, sample, shuffled } from './common.js';

const FLOOR = -5.6; const H = 60; const h = DT / H; const Z = 1.0; const BEAM = 3.7;
function drop(radii, p, dur) {
  const n = radii.length; const m = radii.map((r) => r ** 3); const x = []; const v = Array(n).fill(0); let y = FLOOR + p.height;
  for (let i = 0; i < n; i++) { y += radii[i]; x.push(y); y += radii[i] + 0.012; }
  const total = () => m.reduce((a, q, i) => a + (q * v[i] ** 2) / 2 + q * p.g * (x[i] - FLOOR), 0);
  const e0 = total(); const hist = [[...x]]; let grow = 0; let peak = x[n - 1]; let first = 0; let kick = 0; let done = false;
  for (let s = 1; s <= dur / DT; s++) {
    for (let q = 0; q < H; q++) {
      symplecticEuler(x, v, () => -p.g, h);
      if (x[0] < FLOOR + radii[0]) { if (v[0] < 0) { if (!first) first = -v[0]; v[0] *= v[0] < -0.06 ? -p.bounce : 0; } x[0] = FLOOR + radii[0]; }
      for (let i = 0; i + 1 < n; i++) if (x[i + 1] - x[i] < radii[i] + radii[i + 1]) {
        const u = v[i + 1] - v[i]; if (u < 0) { const j = ((1 + (u < -0.06 ? p.bounce : 0)) * u) / (1 / m[i] + 1 / m[i + 1]); v[i] += j / m[i]; v[i + 1] -= j / m[i + 1]; if (i === n - 2 && !done) { kick = v[n - 1]; done = true; } }
        x[i + 1] = x[i] + radii[i] + radii[i + 1];
      }
    }
    guard([...x, ...v], 'bounce-cascade', 1e3); hist.push([...x]); peak = Math.max(peak, x[n - 1]); grow = Math.max(grow, total() / e0 - 1);
  }
  return { hist, radii, peak, first, kick, grow, start: hist[0][n - 1] };
}
export default {
  id: 'bounce-cascade', title: 'Stacked Ball Drop', hook: ['Same drop.', 'Add a ball.'], reveal: ['The top one', 'took the energy.'], duration: [14, 18],
  captionTemplate: 'Same drop height. Only the stack changes.\n\nThe heavy ball bounces first and hands its energy up the stack, so the lightest ball leaves far faster than it fell.\n\n#physics #momentum #energytransfer #science #satisfying',
  simulate(seed, params = {}) {
    const rng = makeRng(seed); const p = { height: rng.range(0.95, 1.2), g: rng.range(5.6, 6.6), bounce: rng.range(0.88, 0.93), ...params };
    const stacks = [[0.72], [0.72, 0.34], [0.72, 0.4, 0.2]]; const t0 = [1.2, 4.2, 8]; const runs = stacks.map((r) => drop(r, p, 9));
    const c = shuffled(rng, [RED, BLUE, OCHRE, GREEN]);
    return { seed, params: p, runs, t0, colors: c.slice(0, 3), duration: frames(15), revealAt: t0[2] + 2.4, coverAt: t0[1] + 1.25 };
  },
  verify(s) {
    const gain = s.runs.map((r) => (r.kick || r.first * s.params.bounce) / r.first);
    return [check('에너지가 저절로 늘지 않음', s.runs.every((r) => r.grow < 2e-3), `최대 +${Math.max(...s.runs.map((r) => r.grow)).toExponential(1)}`), check('쌓을수록 빨라짐', gain[2] > gain[1] && gain[1] > gain[0], gain.map((g) => `${g.toFixed(1)}배`).join(' < '))];
  },
  buildScene(s) {
    const X = [-3.05, 0, 3.05];
    return {
      balls: s.runs.flatMap((r) => r.radii.map((q, i) => ({ r: q, color: s.colors[i] }))), rods: s.runs.map(() => ({ r: 0.018, kind: CORD })),
      ribbons: [{ pts: [[-4.7, FLOOR - 0.12], [4.7, FLOOR - 0.12]], hh: 0.12, zc: 1, hd: 0.95, color: -1, seed: 15 }, { pts: [[-4.3, BEAM + 0.13], [4.3, BEAM + 0.13]], hh: 0.13, zc: 0.3, hd: 0.28, color: -1, seed: 16 }],
      // 실에 매달려 있다가 실이 말려 올라가면 떨어진다
      frame: (t) => ({ balls: s.runs.flatMap((r, i) => sample(r.hist, t - s.t0[i]).map((y, k) => [X[i], y, Z, 0.35 * (k + 1)])), rods: s.runs.map((r, i) => { const u = Math.min(1, Math.max(0, (t - s.t0[i]) / 0.18)); return [X[i], BEAM, 0.5, X[i], r.start + (BEAM - 0.05 - r.start) * u, Z + (0.5 - Z) * u]; }) }),
    };
  },
};
