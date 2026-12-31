// 고른 판 하나에서 영상에 필요한 것을 모두 만든다 (렌더·소리·검수가 함께 쓴다)
import { COLORS, buildCast, materialLabel } from './characters.js';
import { hookOf, measure, scoreDrama } from './drama.js';
import { buildTimeline, direct } from './director.js';
import { PLAYERS, courseOf, runOf } from './search.js';

export function stage({ seed, k, entries, champion }) {
  const course = courseOf(seed, k); const run = runOf(seed, k, true); const m = measure(run); const cast = buildCast(entries, PLAYERS, seed, champion); const tl = buildTimeline(m); const plan = direct(course, run, m, tl); const id = (i) => cast[i].id;
  const podium = run.finish.slice(0, 3); const names = Object.fromEntries(podium.map((i) => [id(i), cast[i].name])); const hook = hookOf(m, run.n); const w = cast[m.winner];
  const result = { podium: podium.map(id), finalists: run.gates[3].order.map(id), survivors: run.gates[2].order.map(id), names };
  const caption = `${hook[0]}\n\n${run.n} little characters fall through one wooden course. Three gates cut the crowd, one drop decides it.\nWinner: ${w.name} (${materialLabel(w.material)}), ahead by ${m.margin.toFixed(2)}s.\nEvery character has the same size, weight and bounce. Looks never change the odds.\n\n#physics #simulation #satisfying #3danimation #whowillwin\n`;
  return { seed, k, course, run, m, score: scoreDrama(m), cast, champion, tl, plan, hook, result, caption, colors: Object.fromEntries(COLORS.map((c) => [c.id, c.hex])) };
}
