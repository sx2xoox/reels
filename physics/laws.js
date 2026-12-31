// 물리 법칙 릴스의 장면들. 결과를 정해 놓고 맞추지 않는다. 운동방정식을 앞으로 적분한 값을 그대로 그린다.
// 좌표: x 오른쪽, y 위, z 벽에서 앞쪽. 화면은 9.6 x 17.07 유닛.
export const FPS = 30;
export const SUB = 6; // 셔터 모션블러용 프레임당 하위 구간
export const VIEW = { w: 9.6, lift: 5, D: 30, zp: 1 };
const RED = 0; const BLUE = 1; const OCHRE = 2;

// 카메라가 보는 (x,y,z) 를 벽(z=0) 위의 같은 화면 위치로 옮긴다. 벽에 남기는 자취가 공과 겹치게 한다
export const onWall = (x, y, z) => { const oz = VIEW.zp + VIEW.D; const q = oz / (oz - z); return [x * q, VIEW.lift + (y - VIEW.lift) * q]; };

export function rk4(f, s, h) {
  const add = (a, b, k) => a.map((v, i) => v + b[i] * k);
  const a = f(s); const b = f(add(s, a, h / 2)); const c = f(add(s, b, h / 2)); const d = f(add(s, c, h));
  return s.map((v, i) => v + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]));
}

// ---------- 1. 최단 시간 곡선 ----------
export function cycloid(dx, dy) { // (0,0)에서 (dx,-dy)까지 가장 빨리 내려가는 곡선
  let lo = 0.1; let hi = 2 * Math.PI - 0.01;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if ((m - Math.sin(m)) / (1 - Math.cos(m)) < dx / dy) lo = m; else hi = m; }
  const R = dy / (1 - Math.cos(lo));
  return { R, end: lo, points: Array.from({ length: 401 }, (_, i) => { const a = (lo * i) / 400; return [R * (a - Math.sin(a)), -R * (1 - Math.cos(a))]; }) };
}
const arc = (pts) => { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return s; };
function resample(pts, step) {
  const s = arc(pts); const L = s.at(-1); const n = Math.max(1, Math.round(L / step)); let k = 0;
  return Array.from({ length: n + 1 }, (_, i) => { const q = (L * i) / n; while (k < s.length - 2 && s[k + 1] < q) k++; const f = (q - s[k]) / (s[k + 1] - s[k]); return [0, 1].map((c) => pts[k][c] + (pts[k + 1][c] - pts[k][c]) * f); });
}
const offset = (pts, d) => pts.map((p, i) => { const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [p[0] + ((b[1] - a[1]) / l) * d, p[1] - ((b[0] - a[0]) / l) * d]; });

// 공 중심이 지나는 길을 따라 정지 상태에서 굴린다
export function slide(pts, g, dt = 1 / 3000) {
  const s = arc(pts); const L = s.at(-1); let q = 1e-6; let v = 0; let k = 0; const out = [[0, 0]];
  const slope = (x) => { while (k < s.length - 2 && s[k + 1] < x) k++; while (k > 0 && s[k] > x) k--; return -(pts[k + 1][1] - pts[k][1]) / (s[k + 1] - s[k]); };
  let t = 0;
  while (q < L && t < 30) { const a = g * slope(q); const vm = v + (a * dt) / 2; q += vm * dt; v = vm + (g * slope(Math.min(q, L)) * dt) / 2; t += dt; out.push([q, v]); if (v < 0) return null; }
  return { time: t, out, L, dt, v };
}

export function fastest() {
  const G = 5.6; const DX = 7.1; const DY = 1.45; const R = 0.24; const TH = 0.16; const X0 = -3.95; const GO = 1.5; const DUR = 9;
  const cyc = cycloid(DX, DY);
  // 더 깊이: 거의 수직으로 떨어져 바닥을 달리고 다시 오른다
  const depth = 3.05; const deep = [];
  for (let i = 0; i <= 600; i++) { const u = i / 600; const e = Math.pow(Math.abs(2 * u - 1), 4.2); const side = u < 0.5 ? depth : depth - DY; const base = -depth; deep.push([DX * u, base + side * e]); }
  const lanes = [{ pts: [[0, 0], [DX, -DY]], y: 3.75, c: BLUE }, { pts: cyc.points, y: 1.35, c: RED }, { pts: deep, y: -2.25, c: OCHRE }];
  const balls = lanes.map((l) => ({ r: R, color: l.c }));
  const ribbons = []; const pegs = []; const runs = [];
  for (const l of lanes) {
    const path = resample(l.pts.map(([x, y]) => [x + X0, y + l.y]), 0.02);
    const run = slide(path, G); const s = arc(path);
    ribbons.push({ pts: resample(offset(path, R + TH / 2), 0.09), hh: TH / 2, zc: 0.62, hd: 0.42, color: l.c, seed: 11 + l.c * 7, fill: true });
    const [xe, ye] = path.at(-1); const floor = ye - 0.5; const wall = xe + 1.04;
    // 결승: 선반으로 떨어져 멈춘다
    ribbons.push({ pts: [[xe + 0.16, floor - R - 0.08], [wall + 0.14, floor - R - 0.08]], hh: 0.08, zc: 0.62, hd: 0.42, color: l.c, seed: 31 + l.c, fill: true });
    ribbons.push({ pts: [[wall + 0.07, floor - R], [wall + 0.07, ye + 1.0]], hh: 0.07, zc: 0.62, hd: 0.42, color: -1, seed: 41 + l.c });
    const a = path.at(-2); const n = Math.hypot(xe - a[0], ye - a[1]);
    let p = { x: xe, y: ye, vx: (run.v * (xe - a[0])) / n, vy: (run.v * (ye - a[1])) / n, ang: -run.L / R, w: -run.v / R }; const fly = [];
    for (let t = 0; t < DUR; t += run.dt) {
      p.vy -= G * 1.4 * run.dt; p.x += p.vx * run.dt; p.y += p.vy * run.dt;
      if (p.x > wall - R) { p.x = wall - R; p.vx *= -0.25; p.w *= 0.5; }
      if (p.y < floor) { p.y = floor; p.vy = Math.abs(p.vy) < 0.25 ? 0 : -p.vy * 0.32; p.vx *= 0.995; p.w = -p.vx / R; if (Math.abs(p.vx) < 0.02) p.vx = 0; }
      if (t > 0.35 && p.x < xe + 0.42 + R) { p.x = xe + 0.42 + R; if (p.vx < 0) p.vx = 0; }
      p.ang += p.w * run.dt; fly.push([p.x, p.y, p.ang]);
    }
    runs.push({ ...run, path, s, fly });
  }
  const at = (i, t) => {
    const r = runs[i]; const q = t - GO; if (q <= 0) return { p: [...r.path[0], 0.62, 0], s: 0 };
    if (q < r.time) { const u = r.out[Math.min(r.out.length - 1, Math.floor(q / r.dt))][0]; let k = Math.min(r.s.length - 2, Math.floor((u / r.L) * (r.s.length - 1))); while (k > 0 && r.s[k] > u) k--; while (k < r.s.length - 2 && r.s[k + 1] < u) k++; const f = (u - r.s[k]) / (r.s[k + 1] - r.s[k]); return { p: [0, 1].map((c) => r.path[k][c] + (r.path[k + 1][c] - r.path[k][c]) * f).concat(0.62, -u / R), s: u }; }
    const f = r.fly[Math.min(r.fly.length - 1, Math.floor((q - r.time) / r.dt))]; return { p: [f[0], f[1], 0.62, f[2]], s: r.L + 9 };
  };
  const last = Math.max(...runs.map((r) => r.time)) + GO;
  return {
    id: 'fastest-path', duration: DUR, balls, rods: [], ribbons, pegs, times: runs.map((r) => r.time), lengths: runs.map((r) => r.L), theory: cyc.end * Math.sqrt(cyc.R / G),
    text: [{ lines: ['Which path is', 'the fastest?'], t0: -1, t1: last + 0.3, fade: 0.25 }, { lines: ['Not the', 'shortest.'], t0: last + 0.45, t1: DUR + 1, fade: 0.25 }],
    frame: (t) => ({ balls: lanes.map((_, i) => at(i, t).p), rods: [] }),
    fills: (t) => lanes.flatMap((_, i) => { const r = runs[i]; const s = at(i, t).s; const u = t - GO - r.time - 0.25; return [s > 0 ? s : -1, u > 0 ? u * 6 : -1, -1]; }),
    caption: 'The shortest path loses.\n\nA ball rolling from rest is fastest on a cycloid, even though it has to climb back up.\n\n#physics #brachistochrone #science #satisfying #marblerun',
  };
}

// ---------- 2. 진자 파동 ----------
export function pendulumWave() {
  const DUR = 30; const N0 = 18; const N = 13; const LMAX = 9.9; const PY = 3.85; const A = 0.35; // 긴 진자부터 30초에 18, 19, ... 30번 왕복
  const g = LMAX * ((2 * Math.PI * N0) / DUR) ** 2 * (1 + (A * A) / 16 + (11 * A ** 4) / 3072) ** 2; // 진폭에 따른 주기 보정
  const lens = Array.from({ length: N }, (_, k) => LMAX * (N0 / (N0 + k)) ** 2);
  const H = 1 / (FPS * SUB); const sub = 6;
  const hist = lens.map((L) => { let s = [A, 0]; const out = [A]; for (let i = 0; i < DUR / H + SUB; i++) { for (let j = 0; j < sub; j++) s = rk4(([th, w]) => [w, (-g / L) * Math.sin(th)], s, H / sub); out.push(s[0]); } return out; });
  const z = (k) => 0.45 + (N - 1 - k) * 0.3; // 짧은 진자가 벽에 가깝다
  const zz = lens.map((_, k) => z(N - 1 - k));
  return {
    id: 'pendulum-wave', duration: DUR, lens, hist, g,
    balls: lens.map((_, k) => ({ r: 0.19, color: k % 2 ? BLUE : RED })), rods: lens.map(() => ({ r: 0.014, kind: 0 })),
    ribbons: [{ pts: [[-1.0, PY + 0.16], [1.0, PY + 0.16]], hh: 0.16, zc: 2.3, hd: 2.3, color: -1, seed: 5 }], pegs: [],
    text: [{ lines: ['Wait for', 'the colors.'], t0: -1, t1: 4, fade: 0.5 }, { lines: ['Wait for', 'the colors.'], t0: DUR - 0.8, t1: DUR + 1, fade: 0.5 }],
    frame: (t) => { const i = Math.round(t / H); const p = lens.map((L, k) => { const th = hist[k][i]; return [Math.sin(th) * L, PY - Math.cos(th) * L, zz[k], th]; }); return { balls: p, rods: p.map((q, k) => [0, PY, zz[k], q[0], q[1], q[2]]) }; },
    fills: () => [-1],
    caption: 'Wait for the colors to split.\n\n13 pendulums. Each one makes exactly one more swing than the next in 30 seconds.\n\n#physics #pendulumwave #science #satisfying #oddlysatisfying',
  };
}

// ---------- 3. 카오스 ----------
const LL = 2.2; const GG = 13;
export const dbl = ([a, b, p, q]) => { // 질량·길이가 같은 이중진자
  const d = a - b; const den = 3 - Math.cos(2 * d);
  return [p, q, (-3 * (GG / LL) * Math.sin(a) - (GG / LL) * Math.sin(a - 2 * b) - 2 * Math.sin(d) * (q * q + p * p * Math.cos(d))) / den, (2 * Math.sin(d) * (2 * p * p + 2 * (GG / LL) * Math.cos(a) + q * q * Math.cos(d))) / den];
};
export const energy = ([a, b, p, q]) => p * p + 0.5 * q * q + p * q * Math.cos(a - b) - (GG / LL) * (2 * Math.cos(a) + Math.cos(b));
export function chaosRun(a, b, delta, dur) {
  const H = 1 / (FPS * SUB); const sub = 20;
  return [0, delta].map((d) => { let s = [a + d, b, 0, 0]; const out = [s]; for (let i = 0; i < dur / H + SUB; i++) { for (let j = 0; j < sub; j++) s = rk4(dbl, s, H / sub); out.push(s); } return out; });
}
const tip = (s, y0) => [LL * (Math.sin(s[0]) + Math.sin(s[1])), y0 - LL * (Math.cos(s[0]) + Math.cos(s[1]))];
export const splitTime = (runs) => { const i = runs[0].findIndex((s, k) => { const a = tip(s, 0); const b = tip(runs[1][k], 0); return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.6; }); return i < 0 ? Infinity : i / (FPS * SUB); };
export function chaos() {
  const DUR = 19; const GO = 1.4; const PY = -0.35; const DEG = Math.PI / 180; const A = [128 * DEG, 164 * DEG];
  const runs = chaosRun(A[0], A[1], 0.01 * DEG, DUR); const H = 1 / (FPS * SUB); const Z = [1.15, 0.6];
  const pose = (k, t) => { const s = runs[k][Math.max(0, Math.round((t - GO) / H))]; const m = [LL * Math.sin(s[0]), PY - LL * Math.cos(s[0])]; const e = tip(s, PY); return { m, e, s }; };
  const paint = [];
  for (let i = Math.round(GO / H); i < DUR / H; i++) for (const k of [1, 0]) { const a = pose /* 자취는 같은 깊이로 그려, 두 진자가 같은 동안엔 한 줄로 겹친다 */(k, i * H).e; const b = pose(k, (i + 1) * H).e; paint.push([(i + 1) * H, ...onWall(...a, Z[0]), ...onWall(...b, Z[0]), 0.028, k]); }
  return {
    id: 'chaos', duration: DUR, runs, split: splitTime(runs) + GO, paint, decay: 5.5,
    balls: [0, 0, 1, 1].map((c, i) => ({ r: i % 2 ? 0.27 : 0.17, color: c })), rods: [0, 0, 1, 1].map(() => ({ r: 0.045, kind: 1 })), ribbons: [], pegs: [[0, PY, 0.09, 1.4]],
    text: [{ lines: ['Same start.', '0.01° apart.'], t0: -1, t1: 6.2, fade: 0.4 }],
    frame: (t) => { const o = { balls: [], rods: [] }; for (const k of [0, 1]) { const { m, e, s } = pose(k, t); o.balls.push([...m, Z[k], s[0]], [...e, Z[k], s[1]]); o.rods.push([0, PY, Z[k], ...m, Z[k]], [...m, Z[k], ...e, Z[k]]); } return o; },
    fills: () => [],
    caption: 'Same start. 0.01° apart. Watch them forget each other.\n\nTwo double pendulums, the same equations, one tiny difference.\n\n#physics #chaostheory #doublependulum #science #satisfying',
  };
}
export const LAWS = [fastest, pendulumWave, chaos];
