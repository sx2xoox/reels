// 결정적 3D 군중 물리. 모두 같은 크기·질량·탄성의 구이고, 재질·특수효과 정보는 여기로 들어오지 않는다(공정성).
import { DEPTH, HALF, R } from './course.js';
import { makeRng } from './rng.js';

export const HZ = 240; export const REC_HZ = 60; const H = 1 / HZ; export const FIELDS = 4; // 기록: x, y, z, 기울기
export const KIND = { PLANK: 0, PEG: 1, WALL: 2, BODY: 3, ROTOR: 4, HAMMER: 5 };
export const rotorAngle = (o, t) => o.phase + o.speed * t; export const hammerAngle = (o, t) => o.swing * Math.sin(o.speed * t + o.phase);
const G = 9.5; const EB = 0.42; const EW = 0.4; const EP = 0.62; const MU = 0.05; const D = 2 * R; const D2 = D * D; const ROWH = 0.6; const TOP = 9;

export function simulate(course, seed, { record = false, maxTime = 48, tail = 3.4, podium = 3 } = {}) {
  const n = course.players; const rng = makeRng(seed); const x = new Float64Array(n); const y = new Float64Array(n); const z = new Float64Array(n); const vx = new Float64Array(n); const vy = new Float64Array(n); const vz = new Float64Array(n); const th = new Float64Array(n); const om = new Float64Array(n);
  const ZM = DEPTH / 2 - R; const XM = HALF - R; const out = new Float64Array(n).fill(Infinity); const cause = new Uint8Array(n); const inTray = new Float64Array(n).fill(-1); const still = new Float64Array(n); const lastHit = new Float64Array(n).fill(-1);
  // 출발 상자 배치: 누가 어디에 설지는 판마다 섞는다
  const nz = 4; const nx = 15; const order0 = rng.shuffle(Array.from({ length: n }, (_, i) => i));
  order0.forEach((i, k) => { const l = Math.floor(k / (nx * nz)); const q = k % (nx * nz); x[i] = -XM + 0.05 + ((q % nx) + (l % 2 ? 0.45 : 0.1)) * ((2 * XM - 0.1) / nx) + rng.range(-0.01, 0.01); z[i] = -ZM + (Math.floor(q / nx) * 2 * ZM) / (nz - 1); y[i] = 0.09 + R + 0.01 + l * (D * 0.98); });
  const rows = Math.ceil((TOP - course.bottom) / ROWH) + 2; const row = (v) => Math.max(0, Math.min(rows - 1, Math.floor((TOP - v) / ROWH))); const cells = Array.from({ length: rows }, () => []);
  const put = (s, a, b) => { for (let j = row(b + R); j <= row(a - R); j++) cells[j].push(s); };
  const gates = course.gates.map((g, id) => ({ ...g, id, first: -1, open: Infinity, close: Infinity, order: [], mark: new Uint8Array(n), side: new Uint8Array(n) }));
  course.planks.forEach((p) => put({ k: 0, x: p.x0, y: p.y0, dx: p.x1 - p.x0, dy: p.y1 - p.y0, l2: (p.x1 - p.x0) ** 2 + (p.y1 - p.y0) ** 2, lim: R + p.r, e: EW, kind: KIND.PLANK }, Math.min(p.y0, p.y1) - p.r, Math.max(p.y0, p.y1) + p.r));
  gates.forEach((g) => put({ k: 1, g, lim: R + 0.09 }, g.y - 0.7, g.y + 0.7)); course.pegs.forEach((p) => put({ k: 0, x: p.x, y: p.y, dx: 0, dy: 0, l2: 0, lim: R + p.r, e: EP, kind: KIND.PEG }, p.y - p.r, p.y + p.r));
  course.rotors.forEach((o) => put({ k: 2, o }, o.y - o.len - o.r, o.y + o.len + o.r)); course.hammers.forEach((o) => put({ k: 3, o }, o.y - o.len - o.r, o.y + 0.5));
  const gc = Math.ceil((2 * HALF) / D) + 1; const gr = Math.ceil((TOP - course.bottom) / D) + 2; const head = new Int32Array(gc * gr).fill(-1); const next = new Int32Array(n); const cx = new Int32Array(n); const cy = new Int32Array(n);
  const events = []; const finish = []; const finishAt = new Float64Array(n).fill(Infinity); const frames = record ? [] : null; const samples = []; let alive = n; let t = 0; let k = 0; let endAt = maxTime; let bad = false;
  const hit = (i, j, kind, b) => { if (j > 0.9 && t - lastHit[i] > 0.05) { lastHit[i] = t; events.push({ t, kind, a: i, b, j, x: x[i], y: y[i], z: z[i] }); } };
  const contact = (i, nX, nY, pen, sx, sy, e, kind) => { // 법선은 언제나 단면(x, y) 안에 있다
    x[i] += nX * pen; y[i] += nY * pen; const rx = vx[i] - sx; const ry = vy[i] - sy; const vn = rx * nX + ry * nY; if (vn >= 0) return; const jn = -(1 + (vn < -0.6 ? e : 0)) * vn; vx[i] += jn * nX; vy[i] += jn * nY;
    const vt = -rx * nY + ry * nX; const f = Math.max(-MU * jn, Math.min(MU * jn, -vt)); vx[i] -= f * nY; vy[i] += f * nX; om[i] += Math.max(-3, Math.min(3, vt * jn * 0.12)); hit(i, -vn, kind, -1);
  };
  const drop = (i, c) => { if (out[i] === Infinity) { out[i] = t; cause[i] = c; alive--; } };
  const updateGates = () => {
    for (const g of gates) {
      if (g.start) { if (g.open === Infinity) g.open = 0; continue; } if (g.close < Infinity) continue;
      if (g.open === Infinity) { let here = 0; let arrived = false; for (let i = 0; i < n; i++) if (out[i] === Infinity && y[i] > g.y && y[i] < (g.final ? g.y + 2.8 : g.zoneTop)) { here++; if (y[i] < g.y + 0.75) arrived = true; }
        if (arrived && g.first < 0) g.first = t; if (g.first < 0) continue; const w = t - g.first; if (g.final) { const all = here >= alive && gates[g.id - 1].close < Infinity; if (!all) g.full = -1; else if (!(g.full >= 0)) g.full = t; if ((all && t - g.full > 0.8) || w > 4) g.open = t; } else if (w > 0.45 && (here >= g.ratio * alive || w > g.wait)) g.open = t;
      } else if (!g.final) { for (let i = 0; i < n; i++) if (!g.mark[i] && out[i] === Infinity && y[i] < g.y) { g.mark[i] = 1; g.order.push(i); } if (g.order.length >= g.quota) { g.close = t; for (let i = 0; i < n; i++) if (y[i] >= g.y) drop(i, 2); } }
    }
  };
  for (; ; k++) {
    t = k * H; updateGates();
    if (k % (HZ / REC_HZ) === 0) { if (frames) for (let i = 0; i < n; i++) frames.push(x[i], y[i], z[i], th[i]); if (k % 24 === 0) { samples.push(Float32Array.from(y)); for (let i = 0; i < n; i++) if (!(Math.abs(x[i]) < 50 && Math.abs(vy[i]) < 100 && Math.abs(z[i]) < 50)) bad = true; if (bad) break; } }
    if (t >= endAt) break;
    for (let i = 0; i < n; i++) { vy[i] -= G * H; const d = 1 - 0.12 * H; vx[i] *= d; vy[i] *= d; vz[i] *= 1 - 0.8 * H; x[i] += vx[i] * H; y[i] += vy[i] * H; z[i] += vz[i] * H; om[i] += (-th[i] * 60 - om[i] * 6) * H; th[i] += om[i] * H; }
    head.fill(-1);
    for (let i = 0; i < n; i++) { const a = Math.max(0, Math.min(gc - 1, Math.floor((x[i] + HALF) / D))); const b = Math.max(0, Math.min(gr - 1, Math.floor((TOP - y[i]) / D))); cx[i] = a; cy[i] = b; const c = b * gc + a; next[i] = head[c]; head[c] = i; }
    for (let i = 0; i < n; i++) for (let oy = 0; oy <= 1; oy++) for (let ox = oy ? -1 : 0; ox <= 1; ox++) {
      const a = cx[i] + ox; const b = cy[i] + oy; if (a < 0 || a >= gc || b >= gr) continue; let j = head[b * gc + a];
      for (; j >= 0; j = next[j]) { if (!ox && !oy && j <= i) continue; const dx = x[i] - x[j]; const dy = y[i] - y[j]; const dz = z[i] - z[j]; const d2 = dx * dx + dy * dy + dz * dz; if (d2 >= D2 || d2 < 1e-12) continue;
        const d = Math.sqrt(d2); const p = (D - d) / 2 / d; x[i] += dx * p; y[i] += dy * p; z[i] += dz * p; x[j] -= dx * p; y[j] -= dy * p; z[j] -= dz * p; const ux = dx / d; const uy = dy / d; const uz = dz / d;
        const vn = (vx[i] - vx[j]) * ux + (vy[i] - vy[j]) * uy + (vz[i] - vz[j]) * uz; if (vn >= 0) continue; const jn = (-(1 + (vn < -0.5 ? EB : 0)) * vn) / 2; vx[i] += jn * ux; vy[i] += jn * uy; vz[i] += jn * uz; vx[j] -= jn * ux; vy[j] -= jn * uy; vz[j] -= jn * uz; if (vn < -1) { om[i] += ux * jn * 0.8; om[j] -= ux * jn * 0.8; hit(i, -vn, KIND.BODY, j); } }
    }
    for (let i = 0; i < n; i++) {
      const list = cells[row(y[i])];
      for (let q = 0; q < list.length; q++) { const s = list[q];
        if (s.k === 0) { let px = x[i] - s.x; let py = y[i] - s.y; if (s.l2 > 0) { let u = (px * s.dx + py * s.dy) / s.l2; u = u < 0 ? 0 : u > 1 ? 1 : u; px -= s.dx * u; py -= s.dy * u; } const d2 = px * px + py * py; if (d2 >= s.lim * s.lim || d2 < 1e-12) continue; const d = Math.sqrt(d2); contact(i, px / d, py / d, s.lim - d, 0, 0, s.e, s.kind); }
        else if (s.k === 1) { const g = s.g; if (t >= g.open && t < g.close) { g.side[i] = y[i] < g.y ? 1 : 0; continue; } if (Math.abs(x[i] - g.x) > g.half + R * 0.5) { g.side[i] = y[i] < g.y ? 1 : 0; continue; } const dy = y[i] - g.y; if (Math.abs(dy) >= s.lim) { g.side[i] = dy < 0 ? 1 : 0; continue; } const dir = g.side[i] ? -1 : 1; contact(i, 0, dir, s.lim - dy * dir, 0, 0, 0.2, KIND.PLANK); }
        else if (s.k === 2) { const o = s.o; const ox = x[i] - o.x; const oy = y[i] - o.y; const m = o.len + o.r + R; if (ox * ox + oy * oy >= m * m) continue; const a0 = rotorAngle(o, t); for (let c = 0; c < o.arms; c++) { const a = a0 + (c * 2 * Math.PI) / o.arms; const ca = Math.cos(a); const sa = Math.sin(a); let u = ox * ca + oy * sa; u = u < 0 ? 0 : u > o.len ? o.len : u; const px = ox - ca * u; const py = oy - sa * u; const l = R + o.r; const d2 = px * px + py * py; if (d2 >= l * l || d2 < 1e-12) continue; const d = Math.sqrt(d2); contact(i, px / d, py / d, l - d, -o.speed * sa * u, o.speed * ca * u, 0.35, KIND.ROTOR); } }
        else { const o = s.o; const a = hammerAngle(o, t); const w = o.swing * o.speed * Math.cos(o.speed * t + o.phase); const bx = Math.sin(a) * o.len; const by = -Math.cos(a) * o.len; const px = x[i] - o.x - bx; const py = y[i] - o.y - by; const l = R + o.r; const d2 = px * px + py * py; if (d2 >= l * l || d2 < 1e-12) continue; const d = Math.sqrt(d2); contact(i, px / d, py / d, l - d, -w * by, w * bx, 0.7, KIND.HAMMER); }
      }
      if (x[i] > XM) { x[i] = XM; if (vx[i] > 0) { hit(i, vx[i], KIND.WALL, -1); vx[i] *= -EW; } } else if (x[i] < -XM) { x[i] = -XM; if (vx[i] < 0) { hit(i, -vx[i], KIND.WALL, -1); vx[i] *= -EW; } }
      if (z[i] > ZM) { z[i] = ZM; if (vz[i] > 0) vz[i] *= -EW; } else if (z[i] < -ZM) { z[i] = -ZM; if (vz[i] < 0) vz[i] *= -EW; }
      if (out[i] === Infinity) {
        let c = false; for (const q of course.trays) if (y[i] < q.y1 + 0.05 && y[i] > q.y0 && x[i] > q.x0 && x[i] < q.x1) { c = true; break; } if (!c) inTray[i] = -1; else if (inTray[i] < 0) inTray[i] = t; else if (t - inTray[i] > 0.7) drop(i, 1);
        if (y[i] < course.finishY && finishAt[i] === Infinity) { finishAt[i] = t; finish.push(i); if (finish.length === podium) endAt = Math.min(endAt, t + tail); }
        const v = Math.abs(vx[i]) + Math.abs(vy[i]) + Math.abs(vz[i]); if (v > 0.25) still[i] = t; else if (t - still[i] > 1 && !gates.some((g) => t < g.open && y[i] > g.y && y[i] < g.y + 4)) { still[i] = t; vx[i] += rng.range(-1.5, 1.5); vy[i] += rng.range(0.5, 1.8); vz[i] += rng.range(-0.6, 0.6); }
      }
    }
  }
  return { n, seed, end: t, bad, finish, finishAt, out, cause, events, gates: gates.map(({ open, close, order }) => ({ open, close, order })), samples, rec: frames && Float32Array.from(frames) };
}
export function stateAt(run, i, t, o = [0, 0, 0, 0]) { const max = run.rec.length / (run.n * FIELDS) - 1; const f = Math.max(0, Math.min(max - 1e-6, t * REC_HZ)); const k = Math.floor(f); const u = f - k; const a = (k * run.n + i) * FIELDS; const b = a + run.n * FIELDS; for (let q = 0; q < FIELDS; q++) o[q] = run.rec[a + q] + (run.rec[b + q] - run.rec[a + q]) * u; return o; }
