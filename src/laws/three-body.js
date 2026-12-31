import { guard, rk4 } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, byTime, check, COLOR_NAME, DT, energyCheck, frames, OCHRE, RATE, RED, sample, search, shuffled, trail } from './common.js';

const Z = [0.45, 0.62, 0.79]; const HOLD = 1; const CY = -1.0; const G = 6;
const field = (m) => (s) => {
  const o = new Array(12).fill(0);
  for (let i = 0; i < 3; i++) { o[i * 4] = s[i * 4 + 2]; o[i * 4 + 1] = s[i * 4 + 3]; for (let j = 0; j < 3; j++) if (j !== i) { const dx = s[j * 4] - s[i * 4]; const dy = s[j * 4 + 1] - s[i * 4 + 1]; const d2 = dx * dx + dy * dy; const k = (G * m[j]) / (d2 * Math.sqrt(d2)); o[i * 4 + 2] += k * dx; o[i * 4 + 3] += k * dy; } }
  return o;
};
const nearest = (s) => Math.min(...[[0, 1], [0, 2], [1, 2]].map(([i, j]) => Math.hypot(s[i * 4] - s[j * 4], s[i * 4 + 1] - s[j * 4 + 1])));
const energy = (m, s) => { let e = 0; for (let i = 0; i < 3; i++) { e += (m[i] * (s[i * 4 + 2] ** 2 + s[i * 4 + 3] ** 2)) / 2; for (let j = i + 1; j < 3; j++) e -= (G * m[i] * m[j]) / Math.hypot(s[i * 4] - s[j * 4], s[i * 4 + 1] - s[j * 4 + 1]); } return e; };
const inside = (x, y, k = 0) => Math.abs(x) < 4.5 + k && y > -5.9 - CY - k && y < 5.0 - CY + k;
export default {
  id: 'three-body', title: 'Three-Body Problem', hook: ['One of them', 'gets thrown out.'], reveal: ['No formula', 'predicts this.'], duration: [12, 24],
  captionTemplate: 'Pick one before it gets thrown out.\n\nThree masses, only gravity between them. There is no general formula for their paths, so every orbit here is computed step by step.\n\n#physics #threebodyproblem #gravity #space #science',
  simulate(seed, params = {}) {
    const rng = makeRng(seed);
    return search(() => {
      const m = [1, rng.range(0.8, 1.2), rng.range(0.8, 1.2)]; const f = field(m); const M = m[0] + m[1] + m[2];
      let s = []; const base = rng.range(0, 6.28); for (let i = 0; i < 3; i++) { const a = base + i * 2.094 + rng.range(-0.35, 0.35); const r = rng.range(2.2, 3.4); const v = rng.range(0.35, 0.95); s.push(r * Math.cos(a), r * Math.sin(a) * 1.15, -v * Math.sin(a), v * Math.cos(a)); }
      for (let c = 0; c < 4; c++) { let q = 0; for (let i = 0; i < 3; i++) q += m[i] * s[i * 4 + c]; for (let i = 0; i < 3; i++) s[i * 4 + c] -= q / M; } // 질량중심 고정
      const e0 = energy(m, s); const hist = [s]; let worst = 0; let out = -1; let when = 0;
      for (let k = 1; k < 24 * RATE; k++) {
        const near = nearest(s); if (near < 0.3) return null; // 너무 가까운 조우는 실제로는 충돌이다
        const sub = Math.min(400, Math.ceil(6 + 10 / near ** 1.5)); for (let q = 0; q < sub; q++) s = rk4(f, s, DT / sub);
        guard(s, 'three-body', 1e3); hist.push(s); worst = Math.max(worst, Math.abs(energy(m, s) / e0 - 1)); if (worst > 1e-5) return null;
        if (out < 0) { for (let i = 0; i < 3; i++) if (!inside(s[i * 4], s[i * 4 + 1])) out = i; if (out >= 0) { when = k / RATE; if (when < 9.6 || when > 19) return null; } }
        else if (k / RATE > when + 1.8) break;
        if (out >= 0) for (let i = 0; i < 3; i++) if (i !== out && !inside(s[i * 4], s[i * 4 + 1], -0.2)) return null;
      }
      if (out < 0) return null;
      const d = hist.at(-1); const o = out * 4; const others = [0, 1, 2].filter((i) => i !== out); const pm = m[others[0]] + m[others[1]];
      const rel = [0, 1, 2, 3].map((c) => d[o + c] - (m[others[0]] * d[others[0] * 4 + c] + m[others[1]] * d[others[1] * 4 + c]) / pm);
      const escape = (rel[2] ** 2 + rel[3] ** 2) / 2 - (G * M) / Math.hypot(rel[0], rel[1]); if (escape <= 0) return null; // 정말 탈출 속도를 넘었는지
      const colors = shuffled(rng, [RED, BLUE, OCHRE]);
      return { seed, params: { masses: m, ...params }, hist, energy: worst, out, escape, colors, reveal: [`${COLOR_NAME[colors[out]]} is gone.`, 'Forever.'], duration: frames(HOLD + when + 1.8), revealAt: HOLD + when + 0.1, coverAt: HOLD + when - 0.9 };
    }, 4000);
  },
  verify: (s) => [energyCheck(s.energy, 1e-5), check('탈출 속도 초과', s.escape > 0, `탈출 에너지 ${s.escape.toFixed(3)}`)],
  buildScene(s) {
    const at = (i, t) => { const q = sample(s.hist, t - HOLD); return [q[i * 4], q[i * 4 + 1] + CY]; };
    return {
      balls: s.colors.map((c, i) => ({ r: 0.26 * Math.cbrt(s.params.masses[i]), color: c })), ink: byTime(...[0, 1, 2].map((i) => trail((t) => at(i, t), HOLD, s.duration, Z[i], 0.026, s.colors[i]))), inkDecay: 4.5,
      frame: (t) => ({ balls: [0, 1, 2].map((i) => [...at(i, t), Z[i], 0.4 * i]) }),
    };
  },
};
