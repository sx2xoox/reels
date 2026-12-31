import { drift, record } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, check, CORD, DT, energyCheck, OCHRE, pick, RATE, RED, sample, shuffled } from './common.js';

const DUR = 30; const LMAX = 9.9; const PY = 3.85; const GAP = 0.3;
export default {
  id: 'pendulum-wave', title: 'Pendulum Wave', hook: ['Wait for', 'the colors.'], reveal: ['They were never', 'out of order.'], duration: [30, 30],
  captionTemplate: 'Wait for the colors to split.\n\nEach pendulum makes exactly one more swing than the next in 30 seconds, so the chaos always comes back in order.\n\n#physics #pendulumwave #science #satisfying #oddlysatisfying',
  simulate(seed, params = {}) {
    const rng = makeRng(seed);
    const p = { slowest: pick(rng, [17, 18, 19]), count: 13, groups: pick(rng, [2, 3]), amplitude: rng.range(0.32, 0.37), side: rng.sign(), ...params };
    const A = p.amplitude * p.side;
    const g = LMAX * ((2 * Math.PI * p.slowest) / DUR) ** 2 * (1 + A ** 2 / 16 + (11 * A ** 4) / 3072 + (173 * A ** 6) / 737280) ** 2; // 진폭에 따라 길어지는 주기까지 계산에 넣는다
    const lens = Array.from({ length: p.count }, (_, k) => LMAX * (p.slowest / (p.slowest + k)) ** 2);
    const hist = lens.map((L) => record(([th, w]) => [w, (-g / L) * Math.sin(th)], [A, 0], { dt: DT, steps: DUR * RATE + 8, sub: 6, label: 'pendulum-wave' }));
    const e = Math.max(...hist.map((h, k) => drift(h.map(([th, w]) => (lens[k] * w * w) / 2 - g * Math.cos(th)), g * (1 - Math.cos(A)))));
    const colors = shuffled(rng, [RED, BLUE, OCHRE]);
    return { seed, params: p, lens, hist, g, energy: e, colors, duration: DUR, revealAt: DUR / p.groups + 0.6, coverAt: DUR / p.groups };
  },
  verify(s) {
    const n = DUR * RATE; const A = s.hist[0][0][0];
    const back = Math.max(...s.hist.map((h) => Math.abs(h[n][0] - A)));
    const at = s.hist.map((h) => h[n / s.params.groups][0]);
    const group = Math.max(...at.map((v, k) => Math.abs(v - at[k % s.params.groups])));
    return [energyCheck(s.energy, 1e-6), check('30초 뒤 처음 자리로 복귀', back < 1e-3, `최대 ${back.toExponential(1)} rad`), check(`1/${s.params.groups} 지점에서 ${s.params.groups}무리로 정렬`, group < 1e-3, `${group.toExponential(1)} rad`)];
  },
  buildScene(s) {
    const n = s.lens.length; const z = s.lens.map((_, k) => 0.45 + k * GAP); // 긴 진자가 벽에 가깝다
    return {
      balls: s.lens.map((_, k) => ({ r: 0.185, color: s.colors[k % s.params.groups] })), rods: s.lens.map(() => ({ r: 0.014, kind: CORD })),
      ribbons: [{ pts: [[-1, PY + 0.16], [1, PY + 0.16]], hh: 0.16, zc: 0.25 + (n * GAP) / 2, hd: 0.25 + (n * GAP) / 2, color: -1, seed: 5 }],
      loopText: true,
      frame: (t) => { const b = s.lens.map((L, k) => { const th = sample(s.hist[k], t)[0]; return [Math.sin(th) * L, PY - Math.cos(th) * L, z[k], th]; }); return { balls: b, rods: b.map((q, k) => [0, PY, z[k], q[0], q[1], q[2]]) }; },
    };
  },
};
