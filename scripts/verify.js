#!/usr/bin/env node
// 완성본 검수. 하나라도 실패하면 exit 1 -> 업로드와 기록이 막힌다.   node scripts/verify.js --episode 1 | --dir 폴더
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { loudness } from '../src/audio/synth.js';
import { stage } from '../src/episode.js';
import { nameProblem } from '../src/names.js';
import { ROOT } from '../src/render.js';

const { values: a } = parseArgs({ options: { episode: { type: 'string' }, dir: { type: 'string' } } }); if (!a.dir && !a.episode) throw new Error('--episode N 또는 --dir 경로가 필요해요'); const dir = a.dir ?? path.join(ROOT, 'out', `ep${a.episode.padStart(3, '0')}`); const file = path.join(dir, 'reel.mp4');
let failed = 0; const check = (ok, msg) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${msg}`); if (!ok) failed++; }; const finish = () => { if (failed) { console.error(`검수 실패 ${failed}건`); process.exit(1); } console.log('검수 통과'); };
let whole = true; for (const f of ['reel.mp4', 'cover.jpg', 'caption.txt', 'meta.json']) { const p = path.join(dir, f); const ok = fs.existsSync(p) && fs.statSync(p).size > 0; whole &&= ok; check(ok, `파일 ${f}`); } if (!whole) finish();
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); if (a.episode) check(meta.episode === Number(a.episode), `화 번호 ${meta.episode}`); check(!meta.lite, '전체 해상도로 렌더링함');
// 규격
const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file])); const v = p.streams.find((s) => s.codec_type === 'video'); const s = p.streams.find((q) => q.codec_type === 'audio'); const dur = Number(p.format.duration);
check(v?.codec_name === 'h264' && v.width === 1080 && v.height === 1920 && v.r_frame_rate === '30/1' && v.pix_fmt === 'yuv420p' && Number(v.nb_frames) === Math.round(meta.duration * 30), `영상 ${v?.codec_name} ${v?.width}x${v?.height} ${v?.r_frame_rate} ${v?.pix_fmt} ${v?.nb_frames}프레임`); check([v?.color_space, v?.color_primaries, v?.color_transfer].every((c) => c === 'bt709'), `색공간 ${v?.color_space}`); check(dur >= 28 && dur <= 45, `길이 ${dur.toFixed(2)}초`);
check(s?.codec_name === 'aac' && s.sample_rate === '48000' && s.channels === 2, `음성 ${s?.codec_name} ${s?.sample_rate}Hz ${s?.channels}ch`); const vd = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const vol = (k) => Number(vd.match(new RegExp(`${k}_volume: (-?[\\d.]+)`))?.[1] ?? -999); const ld = loudness(file);
check(vol('mean') > -35, `평균 음량 ${vol('mean')}dB`); check(vol('max') < 0 && ld.peak <= -1, `클리핑 0 (트루 피크 ${ld.peak}dBTP)`); check(Math.abs(ld.lufs + 14) <= 1.5, `음량 ${ld.lufs} LUFS`); const quiet = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'silencedetect=n=-60dB:d=0.5', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; check(!/silence_start/.test(quiet), '무음 구간 없음');
// 물리: 같은 시드로 다시 돌려 결과·점수·캡션이 그대로인지
const st = stage({ seed: meta.seed, k: meta.run, entries: meta.entries, champion: meta.champion_before }); const { run, m, cast, plan, tl } = st; let bad = 0; for (const q of run.rec) if (!Number.isFinite(q)) bad++; for (const c of plan.cam) for (const q of c) if (!Number.isFinite(q)) bad++; check(bad === 0 && !run.bad, `NaN·무한대 ${bad}개`);
check(m.valid && st.score === meta.drama_score && JSON.stringify(st.result) === JSON.stringify(meta.result) && cast[m.winner].name === meta.winner.name, `같은 결과로 재현됨: 우승 ${meta.winner.name}, 점수 ${st.score}`); check(st.caption === fs.readFileSync(path.join(dir, 'caption.txt'), 'utf8') && JSON.stringify(st.hook) === JSON.stringify(meta.hook), '훅과 캡션이 실제 기록과 같음');
const slow = tl.slowTo - tl.slowFrom; check(slow >= 1.5 && slow <= 2 && Math.abs(tl.speed((tl.slowFrom + tl.slowTo) / 2) - 0.4) < 1e-6 && tl.slowFrom < tl.win, `결승 직전 슬로모션 ${slow.toFixed(2)}초`); check(tl.duration - tl.podium >= 2, `시상대 ${(tl.duration - tl.podium).toFixed(1)}초`); check(cast.every((c) => !nameProblem(c.name) || c.name.startsWith('#')), '닉네임 금칙어 없음');
// 화면: WINNER 글자의 명암비(WCAG 큰 글자 기준 3 이상, 여기서는 4.5)와 획의 양, 멈춤·검은 화면
const grab = (t, vf, n) => execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', String(n), '-vf', vf, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 }); const lum = (r, g, b) => { const f = (c) => { const q = c / 255; return q <= 0.04045 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
for (const t of [tl.podium + 1.2, tl.duration - 0.3]) { const px = grab(t, 'crop=560:100:260:274,format=rgb24', 1); const L = []; for (let i = 0; i < px.length; i += 3) L.push(lum(px[i], px[i + 1], px[i + 2])); L.sort((x, y) => x - y); const lo = L[Math.floor(L.length * 0.08)]; const hi = L[Math.floor(L.length * 0.9)]; const cr = (hi + 0.05) / (lo + 0.05); const ink = L.filter((q) => q < (lo + hi) / 2).length / L.length; check(cr >= 4.5 && ink > 0.12 && ink < 0.6, `WINNER 글자 ${t.toFixed(1)}초: 명암비 ${cr.toFixed(1)}, 획 ${(ink * 100).toFixed(0)}%`); }
const W = 135; const H = 240; const px = grab(0, `fps=6,scale=${W}:${H}:flags=area,format=gray`, 9999); const N = Math.floor(px.length / (W * H)); let sum = 0; let hold = 0; let longest = 0; for (const q of px) sum += q; for (let f = 1; f < N; f++) { let c = 0; for (let i = 0; i < W * H; i++) if (Math.abs(px[f * W * H + i] - px[(f - 1) * W * H + i]) > 6) c++; hold = c < 4 ? hold + 1 : 0; longest = Math.max(longest, hold); }
check(sum / px.length > 110, `밝은 화면 (평균 밝기 ${(sum / px.length).toFixed(0)}/255)`); check(longest / 6 < 1.5, `가장 긴 정지 ${(longest / 6).toFixed(1)}초`); finish();
