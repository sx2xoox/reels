// 기적의 생존: 층마다 놓인 함정 바구니에 거의 다 갇히고 하나만 끝까지 내려간다
import { builder, SIDE } from '../physics/course.js';

export default {
  id: 'one-in-thousand-clutch', count: 24, radius: 0.24, perRow: 12, spread: 0.66, minRace: 23, maxRace: 36,
  hook: (f) => [`${f.count} drop. 1 survives.`, `1 in ${f.candidates} runs.`],
  caption: (f) => `${f.count} went in. Only #${f.winner} came out.`,
  build(rng) {
    const c = builder(rng, this.radius); let d = rng.sign(); c.skip(0.5); const traps = []; const L = SIDE - 0.05;
    const row = (open) => { // 벽에서 벽까지 바구니를 놓고 open 칸만 비운다
      const n = 6; const w = (2 * L) / n; const top = c.y; const depth = 0.95;
      for (let i = 0; i <= n; i++) if (!(open.includes(i - 1) && open.includes(i))) c.rail([[-L + i * w, top], [-L + i * w, top - depth]], { posts: 'top' });
      for (let i = 0; i < n; i++) if (!open.includes(i)) { c.rail([[-L + i * w, top - depth], [-L + (i + 1) * w, top - depth]], { e: 0.15, posts: 'none' }); traps.push({ x0: -L + i * w, x1: -L + (i + 1) * w, y0: top - depth - 0.05, y1: top + 0.1 }); }
      c.skip(depth + 0.75);
    };
    const near = (k) => { const a = [1, 2, 3, 4]; const o = []; while (o.length < k) o.push(a.splice(Math.floor(rng.next() * a.length), 1)[0]); return o; };
    const pins = (rows, reach) => c.field(rows, { dx: 1.1, dy: 0.85, pr: 0.08, reach });
    pins(3); row(near(3)); c.funnel(0, { gap: 1, slope: 0.17, drop: 0.95 });
    for (let k = 0; k < 4; k++) { if (k % 2) { c.rotor(0, c.y - 0.35, { arms: 4, length: 0.8, speed: d * rng.range(1.4, 2.2) }); c.skip(1.7); d = -d; } pins(3, 3.4); row(near(2)); if (k < 3) c.funnel(0, { gap: 1, slope: 0.17, drop: 0.95 }); }
    const lo = c.funnel(0, { gap: 0.95, slope: 0.16, drop: 0.4 }); const course = c.done(lo - 0.45, { x: 0, y: lo, half: 1.2, gap: 0.95 }); course.traps = traps; return course;
  },
  judge(m, course, run) {
    if (run.order.length !== 1) return null; const w = m.winner; // 나머지가 모두 바구니에 갇혔는지
    for (let i = 0; i < run.n; i++) if (i !== w) { if (!course.traps.some((t) => run.x[i] > t.x0 && run.x[i] < t.x1 && run.y[i] > t.y0 && run.y[i] < t.y1 + 0.6)) return null; }
    // 생존자가 함정 가장자리를 스친 횟수
    const rims = run.events.filter((e) => e.a === w && e.kind === 0 && e.j > 0.7 && course.traps.some((t) => Math.abs(e.y - (t.y1 - 0.1)) < 0.3 && (Math.abs(e.x - t.x0) < 0.12 || Math.abs(e.x - t.x1) < 0.12)));
    if (!rims.length) return null; const last = rims.at(-1); if (m.progress(last.t, w) < 0.72) return null; // 결말 가까이에서 벌어진 장면만
   
    let company = 0; const tl = last.t; for (let i = 0; i < run.n; i++) if (i !== w && m.progress(tl, i) > m.progress(tl, w) - 0.1) company++;
    return { bonus: 14 * Math.min(6, rims.length) + 50 * m.progress(last.t, w) + 3 * m.streak + 2 * Math.min(6, company), climax: last.t, hero: w, rival: -1, facts: { rims: rims.length } };
  },
};
