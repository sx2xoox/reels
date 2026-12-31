#!/usr/bin/env node
// 한 편 제작: 후보 판 탐색 -> miracleScore 1위 -> 렌더·소리 합성 -> mp4/커버/캡션/메타
//   node scripts/make-episode.js [--episode N|next] [--scenario ID] [--seed S] [--candidates 800] [--still 3.5,peak,win] [--dry-run] [--out DIR] [--lite]
// 대기열·이력 기록은 verify.js 를 통과한 뒤 scripts/queue.js add 가 한다. --lite 는 스틸 미리보기에만 쓴다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { master, synthesize, writeWav } from '../src/audio/synth.js';
import { FPS } from '../src/director.js';
import { stage } from '../src/episode.js';
import { nextEpisode, planEpisode } from '../src/plan.js';
import { buildRenderer, renderStill, renderVideo } from '../src/render/index.js';
import { buildTracks, writeScene } from '../src/render/scene.js';
import { hashSeed } from '../src/rng.js';
import { getScenario } from '../src/scenarios/index.js';
import { findMiracle } from '../src/search.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const { values: a } = parseArgs({ options: { episode: { type: 'string' }, scenario: { type: 'string' }, seed: { type: 'string' }, candidates: { type: 'string', default: '800' }, still: { type: 'string' }, out: { type: 'string' }, lite: { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false } } });

const seed = a.seed == null ? undefined : Number(a.seed); const per = Number(a.candidates);
if (seed !== undefined && !(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)) throw new Error('--seed 는 0~4294967295 의 정수');
if (!(Number.isInteger(per) && per >= 20 && per <= 20000)) throw new Error('--candidates 는 20~20000 의 정수');
if (a.lite && !a.still) throw new Error('--lite 는 --still 미리보기에만 쓸 수 있어요. 완성본은 항상 1080x1920 으로 그립니다');
// --scenario 만 주면 화 번호 없는 미리보기로 만든다
const preview = a.scenario && !a.episode; const history = read('history.json');
const plan = preview ? { episode: null, scenario: a.scenario, seed: seed ?? hashSeed('preview', a.scenario) } : planEpisode(read('catalog.json'), history, !a.episode || a.episode === 'next' ? nextEpisode(history) : Number(a.episode), { scenario: a.scenario, seed });
getScenario(plan.scenario); const name = preview ? `preview-${plan.scenario}-${plan.seed}` : `ep${String(plan.episode).padStart(3, '0')}`; const out = path.resolve(a.out ?? path.join(ROOT, 'out', name));

console.log(`[1/4] ${name} · ${plan.scenario} · 시드 ${plan.seed} · 후보 ${per}판`);
const pick = await findMiracle(plan.scenario, plan.seed, per, { log: (s) => console.log(`  ${s}`) }); const st = stage(plan.scenario, pick); const { sc, course, p, tl, cam, facts, caption } = st;
console.log(`  RUN #${pick.run + 1} · miracleScore ${pick.score} · ${JSON.stringify(facts)} · 영상 ${tl.duration.toFixed(1)}초`);
if (a['dry-run']) { buildTracks(sc, course, p, tl); console.log('  모든 프레임 좌표 정상'); process.exit(0); }

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'));
try {
  const bin = buildRenderer(ROOT); fs.mkdirSync(out, { recursive: true }); const base = { root: ROOT, sc, course, p, tl, cam, facts }; const last = cam.length - 1; const frame = (t) => Math.max(0, Math.min(last, Math.round(t * FPS))); const file = writeScene({ ...base, dir: work });
  if (a.still) for (const k of a.still.split(',')) { const t = k === 'peak' ? tl.peak : k === 'win' ? tl.win + 1.5 : Number(k); if (!(t >= 0)) throw new Error('--still 은 초 단위 숫자 또는 peak, win'); const png = path.join(out, `still-${k}.png`); renderStill(bin, file, frame(t), png, { scale: a.lite ? 0.5 : 1 }); console.log(`  ${path.relative(process.cwd(), png)}`); }
  else {
    const t0 = Date.now(); const [raw, wav, mp4] = ['raw.wav', 'mix.wav', 'reel.mp4'].map((f) => path.join(work, f)); const s = synthesize(st); writeWav(raw, s.pcm); master(raw, wav); console.log(`[2/4] 소리: 충돌 ${s.count}번 합성`);
    console.log(`[3/4] 렌더링 ${last + 1}프레임 1080x1920`); await renderVideo(bin, file, tl.duration, wav, mp4);
    const cdir = path.join(work, 'cover'); fs.mkdirSync(cdir); renderStill(bin, writeScene({ ...base, dir: cdir, cover: true }), frame(tl.peak - 0.1), path.join(out, 'cover.jpg'), { spp: 24 });
    fs.copyFileSync(mp4, path.join(out, 'reel.mp4')); fs.writeFileSync(path.join(out, 'caption.txt'), caption); const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
    fs.writeFileSync(path.join(out, 'meta.json'), `${JSON.stringify({ episode: plan.episode, scenario: sc.id, candidates: pick.candidates, qualified: pick.qualified, seed: plan.seed, course_seed: pick.courseSeed, batch: per, run: pick.run + 1, miracle_score: pick.score, lead_changes: p.m.leads.length, finish_margin_s: r3(p.m.margin), winner: p.m.winner + 1, duration: tl.duration, climax_at: r3(tl.peak), finish_at: r3(tl.win), facts, finished_at: new Date().toISOString() }, null, 2)}\n`);
    console.log(`[4/4] 완료 ${path.relative(process.cwd(), out)} (${((Date.now() - t0) / 1000).toFixed(0)}초, ${(fs.statSync(mp4).size / 1e6).toFixed(1)}MB)`);
  }
} finally { fs.rmSync(work, { recursive: true, force: true }); }
