import { drift, record } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, BRASS, check, CORD, DT, energyCheck, GREEN, OCHRE, pick, RATE, RED, sample, shuffled } from './common.js';

const L = 6.6; const PY = 3.5; const PX = 1.9; const Z = 0.9; const DUR = 18; const R = 0.44; const COILS = 18;
export default {
  id: 'energy-transfer', title: 'Coupled Pendulums', hook: ['Watch it', 'stop.'], reveal: ['The energy just', 'changed sides.'], duration: [18, 18],
  captionTemplate: 'One stops. The other takes over. Then they trade back.\n\nA weak spring links two identical pendulums, so the energy keeps moving from one to the other and nothing is lost.\n\n#physics #resonance #pendulum #energy #satisfying',
  simulate(seed, params = {}) {
    const rng = makeRng(seed); const p = { swings: pick(rng, [11, 12, 13]), trades: 2, amplitude: rng.range(0.28, 0.33), first: rng.sign(), ...params }; const A = p.amplitude;
    const wa = ((2 * Math.PI * p.swings) / DUR) * (1 + (A * A) / 40); const wb = wa + (2 * Math.PI * p.trades) / DUR; const g = wa * wa; const k = (wb * wb - wa * wa) / 2;
    const f = ([a, b, u, v]) => { const d = k * (Math.sin(b) - Math.sin(a)); return [u, v, -g * Math.sin(a) + d * Math.cos(a), -g * Math.sin(b) - d * Math.cos(b)]; };
    const hist = record(f, p.first < 0 ? [-A, 0, 0, 0] : [0, A, 0, 0], { dt: DT, steps: DUR * RATE + 8, sub: 6, label: 'energy-transfer' });
    const energy = drift(hist.map(([a, b, u, v]) => (u * u + v * v) / 2 + g * (2 - Math.cos(a) - Math.cos(b)) + (k * (Math.sin(b) - Math.sin(a)) ** 2) / 2));
    const own = hist.map((s) => { const i = p.first < 0 ? 0 : 1; return s[i + 2] ** 2 / 2 + g * (1 - Math.cos(s[i])); }); let low = 0; for (let i = 0; i < 7 * RATE; i++) if (own[i] < own[low]) low = i;
    return { seed, params: p, hist, energy, left: own[low] / own[0], back: own[DUR * RATE] / own[0], when: low / RATE, colors: shuffled(rng, [RED, BLUE, OCHRE, GREEN]).slice(0, 2), duration: DUR, revealAt: low / RATE + 0.2, coverAt: 0 };
  },
  verify: (s) => [energyCheck(s.energy, 1e-6), check('처음 진자가 거의 완전히 멈춤', s.left < 0.02, `남은 에너지 ${(s.left * 100).toFixed(2)}%, ${s.when.toFixed(1)}초`), check('에너지가 되돌아옴', s.back > 0.85, `${(s.back * 100).toFixed(0)}%`)],
  buildScene(s) {
    const end = (t) => { const q = sample(s.hist, t); return [0, 1].map((i) => [(i ? PX : -PX) + L * Math.sin(q[i]), PY - L * Math.cos(q[i])]); };
    return {
      balls: s.colors.map((c) => ({ r: R, color: c })), rods: [{ r: 0.03, kind: BRASS }, { r: 0.03, kind: BRASS }, ...Array(COILS).fill({ r: 0.02, kind: CORD })],
      ribbons: [{ pts: [[-2.9, PY + 0.16], [2.9, PY + 0.16]], hh: 0.16, zc: 0.8, hd: 0.75, color: -1, seed: 6 }],
      frame: (t) => {
        const q = sample(s.hist, t); const [a, b] = end(t); const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const s0 = R * 0.9; const n = l - 2 * s0;
        const pt = (i) => { const m = s0 + (n * i) / COILS; const w = i === 0 || i === COILS ? 0 : i % 2 ? 0.15 : -0.15; return [a[0] + u[0] * m - u[1] * w, a[1] + u[1] * m + u[0] * w, Z]; };
        return { balls: [[...a, Z, q[0]], [...b, Z, q[1]]], rods: [[-PX, PY, Z, ...a, Z], [PX, PY, Z, ...b, Z], ...Array.from({ length: COILS }, (_, i) => [...pt(i), ...pt(i + 1)])] };
      },
    };
  },
};
