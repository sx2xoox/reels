#!/usr/bin/env node
// 완성본 검수. 하나라도 실패하면 exit 1 -> 업로드와 기록이 막힌다.
//   node scripts/verify.js --episode 1   또는   --dir out/preview-edge-hang-drama-42
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loudness } from '../src/audio/synth.js';
import { stage } from '../src/episode.js';
import { buildTracks } from '../src/render/scene.js';
import { findMiracle } from '../src/search.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: a } = parseArgs({ options: { episode: { type: 'string' }, dir: { type: 'string' } } });
if (!a.dir && !a.episode) throw new Error('--episode N 또는 --dir 경로가 필요해요');
const dir = a.dir ?? path.join(ROOT, 'out', `ep${a.episode.padStart(3, '0')}`); const file = path.join(dir, 'reel.mp4');
let failed = 0; const check = (ok, msg) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${msg}`); if (!ok) failed++; };
const finish = () => { if (failed) { console.error(`검수 실패 ${failed}건`); process.exit(1); } console.log('검수 통과'); };

// 1. 파일
let whole = true;
for (const f of ['reel.mp4', 'cover.jpg', 'caption.txt', 'meta.json']) { const p = path.join(dir, f); const ok = fs.existsSync(p) && fs.statSync(p).size > 0; whole &&= ok; check(ok, `파일 ${f}`); }
if (!whole) finish();
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
if (a.episode) check(meta.episode === Number(a.episode), `화 번호 ${meta.episode}`);

// 2~3. 영상·음성 규격
const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file])); const v = p.streams.find((s) => s.codec_type === 'video'); const s = p.streams.find((q) => q.codec_type === 'audio'); const dur = Number(p.format.duration);
check(v?.codec_name === 'h264' && v.profile === 'High' && v.width === 1080 && v.height === 1920 && v.r_frame_rate === '30/1' && v.pix_fmt === 'yuv420p', `영상 ${v?.codec_name} ${v?.profile} ${v?.width}x${v?.height} ${v?.r_frame_rate} ${v?.pix_fmt}`);
check([v?.color_space, v?.color_primaries, v?.color_transfer].every((c) => c === 'bt709'), `색공간 ${v?.color_space}`);
check(dur >= 28 && dur <= 48, `길이 ${dur.toFixed(2)}초`); check(Math.abs(dur - meta.duration) < 0.1, '메타와 영상 길이 일치');
check(s?.codec_name === 'aac' && s.sample_rate === '48000' && s.channels === 2, `음성 트랙 ${s?.codec_name} ${s?.sample_rate}Hz`);
const vd = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const vol = (k) => Number(vd.match(new RegExp(`${k}_volume: (-?[\\d.]+|-inf)`))?.[1].replace('-inf', '-999')); const ld = loudness(file);
check(vol('mean') > -35, `평균 음량 ${vol('mean')}dB`); check(vol('max') < 0 && ld.peak <= -1, `클리핑 없음 (트루 피크 ${ld.peak}dBTP)`); check(Math.abs(ld.lufs + 14) <= 1.5, `음량 ${ld.lufs} LUFS`);

// 4. 물리: 같은 시드로 후보를 모두 다시 돌려, 보여준 판이 정말 1위인지 확인한다
const pick = await findMiracle(meta.scenario, meta.seed, meta.batch); check(pick.run + 1 === meta.run && pick.courseSeed === meta.course_seed && pick.candidates === meta.candidates && pick.score === meta.miracle_score, `${meta.candidates}판 중 1위는 RUN #${pick.run + 1} (miracleScore ${pick.score})`);
const st = stage(meta.scenario, pick); const { m } = st.p;
check(m.winner + 1 === meta.winner, `우승 #${m.winner + 1}`); check(m.margin == null ? meta.finish_margin_s === null : Math.abs(m.margin - meta.finish_margin_s) < 0.001, `결승 시간차 ${meta.finish_margin_s ?? '없음 (혼자 완주)'}`); check(m.leads.length === meta.lead_changes, `선두 교체 ${m.leads.length}번`);
try { buildTracks(st.sc, st.course, st.p, st.tl); check(true, '모든 프레임 좌표에 NaN·무한대 없음'); } catch (e) { check(false, e.message); }
check(Math.abs(st.tl.duration - meta.duration) < 1e-9, '같은 시드로 재현됨'); check(st.caption === fs.readFileSync(path.join(dir, 'caption.txt'), 'utf8'), '캡션의 숫자가 실제 기록과 같음');

// 5. 화면: 멈추거나 검은 영상이 아닌지. 초당 6장을 135x240 으로 줄여 픽셀마다 밝기 변화 폭을 잰다
const W = 135; const H = 240; const px = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=6,scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 }); const N = Math.floor(px.length / (W * H));
let moved = 0; let sum = 0;
for (let i = 0; i < W * H; i++) { let lo = 255; let hi = 0; for (let f = 0; f < N; f++) { const q = px[f * W * H + i]; lo = Math.min(lo, q); hi = Math.max(hi, q); } if (hi - lo > 6) moved++; sum += hi; }
let hold = 0; let longest = 0; for (let f = 1; f < N; f++) { let c = 0; for (let i = 0; i < W * H; i++) if (Math.abs(px[f * W * H + i] - px[(f - 1) * W * H + i]) > 6) c++; hold = c < 4 ? hold + 1 : 0; longest = Math.max(longest, hold); }
check(moved / (W * H) >= 0.1, `화면 변화 ${((moved / (W * H)) * 100).toFixed(0)}%`); check(sum / (W * H) > 40, '검은 화면 아님'); check(longest / 6 < 4, `가장 긴 정지 ${(longest / 6).toFixed(1)}초`);
finish();
