#!/usr/bin/env node
// 한 편 자동 제작: 곡 선택 -> 후보 시드 시뮬레이션 -> 드라마 점수 1위 -> 음향 합성 -> 렌더 -> mp4/커버/캡션/메타 -> 시즌 기록
//   node scripts/make-episode.js --episode 1 [--candidates 240] [--lite] [--dry-run] [--no-record]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadPool, prepareSong, songFor } from '../src/song.js';
import { buildCourse, FPS, measure } from '../src/course.js';
import { scoreMatch } from '../src/drama.js';
import { hashSeed } from '../src/rng.js';
import { renderAudio, soundEvents } from '../src/audio.js';
import { writeScene } from '../src/scene.js';
import { loadSeason, nextEpisode, recordResult, saveSeason, standings, TEAMS } from '../src/season.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evaluate = (songs, seed) => {
  const course = buildCourse(songs[seed & 1], seed);
  if (!course) return null;
  const m = measure(course);
  return { seed, ...scoreMatch(m), winner: course.winner, leadChanges: m.leadChanges, margin: m.margin };
};

if (!isMainThread) {
  const songs = [prepareSong(workerData.song, ROOT), prepareSong(workerData.song, ROOT, true)];
  for (const seed of workerData.seeds) parentPort.postMessage(evaluate(songs, seed));
} else await main();

async function pick(song, episode, count) {
  const nt = Math.max(1, Math.min(os.cpus().length, 8));
  let found = [];
  let tried = 0;
  for (let round = 0; round < 6 && (round === 0 || found.length < 3); round++) {
    const seeds = Array.from({ length: count }, (_, k) => hashSeed('ep', episode, song.id, round * count + k));
    tried += count;
    const parts = await Promise.all(Array.from({ length: nt }, (_, w) => new Promise((res, rej) => {
      const out = [];
      new Worker(fileURLToPath(import.meta.url), { workerData: { song, seeds: seeds.filter((_, i) => i % nt === w) } })
        .on('message', (r) => r && out.push(r)).on('error', rej).on('exit', (c) => (c ? rej(new Error(`후보 계산 실패 (${c})`)) : res(out)));
    })));
    found = found.concat(...parts);
  }
  if (!found.length) throw new Error(`${song.id}: 쓸 수 있는 코스를 찾지 못했어요. --candidates 를 늘려 보세요`);
  return { tried, ranked: found.sort((a, b) => b.total - a.total || a.seed - b.seed) };
}

function buildRenderer() {
  const src = path.join(ROOT, 'render', 'render.cpp');
  const bin = path.join(ROOT, '.cache', 'render');
  if (!fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(src).mtimeMs) {
    fs.mkdirSync(path.dirname(bin), { recursive: true });
    execFileSync(process.env.CXX ?? 'g++', ['-O3', '-march=native', '-ffast-math', '-std=c++17', '-pthread', src, '-o', bin], { stdio: 'inherit' });
  }
  return bin;
}
function ff(args) { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: ['ignore', 'pipe', 'inherit'] }); }

async function main() {
  const { values: a } = parseArgs({ options: {
    episode: { type: 'string', default: 'next' }, candidates: { type: 'string', default: '240' }, seed: { type: 'string' },
    lite: { type: 'boolean', default: process.env.RENDER_LITE === '1' }, spp: { type: 'string' },
    'dry-run': { type: 'boolean', default: false }, 'no-record': { type: 'boolean', default: false }, out: { type: 'string' },
  } });
  const season = loadSeason(ROOT);
  const episode = a.episode === 'next' ? nextEpisode(season) : Number(a.episode);
  if (!Number.isInteger(episode) || episode < 1) throw new Error('--episode 는 1 이상의 정수');
  const pool = loadPool(ROOT);
  const meta = songFor(pool, episode);
  const nextSong = songFor(pool, episode + 1);
  const outDir = path.resolve(a.out ?? path.join(ROOT, 'out', `ep${String(episode).padStart(3, '0')}`));
  console.log(`[1/4] #${episode} · ${meta.title}`);

  let choice;
  let tried = 1;
  if (a.seed) choice = evaluate([prepareSong(meta, ROOT), prepareSong(meta, ROOT, true)], Number(a.seed));
  else {
    const p = await pick(meta, episode, Number(a.candidates));
    tried = p.tried;
    choice = p.ranked[0];
    console.log(`  후보 ${p.tried}판 중 유효 ${p.ranked.length}판 (RED ${p.ranked.filter((r) => !r.winner).length} : BLUE ${p.ranked.filter((r) => r.winner).length})`);
  }
  if (!choice) throw new Error('이 시드로는 코스를 만들 수 없어요');
  const song = prepareSong(meta, ROOT, !!(choice.seed & 1));
  const course = buildCourse(song, choice.seed);
  const m = measure(course);
  const team = TEAMS[course.winner];
  const before = standings(season, episode);
  const recorded = recordResult(season, { episode, song: meta.id, winner: team, seed: choice.seed, margin: Number(course.margin.toFixed(3)) });
  const after = standings(recorded, episode + 1);
  console.log(`[2/4] 시드 ${choice.seed} · 드라마 ${choice.total} · 선두교체 ${m.leadChanges}회 · ${team} 승 (${(course.margin * 1000).toFixed(0)}ms 차)`);
  if (a['dry-run']) return;

  fs.mkdirSync(outDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `notefall-${episode}-`));
  try {
    const wav = path.join(work, 'audio.wav');
    fs.writeFileSync(wav, renderAudio(song, course));
    const { frames } = writeScene({ dir: work, root: ROOT, song, course, info: {
      episode, team, before, after, changes: m.changes, shortTitle: meta.short ?? meta.title, next: nextSong.title,
    } });
    const bin = buildRenderer();
    const scene = path.join(work, 'scene.txt');
    const scale = a.lite ? 0.5 : 1;
    const spp = a.spp ?? (a.lite ? '8' : '10');
    console.log(`[3/4] 렌더링 ${frames}프레임${a.lite ? ' (경량: 540p 렌더 후 확대)' : ''}`);
    const t0 = Date.now();
    const mp4 = path.join(outDir, 'reel.mp4');
    const tmp = path.join(work, 'reel.mp4');
    const r = spawn(bin, [scene, '--scale', String(scale), '--spp', spp], { stdio: ['ignore', 'pipe', 'inherit'] });
    const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${1080 * scale}x${1920 * scale}`, '-framerate', String(FPS), '-i', '-', '-i', wav,
      '-vf', `${a.lite ? 'scale=1080:1920:flags=lanczos,' : ''}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-profile:v', 'high', '-g', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-af', 'loudnorm=I=-14:TP=-1.2:LRA=11', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', String(course.duration), '-movflags', '+faststart', tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
    r.stdout.pipe(f.stdin);
    const done = (p, name) => new Promise((ok, no) => { p.on('error', no); p.on('close', (c) => (c === 0 ? ok() : no(new Error(`${name} 종료 코드 ${c}`)))); });
    await Promise.all([done(r, '렌더러'), done(f, 'ffmpeg')]);
    fs.copyFileSync(tmp, mp4);
    // 커버: 두 공이 결승판에 닿기 직전 (결과는 스포하지 않는다)
    const cf = Math.floor((course.T - 0.05) * FPS);
    const raw = execFileSync(bin, [path.join(work, 'cover.txt'), '--spp', '24', '--from', String(cf), '--to', String(cf + 1)], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
    const rawFile = path.join(work, 'cover.rgb');
    fs.writeFileSync(rawFile, raw);
    ff(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1080x1920', '-i', rawFile, '-q:v', '2', path.join(outDir, 'cover.jpg')]);

    fs.writeFileSync(path.join(outDir, 'caption.txt'), caption({ episode, meta, before, after }));
    fs.writeFileSync(path.join(outDir, 'meta.json'), `${JSON.stringify({
      episode, winner: team, song: { id: meta.id, title: meta.title, composer: meta.composer }, streak: after.streak.count,
      score: after.score, dramaScore: choice.total, dramaParts: choice.parts, seed: choice.seed, marginMs: Math.round(course.margin * 1000),
      leadChanges: m.leadChanges, duration: course.duration, notes: song.stats.notes, hits: song.stats.hits, candidatesTried: tried,
      nextSong: nextSong.title, render: a.lite ? 'lite' : 'full', soundEvents: soundEvents(song, course).length,
    }, null, 2)}\n`);
    if (!a['no-record']) saveSeason(ROOT, recorded);
    console.log(`[4/4] 완료 ${path.relative(process.cwd(), mp4)} (${((Date.now() - t0) / 1000).toFixed(0)}초, ${(fs.statSync(mp4).size / 1e6).toFixed(1)}MB)`);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

// 결과는 스포하지 않는다. 화마다 훅만 순환
function caption({ episode, meta, before, after }) {
  const hooks = [
    'Red or Blue? Call it before the last note.',
    'Every bounce is a note. Only one gets there first.',
    'Pick a side before the drop.',
    'Watch the last three seconds.',
    'Same song. Two routes. One winner.',
  ];
  const st = before.streak;
  const line = st.count > 1 ? `${st.team} is on a ${st.count}-win streak. Who stops it?` : hooks[(episode - 1) % hooks.length];
  const s = before.score;
  const tag = meta.composer && !/traditional/i.test(meta.composer) ? ` #${meta.composer.toLowerCase().replace(/[^a-z]/g, '')}` : '';
  return `${line}\n\n#${episode} ${meta.title}${meta.composer ? ` · ${meta.composer}` : ''}\nSeason: RED ${s.RED} – ${s.BLUE} BLUE\nComment your team + the next song.\n\n#marblerace #marimba #classicalmusic #satisfying #redvsblue${tag}\n`;
}
