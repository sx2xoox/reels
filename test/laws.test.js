import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { FPS } from '../src/laws/common.js';
import { getLaw, LAWS } from '../src/laws/index.js';
import { buildTracks } from '../src/render/scene.js';
import { cycloid } from '../src/laws/brachistochrone.js';

const catalog = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url)));
test('카탈로그와 법칙 모듈이 1:1 이고 12종 이상', () => {
  assert.ok(Object.keys(LAWS).length >= 12);
  assert.deepEqual(catalog.order.map((c) => c.law_id).sort(), Object.keys(LAWS).sort());
  assert.throws(() => getLaw('constructor'));
});
for (const law of Object.values(LAWS)) {
  test(`${law.id}: 물리 검증·재현·장면`, () => {
    for (const k of ['title', 'hook', 'reveal', 'duration', 'captionTemplate', 'simulate', 'verify', 'buildScene']) assert.ok(law[k], k);
    let first;
    for (const seed of [1, 20260101, 0xffffffff]) {
      const sim = law.simulate(seed); for (const c of law.verify(sim)) assert.ok(c.ok, `시드 ${seed} ${c.name}: ${c.detail}`);
      assert.ok(sim.duration >= 12 && sim.duration <= 45, `길이 ${sim.duration}`); assert.ok(sim.duration >= law.duration[0] - 1e-9 && sim.duration <= law.duration[1] + 1e-9, `선언한 길이 범위 밖 ${sim.duration}`);
      assert.ok(Math.abs(sim.duration * FPS - Math.round(sim.duration * FPS)) < 1e-6, '프레임 단위 길이'); assert.ok(sim.revealAt < sim.duration - 0.7, '결과 문구를 읽을 시간'); assert.ok(sim.coverAt >= 0 && sim.coverAt < sim.duration);
      first ??= sim;
    }
    const a = buildTracks(first, law.buildScene(first)); const again = law.simulate(1); const b = buildTracks(again, law.buildScene(again)); // NaN 이 있으면 여기서 던진다
    assert.ok(Buffer.from(a.data.buffer).equals(Buffer.from(b.data.buffer)), '같은 시드는 비트 단위로 같다');
  });
}
test('사이클로이드는 같은 양 끝을 잇는 직선보다 빠르다', () => {
  const c = cycloid(7, 1.5); const line = Math.sqrt((2 * (49 + 2.25)) / 1.5);
  assert.ok(c.end * Math.sqrt(c.r) < line); assert.ok(Math.abs(c.points.at(-1)[0] - 7) < 1e-6);
});
