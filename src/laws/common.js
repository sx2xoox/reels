// 법칙 모듈이 함께 쓰는 화면 규격과 도우미. 좌표: x 오른쪽, y 위, z 벽에서 앞쪽 (화면 9.6 x 17.07 유닛)
export const FPS = 30;
export const SUB = 6; // 모션블러용 프레임당 하위 구간
export const RATE = FPS * SUB;
export const DT = 1 / RATE;
export const VIEW = { w: 9.6, h: 9.6 * (1920 / 1080), lift: 5, D: 30, zp: 1 };
export const RED = 0; export const BLUE = 1; export const OCHRE = 2; export const GREEN = 3; export const DARK = 4;
export const COLOR_NAME = ['Red', 'Blue', 'Yellow', 'Green', 'Black'];
export const CORD = 0; export const BRASS = 1; export const WOOD = 2; export const painted = (c) => 10 + c;
export const DEG = Math.PI / 180;

export const shuffled = (rng, list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const pick = (rng, list) => list[Math.floor(rng.next() * list.length)];
export const lerp = (a, b, t) => a + (b - a) * t;
export const frames = (sec) => Math.round(sec * FPS) / FPS;

// 카메라에 (x,y,z) 와 같은 화면 위치로 보이는 벽(z=0) 위의 점. 자취가 공과 겹쳐 보이게 한다
export const onWall = (x, y, z) => { const oz = VIEW.zp + VIEW.D; const q = oz / (oz - z); return [x * q, VIEW.lift + (y - VIEW.lift) * q]; };
// 자취: 표본점 사이를 잇는 획 목록 [시각, x0, y0, x1, y1, 굵기, 색]
export function trail(at, t0, t1, z, width, color, step = 1) {
  const out = []; const a = Math.round(t0 * RATE); const b = Math.round(t1 * RATE);
  for (let i = a; i + step <= b; i += step) { const p = at(i / RATE); const q = at((i + step) / RATE); if (p && q) out.push([(i + step) / RATE, ...onWall(p[0], p[1], z), ...onWall(q[0], q[1], z), width, color]); }
  return out;
}
export const byTime = (...lists) => lists.flat().sort((a, b) => a[0] - b[0]);
// 기록(RATE 간격)에서 t 초의 값. 범위 밖은 양 끝 값
export const sample = (hist, t) => hist[Math.max(0, Math.min(hist.length - 1, Math.round(t * RATE)))];

// 조건에 맞는 초기조건이 나올 때까지 같은 시드의 난수열로 다시 뽑는다. 고르는 것은 출발 조건뿐이고 궤적은 손대지 않는다
export function search(attempt, limit = 400) {
  for (let i = 0; i < limit; i++) { const r = attempt(i); if (r) return r; }
  throw new Error('조건에 맞는 초기조건을 찾지 못했어요');
}
export const check = (name, ok, detail = '') => ({ name, ok: !!ok, detail: String(detail) });
export const energyCheck = (value, tol) => check('에너지 보존', value <= tol, `최대 오차 ${value.toExponential(1)} (허용 ${tol})`);
