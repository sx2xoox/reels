import { drift, record } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, check, CORD, DT, energyCheck, GREEN, pick, RATE, RED, OCHRE, sample, shuffled, trail } from './common.js';

const HOLD = 0.9; const A = 2.85; const CX = 0.65; const CY = -2.35; const RAILY = 2.2; const RAILX = -3.95; const Z = 0.6; const PERIOD = 13;
export default {
  id: 'lissajous', title: 'Lissajous Curve', hook: ['Two balls move.', 'One draws.'], reveal: ['Perfect ratio,', 'perfect loop.'], duration: [15.5, 15.5],
  captionTemplate: 'One swings sideways, one swings up and down. The third just follows both.\n\nWhen the two frequencies form a whole-number ratio, the path closes perfectly on itself. That is a Lissajous curve.\n\n#physics #lissajous #math #satisfying #oddlysatisfying',
  simulate(seed, params = {}) {
    const rng = makeRng(seed); const r = pick(rng, [[3, 4], [4, 5], [5, 4], [3, 5], [5, 6], [4, 3]]);
    const p = { nx: r[0], ny: r[1], phase: rng.range(0.32, 0.68) * Math.PI, ...params };
    const wx = (2 * Math.PI * p.nx) / PERIOD; const wy = (2 * Math.PI * p.ny) / PERIOD;
    const hist = record(([x, u, y, v]) => [u, -wx * wx * x, v, -wy * wy * y], [A, 0, A * Math.cos(p.phase), -A * wy * Math.sin(p.phase)], { dt: DT, steps: Math.ceil((PERIOD + 3) * RATE), sub: 4, label: 'lissajous' });
    const e = Math.max(drift(hist.map(([x, u]) => u * u + wx * wx * x * x)), drift(hist.map(([, , y, v]) => v * v + wy * wy * y * y)));
    const end = hist[PERIOD * RATE]; const close = Math.hypot(end[0] - hist[0][0], end[2] - hist[0][2]);
    return { seed, params: p, hist, energy: e, close, colors: shuffled(rng, [RED, BLUE, OCHRE, GREEN]).slice(0, 3), duration: 15.5, revealAt: HOLD + PERIOD - 0.4, coverAt: HOLD + PERIOD * 0.8 };
  },
  verify: (s) => [energyCheck(s.energy, 1e-6), check('궤적이 정확히 닫힘', s.close < 1e-4, `${s.params.nx}:${s.params.ny}, 틈 ${s.close.toExponential(1)}`)],
  buildScene(s) {
    const at = (t) => { const q = sample(s.hist, t - HOLD); return [CX + q[0], CY + q[2]]; };
    return {
      balls: [{ r: 0.24, color: s.colors[1] }, { r: 0.24, color: s.colors[2] }, { r: 0.3, color: s.colors[0] }], rods: [{ r: 0.016, kind: CORD }, { r: 0.016, kind: CORD }],
      ribbons: [{ pts: [[CX - A - 0.5, RAILY - 0.34], [CX + A + 0.5, RAILY - 0.34]], hh: 0.09, zc: 0.55, hd: 0.4, color: -1, seed: 3 }, { pts: [[RAILX - 0.34, CY - A - 0.5], [RAILX - 0.34, CY + A + 0.5]], hh: 0.09, zc: 0.55, hd: 0.4, color: -1, seed: 4 }],
      ink: trail(at, HOLD, s.duration, Z, 0.036, s.colors[0]), inkDecay: 0,
      frame: (t) => { const [x, y] = at(t); return { balls: [[x, RAILY, Z, -x / 0.24], [RAILX, y, Z, y / 0.24], [x, y, Z, 0.3]], rods: [[x, RAILY, Z, x, y, Z], [RAILX, y, Z, x, y, Z]] }; },
    };
  },
};
