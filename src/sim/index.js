// 수치 적분 코어. 화면의 모든 움직임은 여기서 나온 값 그대로다.
export class SimulationError extends Error {}

// 발산 감지: 하나라도 NaN·무한대이거나 말이 안 되게 크면 즉시 실패시켜, 깨진 영상이 만들어지지 않게 한다
export function guard(state, label = 'sim', limit = 1e6) {
  for (let i = 0; i < state.length; i++) if (!(Math.abs(state[i]) <= limit)) throw new SimulationError(`${label}: 시뮬레이션 발산 (값 ${i} = ${state[i]})`);
  return state;
}

// 4차 룬게-쿠타. f(state) -> 도함수
export function rk4(f, s, h) {
  const n = s.length;
  const at = (k, c) => { const o = new Array(n); for (let i = 0; i < n; i++) o[i] = s[i] + k[i] * c; return o; };
  const a = f(s); const b = f(at(a, h / 2)); const c = f(at(b, h / 2)); const d = f(at(c, h));
  const o = new Array(n);
  for (let i = 0; i < n; i++) o[i] = s[i] + (h / 6) * (a[i] + 2 * b[i] + 2 * c[i] + d[i]);
  return o;
}

// 속도 -> 위치 순서의 심플렉틱 오일러. 충돌·접촉처럼 매 스텝 충격량이 들어가는 계에 쓴다
export function symplecticEuler(x, v, accel, h) {
  for (let i = 0; i < x.length; i++) { v[i] += accel(i) * h; x[i] += v[i] * h; }
}

// 속도 베를레. 정해진 길 위를 구르는 공처럼 힘이 위치에만 달린 계에 쓴다
export function verlet(x, v, accel, h) {
  const vm = v + (accel(x) * h) / 2; const nx = x + vm * h;
  return [nx, vm + (accel(nx) * h) / 2];
}

// dt 를 sub 번 쪼개 적분하며 dt 간격으로 기록한다
export function record(f, s0, { dt, steps, sub = 1, label, limit }) {
  const out = [s0]; let s = s0;
  for (let i = 0; i < steps; i++) { for (let j = 0; j < sub; j++) s = rk4(f, s, dt / sub); guard(s, label, limit); out.push(s); }
  return out;
}
// 보존량이 처음 값에서 벗어난 최대 비율
export const drift = (values, scale = Math.abs(values[0]) || 1) => Math.max(...[...values].map((v) => Math.abs(v - values[0]))) / scale;
