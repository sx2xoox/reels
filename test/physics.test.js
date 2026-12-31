// 화면에 나오는 결과가 진짜 물리인지: 이론값·보존량·주기성과 비교한다
import assert from 'node:assert/strict';
import test from 'node:test';
import { chaos, energy, fastest, FPS, pendulumWave, SUB } from '../physics/laws.js';

test('최단 시간 곡선: 사이클로이드가 이론값대로 1등, 가장 짧은 직선이 꼴찌', () => {
  const f = fastest();
  const [line, cyc, deep] = f.times;
  assert.ok(Math.abs(cyc - f.theory) < 0.002, `${cyc} vs ${f.theory}`);
  assert.ok(cyc < deep && deep < line);
  assert.ok(f.lengths[0] < f.lengths[1] && f.lengths[1] < f.lengths[2]);
  for (let t = 0; t < f.duration; t += 1 / FPS) for (const b of f.frame(t).balls) assert.ok(b.every(Number.isFinite) && Math.abs(b[0]) < 4.8);
});
test('진자 파동: 절반에서 두 색으로 갈라지고, 끝 프레임이 첫 프레임으로 이어진다', () => {
  const w = pendulumWave();
  const n = w.duration * FPS * SUB;
  w.hist.forEach((h, k) => {
    assert.ok(Math.abs(h[n] - h[0]) < 1e-6);
    assert.ok(Math.abs(h[n / 2] - (k % 2 ? -1 : 1) * h[0]) < 1e-4);
  });
});
test('카오스: 에너지가 보존되고, 0.01도 차이가 7초쯤 뒤 눈에 보인다', () => {
  const c = chaos();
  for (const r of c.runs) for (const s of r) assert.ok(Math.abs(energy(s) - energy(r[0])) < 1e-6);
  assert.ok(Math.abs(c.runs[1][0][0] - c.runs[0][0][0] - (0.01 * Math.PI) / 180) < 1e-12);
  assert.ok(c.split > 6 && c.split < 12);
});
