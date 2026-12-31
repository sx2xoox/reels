import { guard } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, check, DT, energyCheck, FPS, OCHRE, RED, shuffled } from './common.js';

const Z = 0.95; const WALL = -4.25; const RS = 0.27; const HOLD = 1.0; const DUR = 14;
// 벽-작은 공-큰 공의 완전 탄성 충돌. 다음 충돌 시각을 정확히 구해 건너뛰는 사건 구동 적분
function bounce(M, x0, X0, v, dur) {
  let x = x0; let X = X0; let u = 0; let V = -v; let t = 0; const hits = []; const e0 = (M * V * V) / 2; let worst = 0; const segs = [[0, x, u, X, V]];
  for (;;) {
    const a = u < 0 ? -x / u : Infinity; const b = V < u ? (X - x) / (u - V) : Infinity; const d = Math.min(a, b); if (!(d < 1e6)) break;
    t += d; x += u * d; X += V * d; if (a < b) { x = 0; u = -u; } else { const c = (u + M * (2 * V - u)) / (1 + M); V = (2 * u + (M - 1) * V) / (1 + M); u = c; X = x; }
    guard([x, X, u, V], 'collision-pi'); hits.push(t); segs.push([t, x, u, X, V]); worst = Math.max(worst, Math.abs((u * u + M * V * V) / 2 / e0 - 1));
  }
  const pos = []; let k = 0; for (let i = 0; i <= Math.ceil(dur / DT) + 8; i++) { const q = i * DT; while (k < segs.length - 1 && segs[k + 1][0] <= q) k++; const s = segs[k]; pos.push([s[1] + s[2] * (q - s[0]), s[3] + s[4] * (q - s[0])]); }
  return { hits, pos, energy: worst };
}
export default {
  id: 'collision-pi', title: 'Collisions That Count Pi', hook: ['Count', 'the hits.'], reveal: ['3, 31, 314.', "That's pi."], duration: [14, 14],
  captionTemplate: 'Count the hits: 3, 31, 314.\n\nMake the big ball 100 times heavier and you get the next digit of pi. No circle in sight, just perfect elastic collisions.\n\n#physics #pi #math #collision #mindblowing',
  simulate(seed, params = {}) {
    const rng = makeRng(seed); const p = { speed: rng.range(1.45, 1.75), small: rng.range(1.5, 2.2), big: rng.range(4.3, 4.9), ...params };
    const rows = [[1, RS], [100, 0.62], [10000, 0.98]].map(([M, r]) => ({ M, r, ...bounce(M, p.small, p.big, p.speed, DUR) }));
    const last = Math.max(...rows.map((r) => r.hits.at(-1)));
    return { seed, params: p, rows, colors: shuffled(rng, [RED, BLUE, OCHRE]), duration: DUR, revealAt: HOLD + last + 1.4, coverAt: HOLD + rows[2].hits[156] };
  },
  verify: (s) => [energyCheck(Math.max(...s.rows.map((r) => r.energy)), 1e-9), check('충돌 횟수 = 원주율 자릿수', s.rows.every((r, i) => r.hits.length === [3, 31, 314][i]), s.rows.map((r) => r.hits.length).join(', '))],
  buildScene(s) {
    const rail = [2.05, -1.35, -5.35]; const labels = []; const balls = []; const ribbons = [];
    s.rows.forEach((r, i) => {
      balls.push({ r: RS, color: s.colors[0] }, { r: r.r, color: s.colors[1] });
      ribbons.push({ pts: [[WALL - 0.2, rail[i] - 0.09], [5.2, rail[i] - 0.09]], hh: 0.09, zc: Z, hd: 0.5, color: -1, seed: 20 + i }, { pts: [[WALL - 0.12, rail[i]], [WALL - 0.12, rail[i] + 1.15]], hh: 0.12, zc: Z, hd: 0.5, color: -1, seed: 30 + i });
      let from = 0; let shown = 0; const count = (f) => { const t = f / FPS - HOLD; let c = 0; while (c < r.hits.length && r.hits[c] <= t) c++; return c; };
      for (let f = 0; f <= DUR * FPS; f++) { const c = count(f); if (c !== shown || f === DUR * FPS) { labels.push({ text: String(shown), x: 4.35, y: rail[i] + 2 * r.r + 1.06, size: 1.05, t0: (from - 0.25) / FPS, t1: (f - 0.5) / FPS }); from = f; shown = c; } }
    });
    return {
      balls, ribbons, labels,
      frame: (t) => { const k = Math.max(0, Math.round((t - HOLD) / DT)); return { balls: s.rows.flatMap((r, i) => { const [x, X] = r.pos[k]; const a = WALL + RS + x; return [[a, rail[i] + RS, Z, 0.3], [a + (X - x) + 2 * Math.sqrt(RS * r.r), rail[i] + r.r, Z, 0.3]]; }) }; },
    };
  },
};
