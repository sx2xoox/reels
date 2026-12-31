// 캐릭터 모형. 영상 렌더러와 참가 페이지 미리보기가 같은 코드를 쓴다
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS, FACES, MATERIALS, TOPS } from '../src/characters.js';
import * as T from './textures.js';

const HEX = Object.fromEntries(COLORS.map((c) => [c.id, c.hex])); const INK = '#2c211b'; const PALE = '#f5ecda'; const POW = { wood: 5.5 }; const SIZE = { wood: 0.88 };
const surf = (x, y, z, p) => { const l = (Math.abs(x) ** p + Math.abs(y) ** p + Math.abs(z) ** p) ** (1 / p); return [x / l, y / l, z / l]; };
function body(p, k) { const g = new THREE.SphereGeometry(1, 26, 18); const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const [x, y, z] = surf(a.getX(i), a.getY(i), a.getZ(i), p); a.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; }
function facePatch(p, k) { const g = new THREE.PlaneGeometry(2, 2, 10, 10); const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const [x, y, z] = surf(a.getX(i) * 0.72, a.getY(i) * 0.72, 1, p); a.setXYZ(i, x * k * 1.015, y * k * 1.015, z * k * 1.015); } g.computeVertexNormals(); return g; }
// 표정 9종(마지막은 탈락) × 밝은 잉크/어두운 잉크
export function drawFace(g, id, ink, s) {
  g.save(); g.scale(s / 100, s / 100); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; const hi = ink === INK ? '#fffaf0' : '#4a3a30';
  const eye = (x, y = 44, r = 9) => { g.beginPath(); g.ellipse(x, y, r, r * 1.18, 0, 0, 7); g.fill(); g.save(); g.fillStyle = hi; g.beginPath(); g.arc(x + r * 0.3, y - r * 0.42, r * 0.34, 0, 7); g.fill(); g.restore(); }; const arc = (x, y, r, a, b) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); }; const line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }; const P = Math.PI;
  const cheeks = () => { g.save(); g.globalAlpha = 0.5; g.fillStyle = '#e0796a'; for (const x of [17, 83]) { g.beginPath(); g.ellipse(x, 60, 8, 5, 0, 0, 7); g.fill(); } g.restore(); };
  if (id === 'smile') { eye(31); eye(69); arc(50, 56, 11, 0.15 * P, 0.85 * P); } else if (id === 'happy') { arc(31, 48, 10, 1.1 * P, 1.9 * P); arc(69, 48, 10, 1.1 * P, 1.9 * P); g.beginPath(); g.arc(50, 58, 13, 0, P); g.closePath(); g.fill(); }
  else if (id === 'wink') { eye(31); line(59, 46, 79, 42); arc(50, 56, 11, 0.1 * P, 0.8 * P); } else if (id === 'sleepy') { line(22, 47, 40, 47); line(60, 47, 78, 47); g.beginPath(); g.ellipse(50, 66, 5, 6, 0, 0, 7); g.fill(); }
  else if (id === 'wow') { eye(29, 42, 11); eye(71, 42, 11); g.beginPath(); g.ellipse(50, 68, 8, 11, 0, 0, 7); g.fill(); } else if (id === 'grumpy') { eye(32, 49, 8); eye(68, 49, 8); line(20, 32, 42, 39); line(80, 32, 58, 39); arc(50, 75, 10, 1.15 * P, 1.85 * P); }
  else if (id === 'cool') { eye(33, 47, 8); eye(71, 47, 8); line(22, 36, 44, 36); line(60, 36, 82, 36); line(42, 67, 62, 63); } else if (id === 'shy') { eye(33, 46, 8); eye(67, 46, 8); cheeks(); arc(45, 64, 5, 0, P); arc(55, 64, 5, 0, P); }
  else { line(24, 40, 38, 52); line(38, 40, 24, 52); line(62, 40, 76, 52); line(76, 40, 62, 52); arc(50, 74, 9, 1.15 * P, 1.85 * P); } g.restore();
}
function faceAtlas() { const s = 192; const c = document.createElement('canvas'); c.width = s * 9; c.height = s * 2; const g = c.getContext('2d'); [...FACES, 'out'].forEach((f, i) => [INK, PALE].forEach((ink, j) => { g.save(); g.translate(i * s, j * s); drawFace(g, f, ink, s); g.restore(); })); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const tint = (g, hex) => { const c = new THREE.Color(hex); const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const crownGeo = (hex, r, hh, n = 5) => { const parts = [tint(at(new THREE.CylinderGeometry(r, r * 0.94, hh * 0.5, 20, 1), 0, 0.95 + hh * 0.2, 0), hex)]; for (let i = 0; i < n; i++) { const a = ((i + 0.25) * 2 * Math.PI) / n; parts.push(tint(at(new THREE.ConeGeometry(r * 0.5, hh * 0.85, 4), Math.sin(a) * r * 0.8, 0.95 + hh * 0.75, Math.cos(a) * r * 0.8), hex), tint(at(new THREE.SphereGeometry(r * 0.13, 8, 6), Math.sin(a) * r * 0.8, 0.95 + hh * 1.2, Math.cos(a) * r * 0.8), hex)); } return mergeGeometries(parts); };
const TOP_GEO = {
  crown: () => crownGeo('#dfae3f', 0.52, 0.42),
  glasses: () => mergeGeometries([-0.38, 0.38].map((x) => tint(at(new THREE.TorusGeometry(0.29, 0.055, 8, 22), x, 0.13, 1.0), '#33261f')).concat([tint(at(new THREE.BoxGeometry(0.2, 0.06, 0.06), 0, 0.17, 1.04), '#33261f'), ...[-1, 1].map((s) => tint(at(new THREE.BoxGeometry(0.05, 0.06, 0.9), s * 0.8, 0.17, 0.6, 0, s * 0.35, 0), '#33261f'))])),
  ribbon: () => mergeGeometries([-1, 1].map((s) => tint(at(new THREE.ConeGeometry(0.3, 0.52, 12).scale(1, 1, 0.5), s * 0.29, 1.08, 0.15, 0, 0, s * 1.57), '#b9473c')).concat([tint(at(new THREE.SphereGeometry(0.15, 10, 8), 0, 1.08, 0.2), '#8f3029')])),
  helmet: () => mergeGeometries([tint(at(new THREE.SphereGeometry(1.06, 24, 10, 0, 6.2832, 0, 1.12), 0, 0.06, -0.04), '#ece2cc'), tint(at(new THREE.TorusGeometry(0.965, 0.06, 8, 30), 0, 0.51, -0.04, 1.5708), '#c4643f'), tint(at(new THREE.BoxGeometry(0.2, 0.08, 1.5), 0, 1.09, -0.04), '#c4643f')]),
  sprout: () => mergeGeometries([tint(at(new THREE.CylinderGeometry(0.045, 0.06, 0.42, 8), 0, 1.12, 0), '#5d7a3a'), ...[-1, 1].map((s) => tint(at(new THREE.SphereGeometry(0.27, 12, 8).scale(1, 0.32, 0.62), s * 0.25, 1.38, 0, 0, 0, s * 0.45), '#7f9d4e'))]),
  beanie: () => mergeGeometries([tint(at(new THREE.SphereGeometry(0.95, 24, 10, 0, 6.2832, 0, 1.25), 0, 0.2, -0.05), '#3f689b'), tint(at(new THREE.TorusGeometry(0.88, 0.12, 10, 30), 0, 0.52, -0.05, 1.5708), '#e9dfc9'), tint(at(new THREE.SphereGeometry(0.2, 12, 10), 0, 1.24, -0.05), '#e9dfc9')]),
};
const base = { ceramic: (c) => c, enamel: (c) => c, wood: (c) => c.lerp(new THREE.Color('#f0d3a4'), 0.35).multiplyScalar(1.25), glass: (c) => c.lerp(new THREE.Color('#ffffff'), 0.38), brass: (c) => c.set('#eec06a'), marble: (c) => c.lerp(new THREE.Color('#fffaf2'), 0.62), cork: (c) => c.set('#ffffff'), obsidian: (c) => c.set('#201d21') };
const BAND = new Set(['brass', 'marble', 'cork', 'obsidian']); // 제 색이 뚜렷한 재질은 고른 색을 허리띠로 보여준다
function materials() {
  const S = (o) => new THREE.MeshStandardMaterial(o); const woodMap = T.wood('#ffffff', '#b98a5a', 50, 5, 256);
  const glass = S({ roughness: 0.32, transparent: true, opacity: 0.62, envMapIntensity: 1.3 }); glass.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.0); outgoingLight += vec3(0.42) * rim; diffuseColor.a = clamp(diffuseColor.a + rim * 0.5, 0.0, 0.97);\n#include <opaque_fragment>'); };
  return { ceramic: S({ roughness: 0.82, map: T.speckle() }), enamel: S({ roughness: 0.16, envMapIntensity: 1.25 }), wood: S({ roughness: 0.62, map: woodMap }), glass, brass: S({ roughness: 0.34, metalness: 0.42, map: T.brushed(), envMapIntensity: 2.6 }), marble: S({ roughness: 0.28, map: T.marble() }), cork: S({ roughness: 0.95, map: T.cork() }), obsidian: S({ roughness: 0.44, envMapIntensity: 1.1 }) };
}
export function createFigures(max, radius = 1) {
  const group = new THREE.Group(); const mats = materials(); const inst = (g, m, colored) => { const q = new THREE.InstancedMesh(g, m, max); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; q.count = 0; if (colored) q.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); group.add(q); return q; };
  const geo = { blob: body(2.7, 1), block: body(POW.wood, SIZE.wood) }; const bodies = Object.fromEntries(MATERIALS.map(({ id }) => [id, inst(id === 'wood' ? geo.block : geo.blob, mats[id], true)])); bodies.glass.renderOrder = 1;
  const topMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }); const tops = Object.fromEntries(TOPS.slice(1).map((id) => [id, inst(TOP_GEO[id](), topMat)])); const champ = inst(crownGeo('#e2b050', 0.72, 0.72, 6), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.4, envMapIntensity: 2.2 }));
  const band = inst(at(new THREE.TorusGeometry(0.985, 0.075, 8, 40), 0, -0.66, 0, 1.5708).scale(0.9, 1, 0.9), new THREE.MeshStandardMaterial({ roughness: 0.6 }), true);
  const faceMat = new THREE.MeshStandardMaterial({ map: faceAtlas(), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }); faceMat.onBeforeCompile = (s) => { s.vertexShader = `attribute vec2 cell;\n${s.vertexShader}`.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = (uv + cell) / vec2(9.0, 2.0);'); };
  const faces = [facePatch(2.7, 1), facePatch(POW.wood, SIZE.wood)].map((g) => { g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2)); const q = inst(g, faceMat); q.castShadow = false; q.renderOrder = 2; return q; });
  const M = new THREE.Matrix4(); const Q = new THREE.Quaternion(); const E = new THREE.Euler(); const P = new THREE.Vector3(); const S = new THREE.Vector3(); const C = new THREE.Color(); const all = [...Object.values(bodies), ...Object.values(tops), ...faces, champ, band];
  const push = (q, color) => { const i = q.count++; q.setMatrixAt(i, M); if (color) q.setColorAt(i, color); return i; };
  // list: { look, x, y, z, tilt, yaw, pitch, squash, scale, out, champion }
  function set(list) {
    for (const q of all) q.count = 0;
    for (const f of list) {
      const { look } = f; const s = radius * (f.scale ?? 1); const k = f.squash ?? 0; P.set(f.x, f.y - k * s, f.z); S.set(s * (1 + k * 0.5), s * (1 - k), s * (1 + k * 0.5)); Q.setFromEuler(E.set(f.pitch ?? -0.12, f.yaw ?? 0, f.tilt ?? 0)); M.compose(P, Q, S);
      base[look.material](C.set(HEX[look.color])); const dark = C.r * 0.3 + C.g * 0.59 + C.b * 0.11 < 0.1 && look.material !== 'cork'; if (f.out) C.multiplyScalar(0.72); push(bodies[look.material], C); if (BAND.has(look.material)) push(band, C.set(HEX[look.color]));
      const q = faces[look.material === 'wood' ? 1 : 0]; const i = push(q); q.geometry.attributes.cell.setXY(i, f.out ? 8 : FACES.indexOf(look.face), dark ? 0 : 1);
      if (f.champion) { push(champ); if (look.top === 'glasses') push(tops.glasses); } else if (look.top !== 'none') push(tops[look.top]);
    }
    for (const q of all) { q.visible = q.count > 0; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; } for (const q of faces) q.geometry.attributes.cell.needsUpdate = true;
  }
  return { group, set };
}
// 스튜디오 반사광: 왼쪽 위 큰 창, 오른쪽 약한 반사판, 따뜻한 바닥
export function studioEnvironment(renderer) {
  const s = new THREE.Scene(); const box = (hex, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8c5a6').multiplyScalar(0.62), side: THREE.BackSide }))); box('#fff1da', 7, 7, 7, -8, 9, 9); box('#f3e6d2', 1.6, 5, 12, 12, 2, 5); box('#a87b50', 0.7, 24, 24, 0, -10, 0);
  const p = new THREE.PMREMGenerator(renderer); const t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
}
