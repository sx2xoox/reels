// 코스 조립 도구. 위에서 아래로 구간을 쌓는다. 좌표: x 가운데 0, y 위쪽 +, 가로 ±4.45 가 옆 레일
import { KIND } from './world.js';

export const SIDE = 4.5; export const TUBE = 0.055; export const SPREAD = 0.13; export const PLANE = 0.45; // 레일 관 반지름, 앞뒤 관 간격의 절반, 구슬 중심의 높이(벽에서)
// 구슬이 앞뒤 두 관 사이에 얹히므로, 옆에서 본 접촉 반지름은 관보다 작다
export const seat = (R) => Math.sqrt((R + TUBE) ** 2 - SPREAD ** 2) - R;

export function builder(rng, R) {
  const rails = []; const pins = []; const movers = []; const paths = []; const r = seat(R); let y = 0;
  const c = {
    rng, R, get y() { return y; }, skip(d) { y -= d; },
    // 점열을 잇는 레일 한 줄 (그림에서는 관 두 줄)
    rail(pts, { e = 0.35, posts } = {}) { for (let i = 0; i + 1 < pts.length; i++) rails.push({ x0: pts[i][0], y0: pts[i][1], x1: pts[i + 1][0], y1: pts[i + 1][1], r, e }); paths.push({ pts, posts }); },
    pin(x, py, pr = 0.09, e = 0.62) { pins.push({ x, y: py, r: pr, e }); },
    rotor(x, py, o) { movers.push({ type: 'rotor', x, y: py, arms: 3, length: 0.8, r: 0.06, speed: 1.6, phase: rng.range(0, 6.28), e: 0.4, ...o }); },
    bob(x, py, o) { movers.push({ type: 'bob', x, y: py, length: 1.5, r: 0.36, swing: 0.8, speed: 2, phase: rng.range(0, 6.28), e: 0.55, ...o }); },
    // 옆 벽에서 내려와 반대쪽으로 흐르는 경사로. dir 1 이면 왼쪽에서 오른쪽
    ramp(dir, { slope = 0.13, gap = 1.35, curl = 0.9, end = 0, drop = 1.5 } = {}) {
      const xs = -dir * (SIDE - 0.05); const xe = dir * (SIDE - gap); const pts = []; const len = Math.abs(xe - xs); const y0 = y;
      for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push([xs + dir * curl * u, y0 + curl * 0.62 * (1 - Math.sin((u * Math.PI) / 2)) - slope * curl * u]); }
      for (let i = 1; i <= 10; i++) { const u = i / 10; pts.push([xs + dir * (curl + (len - curl) * u), y0 - slope * (curl + (len - curl) * u) + end * Math.max(0, u - 0.8) ** 2 * 25]); }
      c.rail(pts); y = y0 - slope * len - drop; return { y0, xe, ye: pts.at(-1)[1], pts };
    },
    // 깔때기 구멍 아래를 가로지르는 진자 추
    flick(x, lo, side, o = {}) { const length = 1.25; c.bob(x + side * 0.95, lo - 0.35, { length, r: 0.3, swing: rng.range(0.85, 1.05), speed: rng.range(1.8, 2.5), ...o }); },
    // 가운데서 양쪽으로 가르는 지붕
    roof(x = 0, { half = 1.7, pitch = 0.38, drop = 1.3 } = {}) { c.rail([[x - half, y - half * pitch], [x, y], [x + half, y - half * pitch]], { e: 0.45 }); y -= half * pitch + drop; },
    // 양쪽 벽에서 달려와 가운데 틈에서 마주치는 경사로
    clash({ gap = 1.3, slope = 0.16, drop = 1.2 } = {}) { const h = (SIDE - 1 - gap / 2) * slope; for (const s of [-1, 1]) c.rail([[s * (SIDE - 0.05), y + 0.55], [s * (SIDE - 0.4), y + 0.16], [s * (SIDE - 1), y], [s * (gap / 2), y - h]]); y -= h + drop; return y + drop; },
    // 엇갈린 핀 밭
    field(rows, { dx = 1.24, dy = 0.92, pr = 0.09, e = 0.62, skip = 0, jitter = 0.05, reach = 9 } = {}) {
      for (let k = 0; k < rows; k++) { for (let i = -5; i <= 5; i++) { const x = (i + (k % 2 ? 0.5 : 0)) * dx; if (Math.abs(x) > Math.min(SIDE - 2 * R - pr - 0.12, reach)) continue; if (rng.next() < skip) continue; c.pin(x + rng.range(-jitter, jitter), y - k * dy + rng.range(-jitter, jitter), pr, e); } }
      y -= rows * dy;
    },
    // 가운데(x)로 모으는 깔때기
    funnel(x = 0, { gap = 1.15, slope = 0.3, drop = 1 } = {}) {
      const l = -SIDE + 0.05; const q = SIDE - 0.05; const yl = y - slope * (x - gap / 2 - l); const yr = y - slope * (q - x - gap / 2); const lo = Math.min(yl, yr);
      c.rail([[l, lo + slope * (x - gap / 2 - l)], [x - gap / 2, lo]]); c.rail([[q, lo + slope * (q - x - gap / 2)], [x + gap / 2, lo]]); y = lo - drop; return lo;
    },
    // 결승: 가로 바 두 개 사이의 구멍 + 받침 접시
    done(finishY, goal) {
      const bottom = finishY - 3.2; const tray = finishY - 1.9; const half = goal.half ?? 2.1; const gx = goal.x;
      const px = (u) => Math.max(-SIDE + 0.05, Math.min(SIDE - 0.05, gx + u)); c.rail([[px(-half), tray + 0.75], [px(-half + 0.18), tray + 0.2], [px(-half + 0.6), tray], [px(half - 0.6), tray], [px(half - 0.18), tray + 0.2], [px(half), tray + 0.75]], { e: 0.15 });
      for (const s of [-1, 1]) rails.push({ x0: s * (SIDE + 0.055), y0: 3, x1: s * (SIDE + 0.055), y1: bottom - 2, r: 0.055, e: 0.5, kind: KIND.WALL });
      return { rails, pins, movers, paths, top: 3, bottom, finishY, goal, startY: 0.9 };
    },
  };
  return c;
}
// 출발선: 문 위에 한 줄(많으면 두 줄)로 앉힌다. 판마다 달라지는 것은 구슬 순서와 아주 작은 위치 차이뿐이다
export function grid(rng, n, R, { perRow = n, spread = 0.75 } = {}) {
  const order = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const x = new Array(n); const y = new Array(n);
  order.forEach((ball, slot) => { const row = Math.floor(slot / perRow); const m = Math.min(perRow, n - row * perRow); x[ball] = ((slot % perRow) - (m - 1) / 2) * spread + (row % 2 ? spread * 0.02 : 0) + rng.range(-0.03, 0.03); y[ball] = 0.9 + R + row * (2 * R + 0.02); });
  return { r: R, x, y };
}
