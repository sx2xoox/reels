import { record } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, byTime, check, DT, frames, GREEN, OCHRE, RATE, RED, sample, search, shuffled, trail } from './common.js';

const Z = [0.62, 0.34]; const HOLD = 0.7; const K = 0.2; const LEN = 24;
const field = ([x, y, z]) => [10 * (y - x), x * (28 - z) - y, x * y - (8 / 3) * z];
const wall = (s) => [s[0] * K, s[2] * K - 6.1];
export default {
  id: 'lorenz', title: 'Lorenz Attractor', hook: ['Two dots.', 'Almost identical.'], reveal: ['The butterfly', 'effect.'], duration: [16, 24],
  captionTemplate: 'Two points start almost on top of each other. Then they do not.\n\nThis is the Lorenz system, a tiny model of weather. It is why long forecasts fail, and it happens to look like a butterfly.\n\n#physics #chaostheory #butterflyeffect #lorenz #math',
  simulate(seed, params = {}) {
    const rng = makeRng(seed);
    return search(() => {
      const p = { x: rng.range(-12, 12), y: rng.range(-12, 12), z: rng.range(15, 35), delta: 0.001, ...params }; const run = (d) => record(field, [p.x + d, p.y, p.z], { dt: DT, steps: LEN * RATE, sub: 8, label: 'lorenz', limit: 200 });
      // 끌개 위에서 출발하도록 잠깐 먼저 흘려보낸다
      const warm = record(field, [p.x, p.y, p.z], { dt: DT, steps: 4 * RATE, sub: 8, label: 'lorenz', limit: 200 }).at(-1); [p.x, p.y, p.z] = warm;
      const runs = [run(0), run(p.delta)]; const i = runs[0].findIndex((s, k) => Math.hypot(...wall(s).map((v, c) => v - wall(runs[1][k])[c])) > 0.7); const split = i / RATE;
      if (!(split > 7 && split < 12)) return null;
      const fine = record(field, [p.x, p.y, p.z], { dt: DT, steps: 5 * RATE, sub: 16, label: 'lorenz', limit: 200 }).at(-1); const conv = Math.hypot(...fine.map((v, c) => v - runs[0][5 * RATE][c]));
      return { seed, params: p, runs, split, conv, colors: shuffled(rng, [RED, BLUE, OCHRE, GREEN]).slice(0, 2), duration: frames(HOLD + split + 9), revealAt: HOLD + split + 2, coverAt: HOLD + split + 5 };
    });
  },
  verify(s) {
    const b = Math.max(...s.runs.flat().map((q) => Math.max(Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2])))); const both = s.runs[0].some((q) => q[0] > 8) && s.runs[0].some((q) => q[0] < -8);
    return [check('적분 간격을 반으로 줄여도 같은 해', s.conv < 1e-4, `차이 ${s.conv.toExponential(1)}`), check('끌개 안에 머묾', b < 60 && both, `최대 ${b.toFixed(0)}`), check('두 점이 갈라짐', s.split > 0, `${s.split.toFixed(1)}초 뒤`)];
  },
  buildScene: (s) => ({
    balls: s.colors.map((c) => ({ r: 0.24, color: c })), ink: byTime(...[1, 0].map((k) => trail((t) => wall(sample(s.runs[k], t - HOLD)), HOLD, s.duration, Z[0], 0.026, s.colors[k]))), inkDecay: 9,
    frame: (t) => ({ balls: [0, 1].map((k) => [...wall(sample(s.runs[k], t - HOLD)), Z[k], 0.4]) }),
  }),
};
