// 구슬 충돌 엔진. 구슬(구)이 레일·핀·움직이는 장치와 부딪히고 구르는 2차원 강체 물리.
// 심플렉틱 적분 + 충격량(반발·쿨롱 마찰·회전). 같은 입력이면 비트 단위로 같은 결과가 나온다. 결과를 바꾸는 개입은 없다.
export class SimulationError extends Error {}
export const HZ = 600; const H = 1 / HZ;
export const REC = 2; // 몇 스텝마다 기록할지 (300Hz)
export const REC_HZ = HZ / REC;
const CELL = 0.8; const COLS = 14; const XMIN = -5.6;
export const KIND = { RAIL: 0, PIN: 1, WALL: 2, BALL: 3, ROTOR: 4, BOB: 5 };

// course: { rails:[{x0,y0,x1,y1,r,e,kind}], pins:[{x,y,r,e}], movers:[{type,...}], top, bottom, finishY }
export function buildStatic(course) {
  const rows = Math.ceil((course.top - course.bottom) / CELL) + 4; const cells = Array.from({ length: rows * COLS }, () => []);
  const put = (id, x0, x1, y0, y1) => { const m = 0.45; for (let j = Math.max(0, Math.floor((course.top - y1 - m) / CELL) + 1); j <= Math.min(rows - 1, Math.floor((course.top - y0 + m) / CELL) + 1); j++) for (let i = Math.max(0, Math.floor((x0 - m - XMIN) / CELL)); i <= Math.min(COLS - 1, Math.floor((x1 + m - XMIN) / CELL)); i++) cells[j * COLS + i].push(id); };
  const n = course.rails.length + course.pins.length; const S = { n, x: new Float64Array(n), y: new Float64Array(n), dx: new Float64Array(n), dy: new Float64Array(n), l2: new Float64Array(n), r: new Float64Array(n), e: new Float64Array(n), kind: new Uint8Array(n) };
  course.rails.forEach((s, i) => { S.x[i] = s.x0; S.y[i] = s.y0; S.dx[i] = s.x1 - s.x0; S.dy[i] = s.y1 - s.y0; S.l2[i] = S.dx[i] ** 2 + S.dy[i] ** 2; S.r[i] = s.r; S.e[i] = s.e; S.kind[i] = s.kind ?? KIND.RAIL; put(i, Math.min(s.x0, s.x1) - s.r, Math.max(s.x0, s.x1) + s.r, Math.min(s.y0, s.y1) - s.r, Math.max(s.y0, s.y1) + s.r); });
  course.pins.forEach((p, k) => { const i = course.rails.length + k; S.x[i] = p.x; S.y[i] = p.y; S.r[i] = p.r; S.e[i] = p.e; S.kind[i] = KIND.PIN; put(i, p.x - p.r, p.x + p.r, p.y - p.r, p.y + p.r); });
  S.cells = cells.map((c) => Int32Array.from(c)); S.rows = rows; return S;
}
// 움직이는 장치는 모터로 도는 회전 팔과 흔들리는 진자 추. 시각 t 의 자세는 식으로 정해져 있고 구슬 때문에 바뀌지 않는다
export const moverAngle = (m, t) => (m.type === 'rotor' ? m.phase + m.speed * t : m.swing * Math.sin(m.phase + m.speed * t));
export const moverRate = (m, t) => (m.type === 'rotor' ? m.speed : m.swing * m.speed * Math.cos(m.phase + m.speed * t));

// balls: { r, x:[], y:[] }. opt: { maxTime, stopAfter(완주 수), record, onSample(간격마다 호출, true 반환 시 중단) }
export function simulate(course, S, balls, opt = {}) {
  const n = balls.x.length; const R = balls.r; const g = course.gravity ?? 9; const MU = 0.3; const MUB = 0.12; const EB = course.ballBounce ?? 0.82;
  const x = Float64Array.from(balls.x); const y = Float64Array.from(balls.y); const vx = new Float64Array(n); const vy = new Float64Array(n); const w = new Float64Array(n); const a = new Float64Array(n);
  const finish = new Float64Array(n).fill(Infinity); const order = []; const events = []; const rec = opt.record ? [] : null; const every = opt.sampleEvery ?? 20;
  const steps = Math.round((opt.maxTime ?? 45) * HZ); const movers = course.movers; const mang = new Float64Array(movers.length); const mrate = new Float64Array(movers.length); let k = 0; let tailLeft = Infinity; let worst = 0;
  const last = new Float64Array(n * 8).fill(-1); // 같은 면을 구르는 동안 생기는 잔충돌은 소리·집계에서 뺀다
  // 구슬 i 와 표면 (법선 nx,ny / 겹침 pen / 표면 속도 sx,sy)
  let t = 0;
  const contact = (i, nx, ny, pen, sx, sy, e, kind, id) => {
    x[i] += nx * pen; y[i] += ny * pen; const rx = vx[i] - sx; const ry = vy[i] - sy; const vn = rx * nx + ry * ny; if (vn >= 0) return;
    const jn = -(1 + (vn < -0.45 ? e : 0)) * vn; vx[i] += jn * nx; vy[i] += jn * ny;
    const tx = -ny; const ty = nx; const vt = rx * tx + ry * ty - w[i] * R; let jt = -vt / 3.5; const lim = MU * jn; if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
    vx[i] += jt * tx; vy[i] += jt * ty; w[i] -= (2.5 * jt) / R;
    if (vn < -0.5 && t - last[i * 8 + kind] > 0.03) { last[i * 8 + kind] = t; events.push({ t, kind, a: i, b: id, j: -vn, x: x[i], y: y[i] }); }
  };
  for (; k <= steps; k++) {
    t = k * H;
    if (rec && k % REC === 0) for (let i = 0; i < n; i++) rec.push(x[i], y[i], a[i]);
    if (k % every === 0) {
      for (let i = 0; i < n; i++) if (!(Math.abs(x[i]) < 1e3 && Math.abs(vy[i]) < 1e3 && Math.abs(vx[i]) < 1e3 && Math.abs(w[i]) < 1e5)) throw new SimulationError(`구슬 ${i + 1} 발산 (t=${t.toFixed(2)})`);
      if (opt.onSample && opt.onSample(t, x, y, vx, vy, order)) break;
    }
    if (k * H > tailLeft) break;
    for (let m = 0; m < movers.length; m++) { mang[m] = moverAngle(movers[m], t); mrate[m] = moverRate(movers[m], t); }
    for (let i = 0; i < n; i++) {
      vy[i] -= g * H; const drag = 1 - 0.02 * H; vx[i] *= drag; vy[i] *= drag; w[i] *= 1 - 0.05 * H;
      x[i] += vx[i] * H; y[i] += vy[i] * H; a[i] += w[i] * H;
      const cj = Math.floor((course.top - y[i]) / CELL) + 1; const ci = Math.floor((x[i] - XMIN) / CELL);
      if (cj >= 0 && cj < S.rows && ci >= 0 && ci < COLS) {
        const list = S.cells[cj * COLS + ci];
        for (let q = 0; q < list.length; q++) {
          const s = list[q]; let px = x[i] - S.x[s]; let py = y[i] - S.y[s]; const l2 = S.l2[s];
          if (l2 > 0) { let u = (px * S.dx[s] + py * S.dy[s]) / l2; u = u < 0 ? 0 : u > 1 ? 1 : u; px -= S.dx[s] * u; py -= S.dy[s] * u; }
          const lim = R + S.r[s]; const d2 = px * px + py * py; if (d2 >= lim * lim || d2 < 1e-12) continue; const d = Math.sqrt(d2); contact(i, px / d, py / d, lim - d, 0, 0, S.e[s], S.kind[s], s);
        }
      }
      for (let m = 0; m < movers.length; m++) {
        const M = movers[m]; const ox = x[i] - M.x; const oy = y[i] - M.y; const reach = M.length + M.r + R; if (ox * ox + oy * oy >= reach * reach) continue;
        if (M.type === 'rotor') for (let q = 0; q < M.arms; q++) {
          const th = mang[m] + (q * 2 * Math.PI) / M.arms; const cx = Math.cos(th); const cy = Math.sin(th); let u = ox * cx + oy * cy; u = u < 0 ? 0 : u > M.length ? M.length : u; const px = ox - cx * u; const py = oy - cy * u; const lim = R + M.r; const d2 = px * px + py * py; if (d2 >= lim * lim || d2 < 1e-12) continue; const d = Math.sqrt(d2);
          contact(i, px / d, py / d, lim - d, -mrate[m] * cy * u, mrate[m] * cx * u, M.e, KIND.ROTOR, m);
        } else {
          const bx = Math.sin(mang[m]) * M.length; const by = -Math.cos(mang[m]) * M.length; const px = ox - bx; const py = oy - by; const lim = R + M.r; const d2 = px * px + py * py; if (d2 >= lim * lim || d2 < 1e-12) continue; const d = Math.sqrt(d2);
          contact(i, px / d, py / d, lim - d, -mrate[m] * by, mrate[m] * bx, M.e, KIND.BOB, m);
        }
      }
      if (finish[i] === Infinity && y[i] < course.finishY) { finish[i] = t; order.push(i); if (order.length === (opt.stopAfter ?? n)) tailLeft = t + (opt.tail ?? 0); }
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dy = y[i] - y[j]; if (dy > 2 * R || dy < -2 * R) continue; const dx = x[i] - x[j]; const d2 = dx * dx + dy * dy; if (d2 >= 4 * R * R || d2 < 1e-12) continue;
      const d = Math.sqrt(d2); const nx = dx / d; const ny = dy / d; const pen = (2 * R - d) / 2; x[i] += nx * pen; y[i] += ny * pen; x[j] -= nx * pen; y[j] -= ny * pen; if (pen > worst) worst = pen;
      const rx = vx[i] - vx[j]; const ry = vy[i] - vy[j]; const vn = rx * nx + ry * ny; if (vn >= 0) continue; const before = [vx[i], vx[j]];
      const jn = (-(1 + (vn < -0.35 ? EB : 0)) * vn) / 2; vx[i] += jn * nx; vy[i] += jn * ny; vx[j] -= jn * nx; vy[j] -= jn * ny;
      const tx = -ny; const ty = nx; const vt = rx * tx + ry * ty - (w[i] + w[j]) * R; let jt = -vt / 7; const lim = MUB * jn; if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
      vx[i] += jt * tx; vy[i] += jt * ty; vx[j] -= jt * tx; vy[j] -= jt * ty; w[i] -= (2.5 * jt) / R; w[j] -= (2.5 * jt) / R;
      if (vn < -0.35) events.push({ t, kind: KIND.BALL, a: i, b: j, j: -vn, x: x[j] + nx * R, y: y[j] + ny * R, va0: before[0], vb0: before[1], va1: vx[i], vb1: vx[j] });
    }
  }
  return { n, r: R, finish, order, events, end: Math.min(k, steps) * H, rec: rec && Float32Array.from(rec), worst, x, y };
}
// 기록에서 시각 t 의 구슬 상태 [x, y, 각도]. 300Hz 기록 사이는 이웃 두 점의 직선
export function stateAt(run, i, t) {
  const max = run.rec.length / (run.n * 3) - 1; const f = Math.max(0, Math.min(max, t * REC_HZ)); const k = Math.min(max - 1, Math.floor(f)); const u = f - k; const o = (k * run.n + i) * 3; const p = o + run.n * 3; const r = run.rec;
  return [r[o] + (r[p] - r[o]) * u, r[o + 1] + (r[p + 1] - r[o + 1]) * u, r[o + 2] + (r[p + 2] - r[o + 2]) * u];
}
