// 코스와 기록을 렌더러 입력으로 바꾼다. 충돌 엔진이 쓰는 모양 위에 관·받침·나사 같은 겉모습만 입힌다
import fs from 'node:fs';
import path from 'node:path';
import { moverAngle, stateAt } from '../physics/world.js';
import { PLANE, SIDE, SPREAD, TUBE } from '../physics/course.js';
import { FPS, PRE, standings } from '../director.js';
import { FONT, IVORY, raster, text } from './type.js';

const SUB = 4; const BRASS = 1; const STEEL = 2; const n = (v) => Number(v.toFixed(5));
export const HEX = ['#c8102e', '#10a052', '#efe3c8', '#2458e0', '#f59a1d', '#2b2a2d', '#16aab4', '#c9622f', '#9b4fc0', '#7fa08a', '#d7dde2', '#d9a531'];
export const colorOf = (i) => i; // 렌더러의 구슬 재질 번호 (24종)

export function buildTracks(sc, course, p, tl) {
  const N = Math.round(tl.duration * FPS); const nb = sc.count; const rods = []; const discs = []; // 움직이는 장치의 부품
  for (const m of course.movers) if (m.type === 'rotor') for (let q = 0; q < m.arms; q++) rods.push({ r: m.r, m: BRASS, at: (s) => { const a = moverAngle(m, s) + (q * 2 * Math.PI) / m.arms; return [m.x, m.y, PLANE, m.x + Math.cos(a) * m.length, m.y + Math.sin(a) * m.length, PLANE]; } });
    else { const c = (s) => { const a = moverAngle(m, s); return [m.x + Math.sin(a) * m.length, m.y - Math.cos(a) * m.length]; }; rods.push({ r: 0.032, m: BRASS, at: (s) => { const [x, y] = c(s); return [m.x, m.y, 0.1, x, y, 0.1]; } }); discs.push({ r: m.r, z0: 0.06, z1: 0.72, m: BRASS, at: c }, { r: 0.075, z0: 0.7, z1: 0.76, m: STEEL, at: c }); }
  const gateY = 0.9 - TUBE; rods.push({ r: TUBE, m: BRASS, at: (s, t) => { const u = Math.min(1, Math.max(0, (t - PRE + 0.03) / 0.1)); const z = PLANE - u * 0.7; return [-SIDE, gateY, z, SIDE, gateY, z]; } }); // 출발 문은 벽 속으로 빠진다
  const size = (SUB + 1) * (nb * 3 + rods.length * 6 + discs.length * 2); const data = new Float32Array(N * size); let o = 0;
  for (let f = 0; f < N; f++) for (let q = 0; q <= SUB; q++) { const t = (f + (q / SUB) * 0.5) / FPS; const s = tl.sim(t); for (let i = 0; i < nb; i++) { data.set(stateAt(p.run, i, s), o); o += 3; } for (const r of rods) { data.set(r.at(Math.max(0, t < PRE ? t - PRE : s), t), o); o += 6; } for (const d of discs) { data.set(d.at(t < PRE ? t - PRE : s), o); o += 2; } }
  for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) throw new Error('장면 좌표에 NaN·무한대');
  return { data, rods, discs, N };
}
function statics(course, L) {
  const post = (x, y) => L.push(`cyl ${n(x)} ${n(y - 0.14)} 0.15 0 0.035 ${BRASS}`, `cyl ${n(x)} ${n(y - 0.14)} 0.082 0 ${n(PLANE + SPREAD + 0.03)} ${STEEL}`);
  for (const { pts, posts } of course.paths) {
    for (const z of [PLANE - SPREAD, PLANE + SPREAD]) L.push(`tube ${pts.length} ${TUBE} ${BRASS} ${pts.map(([x, y]) => `${n(x)} ${n(y)} ${n(z)}`).join(' ')}`);
    if (posts) continue; let len = 0; const s = [0]; for (let i = 1; i < pts.length; i++) s.push((len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])));
    const k = Math.max(2, Math.round(len / 3.2) + 1); for (let q = 0; q < k; q++) { const d = 0.28 + ((len - 0.56) * q) / (k - 1); let i = 1; while (i < pts.length - 1 && s[i] < d) i++; const u = (d - s[i - 1]) / (s[i] - s[i - 1]); post(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u); }
  }
  for (const s of [-1, 1]) { const x = s * (SIDE + 0.055); L.push(`tube 2 0.055 ${BRASS} ${n(x)} 7 ${PLANE} ${n(x)} ${n(course.bottom - 6)} ${PLANE}`); for (let y = 4; y > course.bottom - 5; y -= 4.2) L.push(`cyl ${n(x)} ${n(y)} 0.13 0 0.035 ${BRASS}`, `cyl ${n(x)} ${n(y)} 0.05 0 ${PLANE} ${STEEL}`); }
  for (const q of course.pins) L.push(`cyl ${n(q.x)} ${n(q.y)} ${n(q.r + 0.055)} 0 0.03 ${BRASS}`, `cyl ${n(q.x)} ${n(q.y)} ${n(q.r)} 0 ${n(PLANE + 0.24)} ${STEEL}`);
  for (const m of course.movers) { if (m.type === 'rotor') L.push(`cyl ${n(m.x)} ${n(m.y)} 0.3 0 0.05 ${BRASS}`, `cyl ${n(m.x)} ${n(m.y)} 0.17 0 0.66 ${BRASS}`, `cyl ${n(m.x)} ${n(m.y)} 0.075 0.6 0.71 ${STEEL}`); else L.push(`cyl ${n(m.x)} ${n(m.y)} 0.22 0 0.06 ${BRASS}`, `cyl ${n(m.x)} ${n(m.y)} 0.1 0 0.16 ${STEEL}`); }
}
const SHADOW = '<defs><filter id="s" x="-20%" y="-40%" width="140%" height="180%"><feDropShadow dx="0" dy="3" stdDeviation="9" flood-color="#0c0503" flood-opacity="0.75"/></filter></defs>';
const chip = (x, y, r, i) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${HEX[i % 12]}"/><circle cx="${x}" cy="${y}" r="${r * 0.66}" fill="#efe6d2"/>${text(x, y + r * 0.31, r * 0.86, i + 1, { fill: '#17110d', font: FONT.B, anchor: 'middle' })}`;

export function writeScene({ root, dir, sc, course, p, tl, cam, facts, cover = null }) {
  const T = buildTracks(sc, course, p, tl); const L = [`video 1080 1920 ${FPS} ${T.N} ${SUB}`, `bounds 8 ${n(course.bottom - 6)}`]; statics(course, L);
  for (let i = 0; i < sc.count; i++) L.push(`ball ${sc.radius} ${colorOf(i)} ${i}`); for (const r of T.rods) L.push(`rod ${r.r} ${r.m}`); for (const d of T.discs) L.push(`disc ${d.r} ${d.z0} ${d.z1} ${d.m}`);
  // 구슬 앞면 번호 메달
  const A = 128; const px = raster(root, A * sc.count, A, Array.from({ length: sc.count }, (_, i) => text(A * i + A / 2, A / 2 + (i > 8 ? 26 : 34), i > 8 ? 74 : 96, i + 1, { fill: '#000', font: FONT.B, anchor: 'middle', track: i > 8 ? -0.05 : 0 }) + (i === 5 || i === 8 ? `<rect x="${A * i + 44}" y="104" width="40" height="8"/>` : '')).join('')); const a8 = Buffer.alloc(px.length / 4); for (let i = 0; i < a8.length; i++) a8[i] = px[i * 4 + 3]; fs.writeFileSync(path.join(dir, 'num.a8'), a8); L.push(`atlas num.a8 ${sc.count}`);
  let k = 0; const put = (w, h, body) => { const f = `i${k++}.rgba`; fs.writeFileSync(path.join(dir, f), raster(root, w, h, body)); return f; };
  L.push(`print ${put(900, 150, text(450, 112, 118, 'FINISH', { fill: '#000', font: FONT.B, anchor: 'middle', track: 0.16 }))} 900 150 ${n(Math.max(-4, Math.min(1.8, course.goal.x - 1.1)))} ${n(course.finishY - 0.62)} 2.2`);
  const hud = (w, h, x, y, t0, t1, fade, body) => L.push(`hud ${put(w, h, `${SHADOW}<g filter="url(#s)">${body}</g>`)} ${w} ${h} ${x} ${y} ${n(t0)} ${n(t1)} ${fade}`);
  // 글자가 배경의 구슬·레일과 섞이지 않게 위쪽을 어둡게 눌러 준다
  L.push(`hud ${put(1080, 560, '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0402" stop-opacity="0.78"/><stop offset="0.6" stop-color="#0b0402" stop-opacity="0.52"/><stop offset="1" stop-color="#0b0402" stop-opacity="0"/></linearGradient></defs><rect width="1080" height="560" fill="url(#g)"/>')} 1080 560 0 0 -9 999 0`);
  const title = (lines, t0, t1, fade) => { const size = Math.min(118, 940 / (0.565 * Math.max(...lines.map((s) => s.length)))); hud(1080, 330, 0, 190, t0, t1, fade, lines.map((s, i) => text(540, 120 + i * size * 1.1, size, s, { fill: IVORY, font: FONT.B, anchor: 'middle', track: -0.012 })).join('')); };
  const hook = sc.hook(facts); const end = tl.duration + 1;
  if (cover) title(hook, -1, end, 0);
  else {
    title(hook, -1, 3.5, 0.3); hud(420, 70, 610, 205, 3.6, tl.win + 0.1, 0.25, text(400, 48, 38, `RUN #${p.runNo + 1}`, { fill: IVORY, font: FONT.M, anchor: 'end', track: 0.03 }));
    if (course.traps) { const outs = p.outAt.filter(Number.isFinite).map((s) => tl.out(s)).sort((x, y) => x - y); const left = (t) => sc.count - outs.filter((q) => q <= t).length; const ts = [3.6, ...outs.filter((q) => q > 3.6 && q < tl.win), tl.win + 0.1]; for (let i = 0; i + 1 < ts.length; i++) if (ts[i + 1] - ts[i] > 0.02) hud(430, 130, 50, 190, ts[i] - 0.0001, ts[i + 1] - 0.0002, 0, text(20, 66, 64, `${left(ts[i])} left`, { fill: IVORY, font: FONT.B })); }
    else { const st = standings(course, p, tl).filter((s) => s.t < tl.win); st.forEach((s, i) => { const t0 = Math.max(3.6, s.t); const t1 = Math.min(tl.win + 0.1, st[i + 1]?.t ?? 1e9); if (t1 > t0) hud(200, 300, 50, 190, t0 - 0.0001, t1 - 0.0002, 0, s.top.map((b, r) => text(22, 62 + r * 82, 40, r + 1, { fill: IVORY, font: FONT.M }) + chip(96, 48 + r * 82, 33, b)).join('')); }); }
    const last = sc.verdict?.(facts) ?? (facts.margin ? `MARGIN: ${facts.margin}s` : 'ONLY ONE HOME'); hud(1080, 330, 0, 190, tl.win + 0.25, end, 0.25, text(540, 120, 118, `WINNER: #${facts.winner}`, { fill: IVORY, font: FONT.B, anchor: 'middle', track: -0.012 }) + text(540, 212, 62, last, { fill: IVORY, font: FONT.M, anchor: 'middle', track: 0.01 }));
  }
  fs.writeFileSync(path.join(dir, 'cam.bin'), Buffer.from(Float32Array.from(cam.flat()).buffer)); L.push('camera cam.bin'); fs.writeFileSync(path.join(dir, 'tracks.bin'), Buffer.from(T.data.buffer)); L.push('tracks tracks.bin');
  const file = path.join(dir, 'scene.txt'); fs.writeFileSync(file, `${L.join('\n')}\n`); return file;
}
