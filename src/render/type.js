// 화면 글자: 한 벌의 서체, 두 굵기. 월넛 위에서 읽히는 아이보리로 쓴다.
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

export const IVORY = '#f3e9d4';
const B = 'Reel Sans Bold';
const M = 'Reel Sans Medium';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const text = (x, y, size, s, { fill = IVORY, font = B, anchor = 'start', track = 0, opacity = 1 } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${fill}" fill-opacity="${opacity}" text-anchor="${anchor}" letter-spacing="${track * size}">${esc(s)}</text>`;
export const FONT = { B, M };

export function raster(root, w, h, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  const dir = path.join(root, 'assets', 'fonts');
  const r = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: ['ReelSans-Bold.ttf', 'ReelSans-Medium.ttf'].map((f) => path.join(dir, f)), defaultFontFamily: M } }).render();
  if (r.width !== w || r.height !== h) throw new Error('조판 크기 불일치');
  return r.pixels; // premultiplied RGBA
}
