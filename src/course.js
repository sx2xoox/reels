// 물리 역산: "언제 어떤 음을 쳐야 하는가" 에서 거꾸로 바(건반)의 위치·기울기를 구한다.
//
// 공은 타격 사이에 중력만 받는 포물선으로 난다. 타격 i 의 시각 t_i 가 악보로 고정돼 있으므로
//   낙하 거리 h, 가로 이동 dx 를 고르면  u = (g·dt²/2 − h)/dt,  vx = dx/dt  로 발사 속도가 정해지고,
//   바의 법선은 충격량 방향 n ∝ v_out − v_in 으로 유일하게 정해진다.
// 즉 음악이 코스를 결정하고, 공은 박자에 정확히 맞을 수밖에 없다. 시드는 h, dx 선택(=코스 모양)만 바꾼다.
// 승패는 연출로 정하지 않는다: 두 코스를 다 만든 뒤 결승선까지 누가 먼저 떨어지는지 계산해서 나온다.
import { hashSeed, makeRng } from './rng.js';

export const G = 40;
export const R = 0.25;
export const BAR_H = 0.15;
export const FPS = 30;
export const OUTRO = 3.4;
const X_MIN = 0.55;
const X_MAX = 3.85;
const MAX_TILT = 0.5;

const wrapObb = (px, py, b) => {
  const dx = px - b.cx;
  const dy = py - b.cy;
  const lx = Math.abs(dx * b.ca + dy * b.sa) - b.len / 2;
  const ly = Math.abs(-dx * b.sa + dy * b.ca) - BAR_H / 2;
  const ox = Math.max(lx, 0);
  const oy = Math.max(ly, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(lx, ly), 0);
};
const posOn = (s, t) => { const q = t - s.t0; return [s.x0 + s.vx * q, s.y0 + s.vy * q - (G * q * q) / 2]; };

function barClearsBars(b, bars) {
  for (let k = bars.length - 1; k >= 0; k--) {
    const o = bars[k];
    if (Math.abs(o.cy - b.cy) > 1.6) { if (o.cy - b.cy > 6) break; continue; }
    if (Math.abs(o.cx - b.cx) > (o.len + b.len) / 2 + 0.1) continue;
    for (const [p, q] of [[b, o], [o, b]]) {
      for (let j = -4; j <= 4; j++) {
        const w = (p.len / 2) * (j / 4);
        if (wrapObb(p.cx + p.ca * w, p.cy + p.sa * w, q) < BAR_H / 2 + 0.13) return false;
      }
    }
  }
  return true;
}
function pathClearsBar(seg, b, ownStart, ownEnd) {
  const dur = seg.t1 - seg.t0;
  const n = Math.max(6, Math.ceil(dur / 0.016));
  for (let k = 0; k <= n; k++) {
    const t = seg.t0 + (dur * k) / n;
    const [x, y] = posOn(seg, t);
    if (Math.abs(x - b.cx) > b.len / 2 + 0.5 || Math.abs(y - b.cy) > b.len / 2 + 0.6) continue;
    const need = ownStart || ownEnd ? R - 0.03 : R + 0.03;
    if (wrapObb(x, y, b) < need) return false;
  }
  return true;
}

const barLength = (pitch, dtMin) => {
  const p = Math.max(0, Math.min(1, (pitch - 38) / 50));
  const base = 1.5 - 0.65 * p; // 낮은 음 = 긴 바
  return base * (dtMin < 0.2 ? 0.66 : dtMin < 0.3 ? 0.8 : 1);
};

// 박자 간격에 어울리는 낙하 거리. 긴 음은 높이 튀기보다 멀리 떨어지게 한다
const naturalDrop = (dt) => Math.max(Math.min((G * dt * dt) / 2 * 0.9, 0.72), Math.min(4.8, 0.9 * dt + 4.4 * dt * dt));

// 한 팀의 코스. 깊이우선 탐색으로 충돌 없는 배치를 찾는다. 실패하면 null
function buildLane(events, T, wantY, rng) {
  const t1 = events[0].t;
  const hits = [{ t: Math.max(0.04, t1 - 0.58), notes: [], top: 60, shelf: true }, ...events];
  const N = hits.length;
  const P = [[2.15, 0]];
  const segs = [];
  const bars = [];
  const iters = new Array(N).fill(0);
  const dirs = [rng.sign()];
  let budget = 16000;
  let deepest = 0;
  let fails = 0;

  const makeBar = (i, vin, vout) => {
    let nx = vout[0] - vin[0];
    let ny = vout[1] - vin[1];
    const l = Math.hypot(nx, ny);
    nx /= l; ny /= l;
    if (ny <= 0) return null;
    let tilt = Math.atan2(-nx, ny);
    // 공과 바 사이 마찰(스핀)이 가로 운동량 일부를 맡으므로 기울기는 그만큼 덜 필요하다
    tilt = hits[i].shelf ? 0 : Math.max(-MAX_TILT, Math.min(MAX_TILT, tilt * 0.6));
    const sa = Math.sin(tilt);
    const ca = Math.cos(tilt);
    const dtN = Math.min(hits[i].t - (hits[i - 1]?.t ?? -9), (hits[i + 1]?.t ?? T) - hits[i].t);
    const len = hits[i].shelf ? 0.62 : barLength(hits[i].top, dtN);
    const d = R + BAR_H / 2;
    // 공이 빠져나가는 쪽 끝 가까이를 치게 한다 (바의 나머지는 뒤로 뻗는다)
    const out = Math.sign(vout[0]) || 1;
    let off = hits[i].shelf ? 0 : out * (len / 2 - Math.min(len / 2, rng.range(0.14, 0.42)));
    if (!hits[i].shelf) {
      // 레인 밖으로 나가지 않게 바를 옆으로 민다 (접촉점은 그대로)
      const c = P[i][0] + sa * d - off;
      if (c - len / 2 < 0.24) off -= 0.24 - (c - len / 2);
      if (c + len / 2 > 4.16) off += c + len / 2 - 4.16;
      if (Math.abs(off) > len / 2 - 0.08) return null;
    }
    // 접촉점은 바 중심에서 off 만큼 떨어져 있다
    return { cx: P[i][0] + sa * d - ca * off, cy: P[i][1] - ca * d - sa * off, ca, sa, tilt, len, off };
  };

  let i = 0;
  while (i < N - 1) {
    if (--budget < 0) return null;
    if (iters[i]++ > 24) {
      // 같은 자리에서 자꾸 막힐수록 더 멀리 물러나 다시 짠다
      if (i >= deepest) { fails = i > deepest ? 1 : fails + 1; deepest = i; } else fails += 0.25;
      if (fails > 90) return null;
      const back = Math.min(i, 1 + Math.floor(rng.next() * Math.min(14, fails * 0.8)));
      iters[i] = 0;
      i -= back;
      iters[i] = 0;
      segs.length = i; bars.length = i; P.length = i + 1; dirs.length = i + 1;
      continue;
    }
    const a = hits[i];
    const b = hits[i + 1];
    const dt = b.t - a.t;
    const hmax = (G * dt * dt) / 2 - 0.02;
    const want = P[i][1] - wantY(b.t);
    const nat = naturalDrop(dt);
    const hmin = Math.min(hmax * 0.92, a.shelf ? 1.3 : 0.38);
    const spread = 0.25 + iters[i] * 0.02; // 막힐수록 더 다양하게 시도
    let h = Math.max(nat * 0.6, Math.min(nat * 1.7, want)) * rng.range(1 - spread, 1 + spread);
    h = Math.max(hmin, Math.min(hmax, h, 5));
    let dir = dirs[i] ?? 1;
    if (rng.next() < 0.2 + iters[i] * 0.02) dir = -dir;
    const reach = Math.min(2.3, 0.3 + dt * 2.5);
    const dx = rng.range(Math.min(0.5, reach * 0.75), reach);
    let x = P[i][0] + dir * dx;
    if (x < X_MIN || x > X_MAX) { dir = -dir; x = P[i][0] + dir * dx; }
    if (x < X_MIN || x > X_MAX) continue;
    const vout = [(x - P[i][0]) / dt, (hmax + 0.02 - h) / dt];
    const prev = segs[i - 1];
    const vin = prev ? [prev.vx, prev.vy - G * (prev.t1 - prev.t0)] : [0, -4];
    const bar = makeBar(i, vin, vout);
    if (!bar) continue;
    // 반발계수: 바가 공을 튕겨 줄 수 있는 범위 안에서만
    const nx = -bar.sa;
    const ny = bar.ca;
    const e = -(vout[0] * nx + vout[1] * ny) / (vin[0] * nx + vin[1] * ny);
    if (!hits[i].shelf && (e < 0.02 || e > 7)) continue;
    if (bar.cx - (bar.len / 2) * bar.ca < 0.2 || bar.cx + (bar.len / 2) * bar.ca > 4.2) continue;
    const seg = { t0: a.t, t1: b.t, x0: P[i][0], y0: P[i][1], vx: vout[0], vy: vout[1] };
    const y1 = P[i][1] - h;
    if (!barClearsBars(bar, bars)) continue;
    let ok = pathClearsBar(seg, bar, true, false);
    for (let k = segs.length - 1; ok && k >= 0 && k > segs.length - 14; k--) ok = pathClearsBar(segs[k], bar, false, k === segs.length - 1);
    for (let k = bars.length - 1; ok && k >= 0 && k > bars.length - 16; k--) ok = pathClearsBar(seg, bars[k], false, false);
    if (!ok) continue;
    bar.e = e;
    bars[i] = bar;
    segs[i] = seg;
    P[i + 1] = [x, y1];
    dirs[i + 1] = dir;
    i++;
    iters[i] = 0;
  }
  return { hits, P, segs, bars, makeBar, dirs };
}

// 마지막 바에서 결승판까지: 발사 조건을 고르고 마지막 바를 놓는다
function finishLane(lane, T1, yBall, rng) {
  const i = lane.hits.length - 1;
  const { P, segs, bars, hits } = lane;
  const dt = T1 - hits[i].t;
  const h = P[i][1] - yBall;
  const u = (G * dt * dt) / 2 / dt - h / dt;
  if (u < 0 || dt < 0.15) return false;
  const prev = segs[i - 1];
  const vin = [prev.vx, prev.vy - G * (prev.t1 - prev.t0)];
  for (let k = 0; k < 160; k++) {
    const x = Math.max(1.0, Math.min(3.5, P[i][0] + rng.range(-2.4, 2.4)));
    const vout = [(x - P[i][0]) / dt, u];
    const bar = lane.makeBar(i, vin, vout);
    if (!bar || bar.cx - bar.len / 2 < 0.2 || bar.cx + bar.len / 2 > 4.2) continue;
    const seg = { t0: hits[i].t, t1: T1, x0: P[i][0], y0: P[i][1], vx: vout[0], vy: vout[1] };
    if (!barClearsBars(bar, bars) || !pathClearsBar(seg, bar, true, false)) continue;
    if (!segs.slice(-14).every((s, j, l) => pathClearsBar(s, bar, false, j === l.length - 1))) continue;
    if (!bars.slice(-16).every((b) => pathClearsBar(seg, b, false, false))) continue;
    bars[i] = bar;
    segs[i] = seg;
    // 결승판 위에서 잦아드는 바운스 -> 정지
    let v = -(u - G * dt) * 0.44;
    let vx = vout[0] * 0.45;
    let t = T1;
    let px = x;
    lane.settle = [];
    while (v > 0.9) {
      const d = (2 * v) / G;
      if (px + vx * d < 0.8 || px + vx * d > 3.6) vx = -vx * 0.5;
      segs.push({ t0: t, t1: t + d, x0: px, y0: yBall, vx, vy: v });
      t += d; px += vx * d;
      lane.settle.push({ t, v });
      v *= 0.44; vx *= 0.6;
    }
    // 살짝 구르다 멈춤
    lane.roll = { t0: t, x0: px, y: yBall, vx: Math.max(0.95 - px, Math.min(3.65 - px, vx * 0.35)) / 0.35 };
    return true;
  }
  return false;
}

export function buildCourse(song, seed) {
  const { T, teams } = song;
  const rng = makeRng(hashSeed('lead', seed));
  // 두 공의 앞서거니 뒤서거니: 시드마다 다른 완만한 출렁임
  const waves = [0, 1, 2].map((k) => ({ a: rng.range(0.5, 1.35) / (1 + k * 0.35), f: rng.range(0.045, 0.09) * (k + 1), p: rng.range(0, 6.283) }));
  const lead = (t) => Math.min(1, t / 3) * waves.reduce((s, w) => s + w.a * Math.sin(6.283 * w.f * t + w.p), 0);
  // 기준 깊이: 두 팀의 리듬이 자연스럽게 만드는 낙하량의 평균
  const depthOf = (list) => {
    const pts = [[0, 0]];
    let y = 0;
    let p = Math.max(0.04, list[0].t - 0.58);
    pts.push([p, 0]);
    for (const e of [...list, { t: T }]) { y -= naturalDrop(e.t - p); p = e.t; pts.push([p, y]); }
    return (t) => {
      let k = pts.findIndex((q) => q[0] >= t);
      if (k < 0) return y;
      if (!k) return 0;
      const [a, b] = [pts[k - 1], pts[k]];
      return a[1] + ((b[1] - a[1]) * (t - a[0])) / Math.max(1e-6, b[0] - a[0]);
    };
  };
  const da = depthOf(teams[0]);
  const db = depthOf(teams[1]);
  const base = (t) => (da(t) + db(t)) / 2;
  const lanes = [0, 1].map((tm) => {
    const sgn = tm === 0 ? -0.5 : 0.5;
    for (let tr = 0; tr < 3; tr++) {
      const l = buildLane(teams[tm], T, (t) => base(t) + sgn * lead(t), makeRng(hashSeed('lane', seed, tm, tr)));
      if (l) return l;
    }
    return null;
  });
  if (!lanes[0] || !lanes[1]) return null;

  // 결승선: 두 공의 마지막 바보다 조금 아래. 같은 발사 속도로 뛰었을 때 먼저 닿는 쪽이 승자
  const last = lanes.map((l) => ({ y: l.P.at(-1)[1], t: l.hits.at(-1).t }));
  const endGap = Math.min(T - last[0].t, T - last[1].t);
  const yBall = Math.min(last[0].y, last[1].y) - Math.max(0.8, Math.min(5, naturalDrop(endGap)));
  const U0 = 1.6;
  const arrive = last.map((p) => p.t + (U0 + Math.sqrt(U0 * U0 + 2 * G * (p.y - yBall))) / G);
  const winner = arrive[0] < arrive[1] ? 0 : 1;
  const raw = Math.abs(arrive[0] - arrive[1]);
  const margin = raw + 0.08; // 휴대폰에서도 순서가 보이도록 간격만 조금 벌린다 (순서는 그대로)
  if (raw < 0.03 || margin > 0.75) return null; // 구분 안 되는 동시 도착 / 싱거운 차이는 버린다
  const frng = makeRng(hashSeed('finish', seed));
  if (!finishLane(lanes[winner], T, yBall, frng)) return null;
  if (!finishLane(lanes[1 - winner], T + margin, yBall, frng)) return null;

  return { seed, T, winner, margin, yBall, finishY: yBall - R, lanes, duration: Math.ceil((T + OUTRO) * FPS) / FPS };
}

// 팀 레인 좌표(+x) -> 화면 좌표. RED(0)는 왼쪽, BLUE(1)는 오른쪽
export const side = (team) => (team === 0 ? -1 : 1);

export function ballAt(course, team, t) {
  const l = course.lanes[team];
  const s = side(team);
  if (t <= l.hits[0].t) return [s * l.P[0][0], l.P[0][1]];
  const last = l.segs.at(-1);
  if (t >= last.t1) {
    const q = Math.min(0.7, t - l.roll.t0);
    return [s * (l.roll.x0 + l.roll.vx * (q - (q * q) / 1.4)), l.roll.y];
  }
  let lo = 0;
  let hi = l.segs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l.segs[m].t0 <= t) lo = m; else hi = m - 1; }
  const p = posOn(l.segs[lo], t);
  return [s * p[0], p[1]];
}

// 누가 앞서는지 60Hz 로 잰다. 통통 튀는 순간순간이 아니라 눈에 보이는 우열이 기준이라
// 약 0.7초 이동평균에 여유(HYST)를 두고 판정한다.
export function measure(course) {
  const HYST = 0.4;
  const W = 21;
  const n = Math.floor(course.T * 60);
  const raw = [];
  for (let k = 0; k <= n; k++) raw.push(ballAt(course, 1, k / 60)[1] - ballAt(course, 0, k / 60)[1]); // >0: RED 가 더 아래(앞섬)
  const acc = [0];
  for (const v of raw) acc.push(acc.at(-1) + v);
  const gaps = raw.map((_, k) => { const a = Math.max(0, k - W); const b = Math.min(n, k + W); return (acc[b + 1] - acc[a]) / (b - a + 1); });
  let leader = -1;
  const changes = [];
  gaps.forEach((d, k) => {
    const now = d > HYST ? 0 : d < -HYST ? 1 : leader;
    if (now !== leader) { changes.push({ t: k / 60, leader: now, first: leader < 0 }); leader = now; }
  });
  // 결승 순간에는 실제 승자가 선두
  if (leader !== course.winner) changes.push({ t: course.T, leader: course.winner, first: false });
  const swaps = changes.filter((c) => !c.first);
  const w = gaps.map((g) => (course.winner === 0 ? g : -g));
  return {
    leadChanges: swaps.length,
    lateLeadChanges: swaps.filter((c) => c.t > course.T * 0.7).length,
    winnerAt80: w[Math.floor(n * 0.8)],
    trail: Math.max(0, ...w.map((v) => -v)),
    maxGap: Math.max(...w.map(Math.abs)),
    behindShare: w.filter((v) => v < 0).length / w.length,
    margin: course.margin, changes,
  };
}
