#!/usr/bin/env node
// 디자인 확인용 스틸: node scripts/stills.js --episode 1 --seed S --at 0,5.2,final --out dir [--spp 16]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadPool, prepareSong, songFor } from '../src/song.js';
import { buildCourse, FPS, measure } from '../src/course.js';
import { writeScene } from '../src/scene.js';
import { loadSeason, recordResult, standings, TEAMS } from '../src/season.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: a } = parseArgs({ options: { episode: { type: 'string', default: '1' }, seed: { type: 'string' }, at: { type: 'string', default: '0,6,final,end' }, out: { type: 'string', default: '.cache/stills' }, spp: { type: 'string', default: '10' } } });
const ep = Number(a.episode);
const pool = loadPool(ROOT);
const meta = songFor(pool, ep);
const seed = Number(a.seed);
const song = prepareSong(meta, ROOT, !!(seed & 1));
const course = buildCourse(song, seed);
if (!course) throw new Error('이 시드로는 코스를 만들 수 없어요');
const dir = path.resolve(a.out);
const season = loadSeason(ROOT);
const team = TEAMS[course.winner];
writeScene({ dir, root: ROOT, song, course, info: { episode: ep, team, before: standings(season, ep), after: standings(recordResult(season, { episode: ep, song: meta.id, winner: team }), ep + 1), changes: measure(course).changes, shortTitle: meta.short ?? meta.title, next: songFor(pool, ep + 1).title } });
for (const s of a.at.split(',')) {
  const t = s === 'final' ? course.T + 0.06 : s === 'cover' ? course.T - 0.05 : s === 'end' ? course.duration - 0.5 : Number(s);
  const f = Math.floor(t * FPS);
  const raw = path.join(dir, 'f.rgb');
  fs.writeFileSync(raw, execFileSync(path.join(ROOT, '.cache', 'render'), [path.join(dir, s === 'cover' ? 'cover.txt' : 'scene.txt'), '--from', String(f), '--to', String(f + 1), '--spp', a.spp], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1080x1920', '-i', raw, path.join(dir, `s_${s}.png`)]);
}
