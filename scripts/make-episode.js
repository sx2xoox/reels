#!/usr/bin/env node
// 한 편 제작: 법칙·시드 선택 -> 시뮬레이션 -> 물리 검증 -> 렌더 -> mp4/커버/캡션/메타
//   node scripts/make-episode.js [--episode N|next] [--law ID] [--seed S] [--lite] [--still 3.5,8] [--dry-run] [--out DIR]
// 대기열·이력 기록은 verify.js 를 통과한 뒤 scripts/queue.js add 가 한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { FPS } from '../src/laws/common.js';
import { getLaw } from '../src/laws/index.js';
import { nextEpisode, planEpisode } from '../src/plan.js';
import { buildRenderer, renderStill, renderVideo } from '../src/render/index.js';
import { buildTracks, frameCount, writeScene } from '../src/render/scene.js';
import { hashSeed } from '../src/rng.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const { values: a } = parseArgs({ options: { episode: { type: 'string' }, law: { type: 'string' }, seed: { type: 'string' }, still: { type: 'string' }, out: { type: 'string' }, lite: { type: 'boolean', default: process.env.RENDER_LITE === '1' }, 'dry-run': { type: 'boolean', default: false } } });

const seed = a.seed == null ? undefined : Number(a.seed);
if (seed !== undefined && !(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)) throw new Error('--seed 는 0~4294967295 의 정수');
const catalog = read('catalog.json'); const history = read('history.json');
// --law 만 주면 화 번호 없는 미리보기로 만든다
const preview = a.law && !a.episode;
const plan = preview
  ? { episode: null, law_id: a.law, seed: seed ?? hashSeed('preview', a.law), params: catalog.order.find((c) => c.law_id === a.law)?.params ?? {} }
  : planEpisode(catalog, history, !a.episode || a.episode === 'next' ? nextEpisode(history) : Number(a.episode), { law_id: a.law, seed });
const law = getLaw(plan.law_id);
const name = preview ? `preview-${plan.law_id}-${plan.seed}` : `ep${String(plan.episode).padStart(3, '0')}`;
const out = path.resolve(a.out ?? path.join(ROOT, 'out', name));

console.log(`[1/3] ${name} · ${law.title} · 시드 ${plan.seed}`);
const sim = law.simulate(plan.seed, plan.params); const scene = law.buildScene(sim); const checks = law.verify(sim);
for (const c of checks) console.log(`  ${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`);
if (!checks.every((c) => c.ok)) { console.error('물리 검증 실패'); process.exit(1); }
if (a['dry-run']) { buildTracks(sim, scene); console.log(`  ${sim.duration.toFixed(2)}초, 공 ${scene.balls.length}개, 모든 프레임 좌표 정상`); process.exit(0); }

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'));
try {
  const bin = buildRenderer(ROOT); fs.mkdirSync(out, { recursive: true }); const file = writeScene({ root: ROOT, dir: work, law, sim, scene }); const last = frameCount(sim) - 1;
  if (a.still) {
    for (const t of a.still.split(',')) { if (!(Number(t) >= 0)) throw new Error('--still 은 초 단위 숫자'); const png = path.join(out, `still-${t}.png`); renderStill(bin, file, Math.min(last, Math.round(Number(t) * FPS)), png, { scale: a.lite ? 0.5 : 1 }); console.log(`  ${path.relative(process.cwd(), png)}`); }
  } else {
    console.log(`[2/3] 렌더링 ${last + 1}프레임${a.lite ? ' (경량: 540x960 후 확대)' : ''}`); const t0 = Date.now(); const mp4 = path.join(work, 'reel.mp4');
    await renderVideo(bin, file, sim.duration, mp4, { lite: a.lite });
    const cdir = path.join(work, 'cover'); fs.mkdirSync(cdir);
    renderStill(bin, writeScene({ root: ROOT, dir: cdir, law, sim, scene, cover: true }), Math.max(0, Math.min(last, Math.round(sim.coverAt * FPS))), path.join(out, 'cover.jpg'), { spp: 24 });
    fs.copyFileSync(mp4, path.join(out, 'reel.mp4'));
    fs.writeFileSync(path.join(out, 'caption.txt'), `${law.captionTemplate}\n`);
    fs.writeFileSync(path.join(out, 'meta.json'), `${JSON.stringify({ episode: plan.episode, law_id: law.id, title: law.title, seed: plan.seed, params: plan.params, duration: sim.duration, cover_at: sim.coverAt, render: a.lite ? 'lite' : 'full', checks, finished_at: new Date().toISOString() }, null, 2)}\n`);
    console.log(`[3/3] 완료 ${path.relative(process.cwd(), out)} (${((Date.now() - t0) / 1000).toFixed(0)}초, ${(fs.statSync(mp4).size / 1e6).toFixed(1)}MB)`);
  }
} finally { fs.rmSync(work, { recursive: true, force: true }); }
