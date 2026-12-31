import { drift, record } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, BRASS, byTime, check, DEG, DT, energyCheck, GREEN, OCHRE, RATE, RED, sample, search, shuffled, trail } from './common.js';

const L = 2.2; const PY = -0.6; const HOLD = 1.2; const Z = [1.15, 0.6]; const DUR = 19;
const field = (g) => ([a, b, p, q]) => { // 질량과 길이가 같은 이중진자의 운동방정식
  const d = a - b; const k = g / L; const den = 3 - Math.cos(2 * d);
  return [p, q, (-3 * k * Math.sin(a) - k * Math.sin(a - 2 * b) - 2 * Math.sin(d) * (q * q + p * p * Math.cos(d))) / den, (2 * Math.sin(d) * (2 * p * p + 2 * k * Math.cos(a) + q * q * Math.cos(d))) / den];
};
const energy = (g, [a, b, p, q]) => p * p + 0.5 * q * q + p * q * Math.cos(a - b) - (g / L) * (2 * Math.cos(a) + Math.cos(b));
const tip = (s) => [L * (Math.sin(s[0]) + Math.sin(s[1])), PY - L * (Math.cos(s[0]) + Math.cos(s[1]))];
export default {
  id: 'chaos', title: 'Double Pendulum Chaos', hook: ['Same start.', '0.06° apart.'], reveal: ['Same rules.', 'Different fate.'], duration: [19, 19],
  captionTemplate: 'Same start, 0.001 radians apart. Watch them forget each other.\n\nBoth double pendulums obey the same equations. In a chaotic system, a tiny difference grows exponentially.\n\n#physics #chaostheory #doublependulum #science #satisfying',
  simulate(seed, params = {}) {
    const rng = makeRng(seed);
    return search(() => {
      const p = { a: rng.range(100, 170) * rng.sign(), b: rng.range(100, 178) * rng.sign(), delta: 0.001, g: 13, ...params };
      const go = (d) => record(field(p.g), [p.a * DEG + d, p.b * DEG, 0, 0], { dt: DT, steps: Math.ceil((DUR - HOLD) * RATE) + 8, sub: 20, label: 'chaos' });
      const runs = [go(0), go(p.delta)];
      const i = runs[0].findIndex((s, k) => { const a = tip(s); const b = tip(runs[1][k]); return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.6; });
      const split = i / RATE; if (!params.a && !(split > 5 && split < 9)) return null;
      const scale = (p.g / L) * 3;
      return { seed, params: p, runs, split, energy: Math.max(...runs.map((r) => drift(r.map((s) => energy(p.g, s)), scale))), colors: shuffled(rng, [RED, BLUE, OCHRE, GREEN]).slice(0, 2), duration: DUR, revealAt: HOLD + split + 2.2, coverAt: HOLD + split + 3 };
    });
  },
  verify: (s) => [energyCheck(s.energy, 1e-6), check('출발 차이 0.001 rad', Math.abs(s.runs[1][0][0] - s.runs[0][0][0] - 0.001) < 1e-9, '0.001 rad'), check('눈에 보이게 갈라짐', s.split > 0 && s.split < 14, `출발 ${s.split.toFixed(1)}초 뒤`)],
  buildScene(s) {
    const pose = (k, t) => sample(s.runs[k], t - HOLD);
    return {
      balls: [0, 0, 1, 1].map((c, i) => ({ r: i % 2 ? 0.27 : 0.17, color: s.colors[c] })), rods: Array(4).fill({ r: 0.045, kind: BRASS }), pegs: [[0, PY, 0.09, 1.4]],
      ink: byTime(trail((t) => tip(pose(1, t)), HOLD, DUR, Z[0], 0.028, s.colors[1]), trail((t) => tip(pose(0, t)), HOLD, DUR, Z[0], 0.028, s.colors[0])), inkDecay: 5.5,
      frame: (t) => { const o = { balls: [], rods: [] }; for (const k of [0, 1]) { const q = pose(k, t); const m = [L * Math.sin(q[0]), PY - L * Math.cos(q[0])]; const e = tip(q); o.balls.push([...m, Z[k], q[0]], [...e, Z[k], q[1]]); o.rods.push([0, PY, Z[k], ...m, Z[k]], [...m, Z[k], ...e, Z[k]]); } return o; },
    };
  },
};
