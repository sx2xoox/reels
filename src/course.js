// 코스: 석고 벽에 붙은 원목 장치들. y 는 위가 +, 구슬(캐릭터)은 아래로 떨어진다.
// 모든 장치는 깊이(z) 방향으로 같은 단면이 이어진다. 좌우 벽은 x = ±HALF, 앞뒤 벽은 z = ±DEPTH/2
export const HALF = 4.5; export const DEPTH = 2.2; export const R = 0.27;
export const FINALISTS = 12;

export function buildCourse(rng, players = 300) {
  const planks = []; const pegs = []; const rotors = []; const hammers = []; const trays = []; const gates = []; let y = 0;
  const plank = (x0, y0, x1, y1, o = {}) => { const p = { x0, y0, x1, y1, r: 0.09, ...o }; planks.push(p); return p; };
  const skip = (d) => { y -= d; };
  const field = (rows, { gap = 1.5, reach = HALF - 0.5, r = 0.13, dy = 1.0 } = {}) => {
    const off = rng.range(-0.15, 0.15);
    for (let q = 0; q < rows; q++) { const s = q % 2 ? gap / 2 : 0; for (let x = -Math.floor(reach / gap) * gap - s; x <= reach + 0.01; x += gap) if (Math.abs(x + off) <= reach) pegs.push({ x: x + off + rng.range(-0.06, 0.06), y: y + rng.range(-0.05, 0.05), r }); y -= dy; }
  };
  // 빈 칸을 남기고 놓인 원목 상자. 빠지면 탈락
  const trayRow = (slots, filled) => {
    const w = (2 * HALF) / slots; const idx = rng.shuffle(Array.from({ length: slots }, (_, i) => i)).slice(0, filled).sort((a, b) => a - b); const h = 0.95;
    for (const i of idx) { const x0 = -HALF + i * w + 0.09; const x1 = x0 + w - 0.18; plank(x0, y, x1, y, { tray: true }); plank(x0, y, x0, y + h, { tray: true }); plank(x1, y, x1, y + h, { tray: true }); trays.push({ x0, x1, y0: y, y1: y + h }); }
  };
  // 깔때기와 관문: 무리가 모이면 열리고, 정원이 지나가면 닫힌다
  const gate = (cx, half, { quota, ratio, wait, slope = 0.2 }) => {
    const yl = y + slope * (HALF + cx - half); const yr = y + slope * (HALF - cx - half);
    plank(-HALF, yl, cx - half, y); plank(cx + half, y, HALF, yr); gates.push({ x: cx, half, y, quota, ratio, wait, zoneTop: Math.max(yl, yr) + 2.6 });
  };
  const ramp = (dir, slope, gap) => { const xa = -dir * HALF; const xb = dir * (HALF - gap); plank(xa, y, xb, y - slope * (2 * HALF - gap)); y -= slope * (2 * HALF - gap); return { x: xb, y }; };
  const rotor = (x, len, arms, speed) => rotors.push({ x, y, len, arms, speed, phase: rng.range(0, 6.28), r: 0.11 });
  const hammer = (x, len, r) => hammers.push({ x, y, len, r, swing: rng.range(0.85, 1.05), speed: rng.range(1.9, 2.4), phase: rng.range(0, 6.28) });
  const s0 = rng.sign();

  // 출발 상자: 바닥 문 두 짝이 열리면 모두 쏟아진다
  gates.push({ x: 0, half: HALF, y: 0, start: true, quota: Infinity });
  // 1구간
  skip(1.7); field(4); skip(0.9); trayRow(5, 2); skip(2.6); gate(rng.range(-1.6, 1.6), 0.95, { quota: Math.round(players * 0.5), ratio: 0.55, wait: 2.2 });
  // 2구간: 물레방아, 경사로와 망치
  skip(2.2); rotor(gates.at(-1).x * 0.6, 1.5, 4, s0 * rng.range(1.3, 1.9)); skip(2.5); const a = ramp(s0, 0.13, 1.75); skip(0.1);
  { const keep = y; y += 1.6; hammer(a.x - s0 * 0.3, 1.75, 0.42); y = keep; } skip(1.9); ramp(-s0, 0.13, 1.75); skip(1.4); field(2); skip(0.7); trayRow(5, 2); skip(2.5); gate(rng.range(-1.6, 1.6), 0.85, { quota: Math.round(players * 0.133), ratio: 0.6, wait: 2 });
  // 3구간: 쌍둥이 물레방아
  skip(1.7); { const g = gates.at(-1).x; plank(g - 1.5, y - 0.75, g, y); plank(g, y, g + 1.5, y - 0.75); } skip(2.2); rotor(-2.3, 1.25, 3, rng.range(1.6, 2.2)); rotor(2.3, 1.25, 3, -rng.range(1.6, 2.2)); skip(2.2); field(3); skip(0.6); trayRow(6, 2); skip(2.4);
  gate(rng.range(-1.2, 1.2), 0.75, { quota: FINALISTS, ratio: 0.5, wait: 1.6 });
  // 파이널 드롭: 마지막 12명이 상자에 모였다가 한꺼번에 떨어진다
  skip(3.1); const fy = y; gates.push({ x: 0, half: HALF, y: fy, final: true, quota: Infinity });
  skip(1.5); field(3, { gap: 1.35 }); skip(0.3); { const c = rng.range(-0.8, 0.8); plank(c - 1.7, y - 0.6, c, y); plank(c, y, c + 1.7, y - 0.6); } skip(1.75); const g2 = 0.85; const fx = rng.range(-0.9, 0.9);
  plank(-HALF, y + 0.15 * (HALF + fx - g2), fx - g2, y); plank(fx + g2, y, HALF, y + 0.15 * (HALF - fx - g2)); skip(1.5); field(3, { gap: 1.3, reach: 3.2 }); skip(0.2); const h = rng.range(-0.8, 0.8); plank(-HALF, y + 0.16 * (HALF + h - 0.8), h - 0.8, y); plank(h + 0.8, y, HALF, y + 0.16 * (HALF - h - 0.8)); skip(1.5);
  const finishY = y; skip(1.6); plank(-2.6 + h, y, 2.6 + h, y, { podium: true }); plank(-2.6 + h, y, -2.6 + h, y + 0.7, { podium: true }); plank(2.6 + h, y, 2.6 + h, y + 0.7, { podium: true });
  return { planks, pegs, rotors, hammers, trays, gates, finishY, finalY: fy, goalX: h, bottom: y - 0.2, players };
}
