// 결승선 1mm 억까: 결승 턱 바로 앞에서 넘지 못하고 흔들리다가, 뒤에서 온 구슬이 결말을 바꾼다
import { builder, SIDE } from '../physics/course.js';

export default {
  id: 'edge-hang-drama', count: 9, radius: 0.32, spread: 0.85, minRace: 23, maxRace: 36,
  hook: (f) => ['So close.', `1 in ${f.candidates} runs.`],
  verdict: (f) => `${f.stolen ? `#${f.hung} ` : ''}HUNG FOR ${f.hang_s}s`,
  caption: (f) => `#${f.hung} hung on the edge for ${f.hang_s} seconds. ${f.stolen ? `#${f.winner} went in first.` : 'Then a hit from behind sent it in.'}`,
  build(rng) {
    const c = builder(rng, this.radius); const d = rng.sign(); const sl = () => rng.range(0.085, 0.11); c.skip(0.6);
    c.field(3); c.ramp(d, { slope: sl(), drop: 1.5 }); const r = c.ramp(-d, { slope: sl(), drop: 0.9 }); c.rotor(r.xe - d * 0.2, c.y - 0.5, { length: 0.85, speed: d * rng.range(1.2, 1.9) }); c.skip(1.7);
    c.flick(-d * 0.6, c.funnel(-d * 0.6, { gap: 1.25, slope: 0.16, drop: 2.2 }), d); c.field(3, { reach: 3 }); c.roof(0); c.clash({ drop: 0.8 }); c.field(2, { reach: 2.6 }); c.skip(0.1); c.ramp(d, { slope: sl(), drop: 1 }); c.funnel(0, { gap: 1.25, slope: 0.16, drop: 1 }); c.field(2, { reach: 2.6 }); c.skip(0.1); c.ramp(-d, { slope: sl(), drop: 1.4 });
    // 마지막 활주로 끝은 얕은 요람이다. 넘을 힘이 조금 모자란 구슬은 턱 바로 앞까지 올라갔다가 되돌아온다
    const y = c.y; const x0 = -d * (SIDE - 0.05); const at = (x) => x0 + d * x; const DD = 0.05; const pts = [[at(0), y + 0.55], [at(0.35), y + 0.16], [at(0.95), y], [at(3.4), y - DD]]; const w = 2.3; const deep = rng.range(0.2, 0.34); const rise = deep + rng.range(0.3, 0.4);
    for (let i = 1; i <= 20; i++) { const u = i / 20; pts.push([at(3.4 + w * u), y - DD - (u < 0.5 ? deep : rise) * Math.sin(Math.PI * u) ** 2 - (u < 0.5 ? 0 : deep - rise)]); }
    c.rail(pts); const lip = pts.at(-1); const gx = lip[0] + d * 0.62; c.rail([[d * (SIDE - 0.05), lip[1] + 0.5], [lip[0] + d * 1.24, lip[1] + 0.02]]); c.skip(y - lip[1] + 0.5);
    return Object.assign(c.done(lip[1] - 0.55, { x: gx, y: lip[1], half: 1.6, gap: 1.24 }), { lip: { x: lip[0], y: lip[1], d, w } });
  },
  judge(m, course, run, xs, ys) {
    if (m.winner < 0) return null; const n = run.n; const { lip } = course; const { tw } = m; let hung = -1; let hang = 0; let from = 0;
    // 턱 앞 요람에 갇혀 있던 시간 (첫 골인까지만 센다)
    for (let i = 0; i < n; i++) { let s = -1; for (let k = 0; k < m.N && k / 30 <= tw; k++) { const dx = (lip.x - xs[k * n + i]) * lip.d; const inside = dx > -0.12 && dx < lip.w && Math.abs(ys[k * n + i] - lip.y - 0.1) < 0.65; if (inside && s < 0) s = k; if (!inside && !(s >= 0 && dx <= 0)) s = -1; } if (s >= 0 && tw - s / 30 > hang) { hang = tw - s / 30; hung = i; from = s / 30; } }
    if (hung < 0 || hang < 2.2 || hang > 8) return null; const stolen = hung !== m.winner;
    const hits = run.events.filter((e) => e.kind === 3 && (e.a === hung || e.b === hung) && e.t > from + 1 && e.t <= tw && e.j > 0.5); const hit = hits.at(-1); if (!hit) return null;
    // 턱까지 가장 가까이 다가간 횟수: 올라갔다가 되돌아온 봉우리
    let tries = 0; for (let k = Math.round(from * 30) + 2; k < Math.round(tw * 30) - 2; k++) { const f = (q) => (lip.x - xs[q * n + hung]) * lip.d; if (f(k) < 0.75 && f(k) <= f(k - 1) && f(k) < f(k + 1)) tries++; }
    return { bonus: 9 * Math.min(6, hang) + (stolen ? 45 : 12) + 4 * hit.j + 11 * Math.min(4, tries), climax: Math.max(hit.t, tw - 1.1), hero: m.winner, rival: hung, facts: { hung: hung + 1, hang_s: hang.toFixed(1), tries, stolen } };
  },
};
