// 고른 판 하나를 영상에 필요한 모든 것(기록, 시간표, 카메라, 자막 사실)으로 펼친다
import { camera, facts, timeline, trapTimes } from './director.js';
import { stateAt } from './physics/world.js';
import { getScenario, makeCourse, play } from './scenarios/index.js';

export const TAGS = '#marblerace #physics #satisfying #closecall #simulation';
export function stage(id, pick) {
  const sc = getScenario(id); const built = makeCourse(sc, pick.courseSeed); const p = play(sc, built, pick.courseSeed, pick.run, { record: true }); if (!p.score) throw new Error('이 판은 시나리오 조건을 만족하지 않아요');
  p.runNo = pick.run; p.outAt = trapTimes(built.course, p); const tl = timeline(p); const cam = camera(sc, built.course, p, tl); const f = facts(sc, p, pick.candidates);
  const speedAt = (t) => { const s = tl.sim(t); if (s <= 0) return 0; const cy = cam[Math.min(cam.length - 1, Math.round(t * 30))][1]; let sum = 0; for (let i = 0; i < p.run.n; i++) { const a = stateAt(p.run, i, s); const b = stateAt(p.run, i, s + 0.02); if (Math.abs(a[1] - cy) < 9) sum += Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02; } return (sum / 6) * tl.speed(t); };
  const caption = `${sc.hook(f).join(' ')}\n\n${sc.caption(f)}\nPicked from ${f.candidates} simulated runs${f.margin ? `. Finish margin: ${f.margin}s` : ''}. Nothing is scripted.\n\n${TAGS}\n`;
  return { sc, course: built.course, p, tl, cam, facts: f, caption, speedAt };
}
