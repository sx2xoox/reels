// 연쇄 충돌 나락: 선두가 되튕겨 온 구슬에 정면으로 맞아 거꾸로 밀려나고 순위가 뒤집힌다
import { builder } from '../physics/course.js';

export default {
  id: 'friendly-betrayal', count: 10, radius: 0.3, spread: 0.8, minRace: 23, maxRace: 35,
  hook: (f) => [`#${f.victim} was winning.`, `1 in ${f.candidates} runs.`],
  caption: (f) => `#${f.villain} bounced back and hit the leader head-on. #${f.victim} went from 1st to ${f.fell}.`,
  build(rng) {
    const c = builder(rng, this.radius); const d = rng.sign(); const sl = () => rng.range(0.09, 0.115); c.skip(0.6); c.field(3); c.ramp(d, { slope: sl(), drop: 0.9 }); c.flick(0, c.funnel(0, { gap: 1.2, slope: 0.16, drop: 2.1 }), d);
    // 지붕이 무리를 둘로 가르고, 양쪽에서 달려온 구슬이 가운데 틈에서 정면으로 만난다
    const duel = () => { c.field(2, { reach: 2.4 }); c.roof(0, { half: 1.8 }); c.clash({ gap: 1.25, slope: rng.range(0.15, 0.2), drop: 1 }); };
    duel(); c.field(2, { reach: 2.8 }); c.ramp(-d, { slope: sl(), drop: 1.5 }); const r = c.ramp(d, { slope: sl(), drop: 0.9 }); c.rotor(r.xe + d * 0.2, c.y - 0.5, { length: 0.85, speed: -d * rng.range(1.4, 2.1) }); c.skip(1.7);
    c.funnel(0, { gap: 1.2, slope: 0.16, drop: 0.9 }); duel(); c.field(3); c.skip(0.1); c.ramp(-d, { slope: sl(), drop: 1 }); const lo = c.funnel(0, { gap: 1.1, slope: 0.14, drop: 0.5 }); return c.done(lo - 0.45, { x: 0, y: lo, half: 2.3, gap: 1.1 });
  },
  judge(m, course, run) {
    if (m.winner < 0 || m.margin == null) return null; let best = null;
    for (const e of run.events) {
      if (e.kind !== 3 || e.j < 2 || e.t < 5 || e.t > m.tw - 1.5) continue; const lead = m.leaders[Math.round(e.t * 30) - 1];
      for (const [v, o, v0, v1, u0] of [[e.a, e.b, e.va0, e.va1, e.vb0], [e.b, e.a, e.vb0, e.vb1, e.va0]]) {
        if (v !== lead || v === m.winner || Math.abs(v0) < 0.7 || v0 * v1 > 0 || Math.abs(v1) < 0.5 || u0 * v0 > 0) continue; // 서로 마주 달리다 방향이 뒤집힌 경우만
        const p = m.progress(e.t, v); if (p < 0.35 || p > 0.97) continue; const after = m.rankAt(e.t + 2, v); if (after < 4) continue;
        const s = 6 * e.j + 7 * after + 25 * p; if (!best || s > best.s) best = { s, e, v, o, after };
      }
    }
    if (!best) return null; const ord = ['', '1st', '2nd', '3rd']; return { bonus: best.s, climax: best.e.t, hero: best.v, rival: best.o, facts: { victim: best.v + 1, villain: best.o + 1, fell: ord[best.after] ?? `${best.after}th` } };
  },
};
