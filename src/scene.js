// 코스 -> 렌더러 입력(scene.txt + 카메라/공 궤적 + 조판 이미지)
import fs from 'node:fs';
import path from 'node:path';
import { ballAt, BAR_H, FPS, R, side } from './course.js';
import { FONT, hudCard, INK, PAPER, raster, TEAM_HEX, text } from './type.js';
import { hashSeed } from './rng.js';

const W = 1080;
const H = 1920;
const SUB = 4;
const SHUTTER = 0.5;
const ZP = 0.75; // 공이 움직이는 평면
const PPU = 128; // 벽 인쇄 해상도 (픽셀/유닛)
const ease = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// 긴 제목은 단어 단위로 줄을 나눈다
const wrap = (s, n) => s.split(' ').reduce((r, w) => { if (r.length && `${r.at(-1)} ${w}`.length <= n) r[r.length - 1] += ` ${w}`; else r.push(w); return r; }, []);

// 공이 바를 떠날 때의 가로 속도에 맞춰 구른다
function spin(course, team) {
  const l = course.lanes[team];
  let ang = team ? 0.6 : 2.4;
  const pts = [{ t: 0, a: ang, w: 0 }];
  for (const s of l.segs) {
    const w = (-side(team) * s.vx / R) * 0.55;
    pts.push({ t: s.t0, a: ang, w });
    ang += w * (s.t1 - s.t0);
  }
  pts.push({ t: l.segs.at(-1).t1, a: ang, w: 0, roll: (-side(team) * l.roll.vx) / R });
  let i = 0;
  return (t) => {
    while (i < pts.length - 1 && pts[i + 1].t <= t) i++;
    while (i > 0 && pts[i].t > t) i--;
    const p = pts[i];
    if (p.roll) { const q = Math.min(0.7, t - p.t); return p.a + p.roll * (q - (q * q) / 1.4); }
    return p.a + p.w * (t - p.t);
  };
}

export function cameraPath(course) {
  const frames = Math.round(course.duration * FPS);
  const pad = 60;
  const raw = [];
  for (let k = -pad; k < frames + pad; k++) {
    const t = Math.max(0, Math.min(course.duration, k / FPS));
    const a = ballAt(course, 0, t)[1];
    const b = ballAt(course, 1, t)[1];
    raw.push(Math.min(a, b) * 0.6 + Math.max(a, b) * 0.4);
  }
  // 통통 튀는 움직임은 지우고 하강만 남긴다
  const S = 0.62 * FPS;
  const ker = Array.from({ length: pad * 2 + 1 }, (_, i) => Math.exp(-((i - pad) ** 2) / (2 * S * S)));
  const sum = ker.reduce((x, y) => x + y, 0);
  const out = [];
  for (let f = 0; f < frames; f++) {
    const t = f / FPS;
    let y = 0;
    for (let i = 0; i <= pad * 2; i++) y += raw[Math.min(raw.length - 1, f + i)] * ker[i];
    y /= sum;
    const intro = 1 - ease((t - 0.5) / 2.2);
    const end = ease((t - (course.T - 0.9)) / 1.9);
    const cy = lerp(y - 1.5 + intro * 0.35, course.finishY - 0.45, end);
    const vw = lerp(lerp(8.6, 7.7, intro), 8.1, end);
    const sway = Math.sin(t * 0.32 + 0.6) * 1.5 * (1 - end * 0.7);
    out.push([0, cy, vw, sway]);
  }
  return out;
}

export function writeScene({ dir, root, song, course, info }) {
  fs.mkdirSync(dir, { recursive: true });
  const frames = Math.round(course.duration * FPS);
  const lines = [`video ${W} ${H} ${FPS} ${frames} ${SUB}`, `world 12 ${(course.finishY - 13).toFixed(3)} ${R} ${ZP}`];
  const f4 = (v) => Number(v).toFixed(4);
  const box = (cx, cy, tilt, hl, hh, zc, hd, kind, team = -1, hitT = 1e9, hitX = 0, amp = 0, seed = 0) => lines.push(['box', ...[cx, cy, tilt, hl, hh, zc, hd].map(f4), kind, team, f4(hitT), f4(hitX), f4(amp), seed].join(' '));
  const peg = (x, y) => lines.push(`peg ${f4(x)} ${f4(y)} 0.038 0.48`);

  course.lanes.forEach((l, tm) => {
    const s = side(tm);
    l.bars.forEach((b, i) => {
      const tilt = b.tilt * s;
      const h = l.hits[i];
      const cx = b.cx * s;
      box(cx, b.cy, tilt, b.len / 2, BAR_H / 2, ZP, 0.31, 0, h.shelf ? -1 : tm, h.t, b.off * s, h.echo ? 0.02 : 0.045, hashSeed('bar', course.seed, tm, i) % 100000);
      for (const e of [-1, 1]) peg(cx + Math.cos(tilt) * b.len * 0.31 * e, b.cy + Math.sin(tilt) * b.len * 0.31 * e);
    });
    // 결승판: 먼저 닿은 팀의 판만 색이 든다
    const won = tm === course.winner;
    box(2.2 * s, course.finishY - 0.13, 0, 1.75, 0.13, ZP, 0.38, 0, won ? tm : -1, won ? course.T : 1e9, l.segs.find((g) => Math.abs(g.t0 - (won ? course.T : course.T + course.margin)) < 1e-6)?.x0 * s - 2.2 * s || 0, 0.03, 777 + tm);
    for (const e of [-1.25, 0, 1.25]) peg(2.2 * s + e, course.finishY - 0.13);
  });
  // 가운데 황동 레일
  const railEnd = course.finishY - 0.26;
  for (let y = 12; y > railEnd; y -= 4.5) { const y1 = Math.max(railEnd, y - 4.49); box(0, (y + y1) / 2, 0, 0.035, (y - y1) / 2, 0.07, 0.07, 1); }

  // ---------- 벽 인쇄 ----------
  let n = 0;
  const decal = (x0, y0, w, h, t0, t1, fade, body) => {
    const pw = Math.round(w * PPU);
    const ph = Math.round(h * PPU);
    const f = `decal${n++}.rgba`;
    fs.writeFileSync(path.join(dir, f), raster(root, pw, ph, body(pw, ph)));
    lines.push(`decal ${f} ${pw} ${ph} ${f4(x0)} ${f4(y0)} ${f4(pw / PPU)} ${f4(ph / PPU)} ${f4(t0)} ${f4(t1)} ${f4(fade)}`);
  };
  const all = [-1, 1e6, 0];
  decal(-4, 3.05, 8, 1.7, ...all, (w) => text(w / 2 - 50, 165, 134, 'RED', { fill: TEAM_HEX[0], anchor: 'end', track: -0.015 })
    + text(w / 2 + 50, 165, 134, 'BLUE', { fill: TEAM_HEX[1], track: -0.015 }));
  // 결승까지 남은 거리 눈금
  for (let d = 10; course.finishY + d < -6; d += 10) {
    decal(-4.6, course.finishY + d + 0.3, 9.2, 0.6, ...all, (w, h) => `<rect x="0" y="${h / 2 - 1}" width="${w}" height="2" fill="${INK}" fill-opacity="0.22"/>${text(w / 2 - 16, h / 2 - 9, 30, d, { font: FONT.M, anchor: 'end', opacity: 0.55 })}`);
  }
  // 결승선 아래: 이긴 팀 색으로 물드는 벽 + 결과
  const w = course.winner;
  const y0 = course.finishY - 0.26;
  decal(-7, y0, 14, 12, -1, 1e6, 0, (a, b) => `<rect width="${a}" height="${b}" fill="#d6cbbd"/>`);
  decal(-7, y0, 14, 12, course.T + 0.05, 1e6, 0.45, (a, b) => `<rect width="${a}" height="${b}" fill="${TEAM_HEX[w]}"/>`);
  decal(-3.75, y0 - 0.55, 7.5, 4.6, course.T + 0.35, 1e6, 0.4, (a) => {
    const c = a / 2;
    const s = info.after.score;
    return text(c, 150, 158, `${info.team} WINS`, { fill: PAPER, anchor: 'middle', track: -0.015 })
      + `<rect x="${c - 400}" y="205" width="800" height="3" fill="${PAPER}" fill-opacity="0.45"/>`
      + text(c, 305, 74, `RED ${s.RED}  –  ${s.BLUE} BLUE`, { fill: PAPER, anchor: 'middle' })
      + (info.after.streak.count > 1 ? text(c, 372, 40, `${info.after.streak.count}-WIN STREAK`, { fill: PAPER, font: FONT.M, anchor: 'middle', track: 0.05 }) : '')
      + text(c, info.after.streak.count > 1 ? 452 : 392, 38, `Tomorrow: ${info.next}`, { fill: PAPER, font: FONT.M, anchor: 'middle', opacity: 0.85 });
  });

  // ---------- 커버 전용: 결승판 아래 빈 벽에 곡명을 크게 (본편에는 없음) ----------
  const body = lines.length;
  decal(-3.75, y0 - 0.6, 7.5, 3.6, -1, 1e6, 0, (a) => {
    const rows = wrap(info.shortTitle, 13);
    const size = Math.min(150, 1500 / Math.max(...rows.map((r) => r.length)));
    return rows.map((r, i) => text(a / 2, 130 + i * size * 1.02, size, r, { anchor: 'middle', track: -0.015 })).join('')
      + text(a / 2, 130 + (rows.length - 1) * size * 1.02 + 78, 42, `RED vs BLUE  #${info.episode}`, { font: FONT.M, anchor: 'middle', opacity: 0.7 });
  });
  const coverOnly = lines.splice(body);

  // ---------- 상단 점수표 ----------
  const variants = new Map();
  const hudFile = (leader) => {
    if (!variants.has(leader)) { const f = `hud${leader}.rgba`; fs.writeFileSync(path.join(dir, f), raster(root, W, H, hudCard(info.shortTitle, info.before.score, leader))); variants.set(leader, f); }
    return variants.get(leader);
  };
  const HUD0 = 1.0;
  const HUD1 = course.T + 0.1;
  lines.push(`hud ${hudFile('n')} ${W} ${H} ${HUD0} ${f4(HUD1 + 0.3)} 0.3`);
  info.changes.forEach((c, i) => {
    const a = Math.max(HUD0, c.t);
    const b = Math.min(HUD1 + 0.3, info.changes[i + 1]?.t ?? 1e9);
    if (b - a > 0.05) lines.push(`hud ${hudFile(c.leader)} ${W} ${H} ${f4(a)} ${f4(b)} ${b >= HUD1 || a <= HUD0 ? 0.3 : 0.001}`);
  });

  // ---------- 궤적 ----------
  const cam = cameraPath(course);
  const tr = new Float32Array(frames * 4 + frames * (SUB + 1) * 6);
  cam.forEach((c, i) => tr.set(c, i * 4));
  const sp = [0, 1].map((tm) => spin(course, tm));
  let o = frames * 4;
  for (let f = 0; f < frames; f++) for (let s = 0; s <= SUB; s++) {
    const t = Math.max(0, (f + (s / SUB - 0.5) * SHUTTER) / FPS);
    for (const tm of [0, 1]) { const p = ballAt(course, tm, t); tr[o++] = p[0]; tr[o++] = p[1]; tr[o++] = sp[tm](t); }
  }
  fs.writeFileSync(path.join(dir, 'tracks.bin'), Buffer.from(tr.buffer));
  lines.push('tracks tracks.bin');
  fs.writeFileSync(path.join(dir, 'scene.txt'), `${lines.join('\n')}\n`);
  fs.writeFileSync(path.join(dir, 'cover.txt'), `${[...lines.filter((l) => !l.startsWith('hud')), ...coverOnly].join('\n')}\n`);
  return { frames, cam };
}
