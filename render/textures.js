// 모든 질감은 코드로 그린다 (사진·AI 이미지 없음)
import * as THREE from 'three';
const h = (x, y, s) => { let a = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); a = Math.imul(a ^ (a >>> 13), 1274126177); return ((a ^ (a >>> 16)) >>> 0) / 4294967296; };
// px, py 칸마다 반복되는 값 노이즈 (타일 이음매가 없다)
function noise(x, y, s, px, py) { const i = Math.floor(x); const j = Math.floor(y); let u = x - i; let v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const w = (a, p) => ((a % p) + p) % p; const g = (a, b) => h(w(a, px), w(b, py), s); return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v; }
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function paint(size, f, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); const im = g.createImageData(size, size); let o = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const p = f(x / size, y / size); im.data[o++] = p[0]; im.data[o++] = p[1]; im.data[o++] = p[2]; im.data[o++] = 255; }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const clamp = (v) => Math.max(0, Math.min(1, v));
// 결은 u 방향으로 흐른다
export function wood(light, dark, seed, rings = 9, size = 512) {
  const a = hex(light); const b = hex(dark);
  return paint(size, (u, v) => { const w = noise(u * 3, v * 4, seed, 3, 4) * 0.9 + noise(u * 7, v * 14, seed + 1, 7, 14) * 0.2; const r = v * rings + w * 1.7; const f = r - Math.floor(r); const ring = f < 0.8 ? f / 0.8 : (1 - f) / 0.2; const fib = noise(u * 10, v * 170, seed + 2, 10, 170) * 0.6 + noise(u * 22, v * 300, seed + 3, 22, 300) * 0.4; const pore = noise(u * 26, v * 210, seed + 4, 26, 210) > 0.83 ? 0.16 : 0; return mix(a, b, clamp(ring ** 2 * 0.42 + (fib - 0.5) * 0.5 + 0.16 + pore)); });
}
export const plaster = () => paint(1024, (u, v) => { const n = noise(u * 5, v * 5, 1, 5, 5) * 0.45 + noise(u * 17, v * 17, 2, 17, 17) * 0.25 + noise(u * 90, v * 90, 3, 90, 90) * 0.16 + noise(u * 300, v * 300, 4, 300, 300) * 0.14; return mix([226, 217, 202], [247, 241, 229], n); });
export const plasterBump = () => paint(512, (u, v) => { const n = noise(u * 9, v * 9, 5, 9, 9) * 0.5 + noise(u * 40, v * 40, 6, 40, 40) * 0.3 + noise(u * 170, v * 170, 7, 170, 170) * 0.2; return [n * 255, n * 255, n * 255]; }, false);
export const marble = () => paint(256, (u, v) => { const w = noise(u * 3, v * 3, 11, 3, 3) * 2.2 + noise(u * 8, v * 8, 12, 8, 8) * 0.7; const k = Math.abs(Math.sin((u + v) * Math.PI * 2 + w * 3.1)); const vein = Math.exp(-k * 9) * 0.85 + Math.exp(-Math.abs(Math.sin((u - v) * Math.PI * 2 + w * 4)) * 22) * 0.4; return mix([255, 253, 248], [120, 112, 108], clamp(vein + (noise(u * 6, v * 6, 13, 6, 6) - 0.5) * 0.15)); });
export const cork = () => paint(256, (u, v) => { const g = noise(u * 34, v * 34, 21, 34, 34); const d = noise(u * 60, v * 60, 22, 60, 60); return mix(mix([226, 180, 126], [176, 122, 74], g), [92, 56, 34], d > 0.8 ? 0.85 : d < 0.12 ? 0.5 : 0); });
export const brushed = () => paint(256, (u, v) => { const n = noise(u * 5, v * 128, 31, 5, 128) * 0.6 + noise(u * 9, v * 250, 32, 9, 250) * 0.4; const c = 190 + n * 65; return [c, c, c]; });
export const speckle = () => paint(256, (u, v) => { const n = noise(u * 110, v * 110, 41, 110, 110); const c = 250 - noise(u * 12, v * 12, 42, 12, 12) * 8 - (n > 0.9 ? 46 : 0); return [c, c, c]; });
