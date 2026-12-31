// 한 판이 얼마나 극적인지 기록에서 잰다. 결과를 바꾸는 코드는 없고, 여러 판 중 가장 극적인 판을 고르기만 한다.
import { FINALISTS } from './course.js';
const SAMPLE = 0.1; const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function measure(run) {
  if (run.bad || run.finish.length < 3) return { valid: false }; const [w, s, th] = run.finish; const win = run.finishAt[w]; const third = run.finishAt[th]; const cuts = [1, 2, 3].map((g) => ({ place: run.gates[g].order.indexOf(w) + 1, of: run.gates[g].order.length })); const open = run.gates[4].open;
  const rankAt = (t) => { const y = run.samples[Math.min(run.samples.length - 1, Math.round(t / SAMPLE))]; let r = 1; for (let i = 0; i < run.n; i++) if (i !== w && run.out[i] > t && y[i] < y[w]) r++; return r; };
  // 파이널 드롭의 선두 교체: 새 선두가 0.2초 이상 유지되고 0.15 이상 앞설 때만 센다
  let leads = 0; let lastLead = 0; let cur = -1; let cand = -1; let since = 0; for (let k = Math.ceil((open + 0.4) / SAMPLE); k * SAMPLE < win; k++) { const y = run.samples[k]; let a = -1; for (let i = 0; i < run.n; i++) if (run.out[i] > k * SAMPLE && (a < 0 || y[i] < y[a])) a = i; if (cur >= 0 && a !== cur && y[cur] - y[a] < 0.15 && k * SAMPLE < win - 0.1) continue; if (a !== cand) { cand = a; since = k; } if (cand !== cur && (k - since >= 2 || cur < 0)) { if (cur >= 0) { leads++; lastLead = since * SAMPLE; } cur = cand; } }
  const early = run.gates[1].open < Infinity ? rankAt(run.gates[1].open) : 1; const late = rankAt(win - 1.5); const sFinal = rankAt(open);
  const ok = win > 21 && win < 35 && third - win < 2.6 && open > run.gates[3].close && run.gates[2].close < run.gates[3].close && cuts.every((c) => c.place > 0) && cuts[2].of >= FINALISTS && cuts[2].of <= FINALISTS + 3;
  return { valid: ok, winner: w, second: s, third: th, win, thirdAt: third, margin: run.finishAt[s] - win, cuts, spare: Math.min(...cuts.map((c) => c.of - c.place)), early, late, finalStart: sFinal, leads, lastLead: leads ? win - lastLead : null, finalOpen: open };
}
export function scoreDrama(m) {
  if (!m.valid) return -100;
  const photo = 34 * Math.exp(-m.margin / 0.14); const reversal = m.late > 1 ? 16 + Math.min(4, m.late - 1) * 5 : 0; const narrow = m.spare === 0 ? 24 : m.spare <= 2 ? 17 : m.spare <= 6 ? 8 : 0;
  const comeback = 14 * clamp((m.early - 60) / 220, 0, 1); const leads = Math.min(5, m.leads) * 3.5; const spread = m.thirdAt - m.win < 1.5 ? 5 : 0;
  return Math.round((photo + reversal + narrow + comeback + leads + spread) * 10) / 10;
}
// 훅은 이 판에서 실제로 일어난 일로만 고른다
export function hookOf(m, players) {
  if (m.spare === 0) return ['The winner almost got cut.', 'Last one through a gate.'];
  if (m.margin < 0.06) return ['Too close to call.', `${players} fall. ${m.margin.toFixed(2)}s decides it.`];
  if (m.late >= 3) return ['Watch the last second.', 'The leader does not win.'];
  if (m.early > 200) return ['The winner starts near last.', `${m.early}th of ${players} at the first gate.`];
  if (m.late > 1) return ['Who survives the final drop?', 'The leader does not win.'];
  return ['Who survives the final drop?', `${players} fall. One wins.`];
}
