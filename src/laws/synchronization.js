import { record } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, BRASS, check, DARK, DT, frames, OCHRE, RATE, RED, GREEN, sample, search, shuffled, WOOD } from './common.js';

const L = 4.4; const BAR = 1.7; const Z = [0.55, 1.4]; const G = 210; const A0 = 0.125; const ROLL = 0.2; const HOLD = 0.8;
// 롤러 위에서 자유롭게 움직이는 무거운 막대에 시계추(자가 진동자) n 개가 매달려 있다. 막대와 추의 가속도를 연립해서 푼다
const field = (n, p, om) => (s) => {
  const o = new Array(2 * n + 2); let sum = 0; let mass = p.bar + n; const V = s[2 * n + 1];
  const own = []; for (let i = 0; i < n; i++) { const th = s[i]; const w = s[n + i]; own[i] = -(G / L) * om[i] ** 2 * Math.sin(th) - p.mu * ((th / A0) ** 2 - 1) * w; sum += L * (own[i] * Math.cos(th) - w * w * Math.sin(th)); mass -= Math.cos(th) ** 2; }
  const a = -sum / mass;
  for (let i = 0; i < n; i++) { o[i] = s[n + i]; o[n + i] = own[i] - (a / L) * Math.cos(s[i]); }
  o[2 * n] = V; o[2 * n + 1] = a; return o;
};
const order = (s, n, w) => { let a = 0; let b = 0; for (let i = 0; i < n; i++) { const f = Math.atan2(-s[n + i] / w, s[i]); a += Math.cos(f); b += Math.sin(f); } return Math.hypot(a, b) / n; };
export default {
  id: 'synchronization', title: 'Spontaneous Synchronization', hook: ['Nobody tells them', 'to sync.'], reveal: ['They share', 'one shelf.'], duration: [14, 30],
  captionTemplate: 'Five pendulums start out of step. Nobody corrects them.\n\nEach swing nudges the shelf they share, and those tiny nudges pull them all into one rhythm.\n\n#physics #synchronization #metronome #science #satisfying',
  simulate(seed, params = {}) {
    const rng = makeRng(seed); const n = 5; const w = Math.sqrt(G / L);
    return search(() => {
      const p = { bar: rng.range(15, 24), mu: rng.range(1.2, 2.2), ...params };
      const om = Array.from({ length: n }, () => 1 + rng.range(-0.004, 0.004)); const ph = Array.from({ length: n }, () => rng.range(0, 6.283));
      const s0 = [...ph.map((f) => A0 * 1.8 * Math.cos(f)), ...ph.map((f) => -A0 * 1.8 * w * Math.sin(f)), 0, 0];
      s0[2 * n + 1] = -ph.reduce((a, _, i) => a + L * s0[n + i] * Math.cos(s0[i]), 0) / (p.bar + n); // 전체 운동량 0 에서 출발
      if (order(s0, n, w) > 0.45) return null;
      const hist = record(field(n, p, om), s0, { dt: DT, steps: 26 * RATE, sub: 4, label: 'synchronization', limit: 1e3 });
      const r = hist.map((s) => order(s, n, w)); let i = r.length - 1; while (i > 0 && r[i] > 0.985) i--;
      const when = i / RATE; if (when < 8 || when > 18) return null;
      if (hist.some((s) => Math.abs(s[2 * n]) > 0.8)) return null;
      return { seed, params: p, n, hist, from: r[0], to: r.at(-1), when, colors: shuffled(rng, [RED, BLUE, OCHRE, GREEN]).slice(0, 1), duration: frames(HOLD + when + 4.5), revealAt: HOLD + when + 0.8, coverAt: HOLD + when + 2 };
    }, 600);
  },
  verify: (s) => [check('제각각 출발', s.from < 0.45, `질서도 ${s.from.toFixed(2)}`), check('한 박자로 수렴', s.to > 0.985, `질서도 ${s.to.toFixed(3)}, ${s.when.toFixed(1)}초`)],
  buildScene(s) {
    const n = s.n; const gap = 1.42; const y0 = BAR - 0.15 - ROLL; // 롤러 중심
    const shelf = (x, k) => ({ pts: [[x - 0.6, y0 - ROLL - 0.07], [x + 0.6, y0 - ROLL - 0.07]], hh: 0.07, zc: 1, hd: 0.8, color: -1, seed: 70 + k });
    return {
      balls: [...Array.from({ length: n }, () => ({ r: 0.3, color: s.colors[0] })), ...Array(4).fill({ r: ROLL, color: DARK })],
      rods: [...Array(n).fill({ r: 0.03, kind: BRASS }), { r: 0.15, kind: WOOD }, { r: 0.15, kind: WOOD }], ribbons: [shelf(-3.75, 0), shelf(3.75, 1)],
      frame: (t) => {
        const q = sample(s.hist, t - HOLD); const X = q[2 * n]; const balls = []; const rods = [];
        for (let i = 0; i < n; i++) { const x = X + (i - (n - 1) / 2) * gap; const z = Z[i % 2]; const th = q[i]; balls.push([x + L * Math.sin(th), BAR - L * Math.cos(th), z, th]); rods.push([x, BAR, z, balls[i][0], balls[i][1], z]); }
        for (const z of Z) { rods.push([X - 4.3, BAR, z, X + 4.3, BAR, z]); for (const x of [-3.75, 3.75]) balls.push([x + X / 2, y0, z, -X / 2 / ROLL]); }
        return { balls, rods };
      },
    };
  },
};
