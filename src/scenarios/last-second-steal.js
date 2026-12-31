// 마지막 1초 대역전: 결승 직전까지 앞서던 구슬이 막히고, 뒤에 있던 구슬이 먼저 들어간다
import { builder } from '../physics/course.js';

export default {
  id: 'last-second-steal', count: 10, radius: 0.3, spread: 0.8, minRace: 23, maxRace: 34,
  hook: (f) => [`1 in ${f.candidates} runs.`, 'Watch the ending.'],
  caption: (f) => `#${f.loser} led into the last ${f.lead_s} seconds. #${f.winner} took it by ${f.margin}s.`,
  build(rng) {
    const c = builder(rng, this.radius); const d = rng.sign(); const sl = () => rng.range(0.085, 0.11); c.skip(0.6);
    c.field(3, { skip: 0.06 }); c.skip(0.2); c.ramp(d, { slope: sl(), drop: 1.5 }); let r = c.ramp(-d, { slope: sl(), drop: 0.9 });
    c.rotor(r.xe - d * 0.2, c.y - 0.5, { length: 0.85, speed: d * rng.range(1.3, 2.1) }); c.skip(1.7);
    c.flick(-d * 0.8, c.funnel(-d * 0.8, { gap: 1.2, slope: 0.16, drop: 2.2 }), d); c.field(4, { skip: 0.05 }); c.skip(0.1); c.ramp(d, { slope: sl(), drop: 1.5 }); r = c.ramp(-d, { slope: sl(), drop: 1 });
    c.flick(0, c.funnel(0, { gap: 1.2, slope: 0.16, drop: 2.1 }), -d); c.field(3, { reach: 3 }); c.skip(0.1); c.ramp(d, { slope: sl(), drop: 0.9 }); c.funnel(0, { gap: 1.2, slope: 0.16, drop: 0.9 }); c.field(2, { reach: 2.6 }); c.roof(0, { half: 1.9 });
    // 마지막: 양쪽 완만한 경사가 가운데 구멍에서 만난다. 구멍 앞 낮은 턱이 선두를 붙잡는다
    const gap = rng.range(0.98, 1.1); const lo = c.funnel(0, { gap, slope: 0.12, drop: 0.5 });
    for (const s of [-1, 1]) c.pin(s * (gap / 2 + 0.75), lo + 0.09, 0.055, 0.5);
    return c.done(lo - 0.45, { x: 0, y: lo, half: 2.3, gap });
  },
  judge(m) {
    if (m.winner < 0 || m.margin == null || m.margin > 1.2 || !m.leads.length) return null;
    const L = m.leads.at(-1); const lead = m.tw - L.t; if (lead > 2 || L.to !== m.winner || L.p < 0.86) return null;
    // 직전 선두가 얼마나 오래 앞서 있었나
    let held = 0; for (let k = Math.round(L.t * 30) - 1; k >= 0 && m.leaders[k] === L.from; k--) held++; held /= 30;
    const back = m.rankAt(m.tw - 2, m.winner); if (back < 3 || held < 1) return null;
    return { bonus: 6 * Math.min(8, back) + 5 * Math.min(8, held) + 12 * (2 - lead), climax: Math.max(L.t, m.tw - 0.9), hero: m.winner, rival: L.from, facts: { loser: L.from + 1, lead_s: Math.max(0.1, m.tw - L.t).toFixed(1) } };
  },
};
