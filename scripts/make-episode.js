#!/usr/bin/env node
// 한 편 제작: 후보 판 시뮬레이션 -> 가장 극적인 판 -> Three.js 렌더·소리 합성 -> mp4/커버/캡션/메타
//   node scripts/make-episode.js [--episode N|next] [--seed S] [--candidates 160] [--still 3,win,end] [--out DIR] [--dry-run] [--lite]
// --seed 만 주면 화 번호 없는 미리보기. --lite(절반 해상도)는 점검용이라 verify 를 통과하지 못한다
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { master, synthesize, writeWav } from '../src/audio/synth.js';
import { materialLabel } from '../src/characters.js';
import { FPS } from '../src/director.js';
import { stage } from '../src/episode.js';
import { nextEpisode, planEpisode } from '../src/plan.js';
import { ROOT, openRenderer } from '../src/render.js';
import { findBest } from '../src/search.js';
import { championBefore, recordResult } from '../src/season.js';

const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')); const { values: a } = parseArgs({ options: { episode: { type: 'string' }, seed: { type: 'string' }, candidates: { type: 'string', default: '160' }, still: { type: 'string' }, out: { type: 'string' }, 'dry-run': { type: 'boolean', default: false }, lite: { type: 'boolean', default: false } } });
const seed = a.seed == null ? undefined : Number(a.seed); const count = Number(a.candidates); if (seed !== undefined && !(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)) throw new Error('--seed 는 0~4294967295 의 정수'); if (!(Number.isInteger(count) && count >= 8 && count <= 5000)) throw new Error('--candidates 는 8~5000 의 정수');
const history = read('history.json'); const season = read('season.json'); const entries = read('entries.json'); const preview = seed !== undefined && !a.episode; const plan = preview ? { episode: null, seed } : planEpisode(history, !a.episode || a.episode === 'next' ? nextEpisode(history) : Number(a.episode), seed); const champion = championBefore(season, plan.episode ?? Infinity);
const name = preview ? `preview-${plan.seed}` : `ep${String(plan.episode).padStart(3, '0')}`; const out = path.resolve(a.out ?? path.join(ROOT, 'out', name)); const t0 = Date.now(); const sec = () => `${((Date.now() - t0) / 1000).toFixed(0)}초`;
console.log(`[1/4] ${name} · 시드 ${plan.seed} · 후보 ${count}판`); const best = await findBest(plan.seed, count, (s) => console.log(`  ${s}`)); const st = stage({ seed: plan.seed, k: best.k, entries, champion }); const { m, tl, cast } = st; const w = cast[m.winner];
const streak = recordResult({ ...season, results: season.results.filter((r) => r.episode < (plan.episode ?? Infinity)) }, { episode: plan.episode ?? 1e9, ...st.result }).players[w.id].streak;
console.log(`  RUN #${best.k + 1} (쓸 수 있는 판 ${best.valid}) · 점수 ${best.score} · 우승 ${w.name} · 차이 ${m.margin.toFixed(3)}초 · 영상 ${tl.duration.toFixed(1)}초 · ${sec()}`); if (a['dry-run']) process.exit(0);
fs.mkdirSync(out, { recursive: true }); const work = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-')); let r;
try {
  r = await openRenderer(st, { streak, scale: a.lite ? 0.5 : 1 }); const at = (k) => (k === 'win' ? tl.win - 0.25 : k === 'end' ? tl.duration - 1 : Number(k)); const frame = (t) => Math.max(0, Math.min(tl.frames - 1, Math.round(t * FPS)));
  if (a.still) for (const k of a.still.split(',')) { if (!(at(k) >= 0)) throw new Error('--still 은 초 단위 숫자 또는 win, end'); fs.writeFileSync(path.join(out, `still-${k}.png`), await r.still(frame(at(k)))); console.log(`  still-${k}.png`); }
  else {
    const [raw, wav, mp4] = ['raw.wav', 'mix.wav', 'reel.mp4'].map((f) => path.join(work, f)); const s = synthesize(st); writeWav(raw, s.pcm); master(raw, wav); console.log(`[2/4] 소리: 충돌 ${s.count}번 합성 · ${sec()}`); console.log(`[3/4] 렌더링 ${tl.frames}프레임`); await r.video(wav, mp4, (q) => console.log(`  ${q}`));
    fs.writeFileSync(path.join(out, 'cover.jpg'), await r.still(frame(3.1), 'image/jpeg')); fs.copyFileSync(mp4, path.join(out, 'reel.mp4')); fs.writeFileSync(path.join(out, 'caption.txt'), st.caption); const r3 = (v) => Math.round(v * 1000) / 1000; const show = (i) => ({ id: cast[i].id, name: cast[i].name, material: materialLabel(cast[i].material) });
    fs.writeFileSync(path.join(out, 'meta.json'), `${JSON.stringify({ episode: plan.episode, seed: plan.seed, candidates: count, run: best.k, drama_score: best.score, finish_margin_s: r3(m.margin), winner: show(m.winner), second: show(m.second), third: show(m.third), hook: st.hook, champion_before: champion, streak, slow_motion: [r3(tl.slowFrom), r3(tl.slowTo)], finish_at: r3(tl.win), podium_at: r3(tl.podium), duration: tl.duration, lite: a.lite, entries, result: st.result, finished_at: new Date().toISOString() }, null, 2)}\n`); console.log(`[4/4] 완료 ${path.relative(process.cwd(), out)} · ${sec()} · ${(fs.statSync(mp4).size / 1e6).toFixed(1)}MB`);
  }
} finally { await r?.close(); fs.rmSync(work, { recursive: true, force: true }); }
