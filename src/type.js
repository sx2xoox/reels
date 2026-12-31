// 화면 글자. 한 벌의 서체·두 굵기·두 팀 색만 쓴다. 벽 인쇄(데칼)와 상단 점수표(HUD)를 SVG 로 조판한다.
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';

export const INK = '#26211d';
export const PAPER = '#f4eee4';
export const TEAM_HEX = ['#c9301f', '#2459b5'];
const B = 'Archivo NF Bold';
const M = 'Archivo NF Medium';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const text = (x, y, size, s, { fill = INK, font = B, anchor = 'start', track = 0, opacity = 1 } = {}) =>
  `<text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${fill}" fill-opacity="${opacity}" text-anchor="${anchor}" letter-spacing="${track * size}">${esc(s)}</text>`;
export const FONT = { B, M };

export function raster(root, w, h, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  const dir = path.join(root, 'assets', 'fonts');
  const r = new Resvg(svg, { font: { loadSystemFonts: false, fontFiles: ['ArchivoNF-Bold.ttf', 'ArchivoNF-Medium.ttf'].map((f) => path.join(dir, f)), defaultFontFamily: M } }).render();
  if (r.width !== w || r.height !== h) throw new Error('조판 크기 불일치');
  return r.pixels; // premultiplied RGBA
}

// 상단 점수표: 종이 라벨 하나. 앞서는 팀 쪽에만 가는 밑줄
export function hudCard(title, score, leader) {
  const X = 130;
  const Y = 212;
  const W = 820;
  const H = 104;
  const size = title.length > 22 ? 28 : 33;
  return `<rect x="${X}" y="${Y + 5}" width="${W}" height="${H}" rx="14" fill="#1c1410" fill-opacity="0.13"/>`
    + `<rect x="${X}" y="${Y}" width="${W}" height="${H}" rx="14" fill="${PAPER}"/>`
    + text(X + 34, Y + 67, 42, 'RED', { fill: TEAM_HEX[0], track: 0.02 })
    + text(X + 156, Y + 67, 42, score.RED, { fill: INK })
    + text(X + W - 34, Y + 67, 42, 'BLUE', { fill: TEAM_HEX[1], anchor: 'end', track: 0.02 })
    + text(X + W - 182, Y + 67, 42, score.BLUE, { fill: INK, anchor: 'end' })
    + text(X + W / 2, Y + 63, size, title, { font: M, anchor: 'middle' })
    + (leader === 0 ? `<rect x="${X + 34}" y="${Y + 82}" width="152" height="6" rx="3" fill="${TEAM_HEX[0]}"/>` : '')
    + (leader === 1 ? `<rect x="${X + W - 34 - 174}" y="${Y + 82}" width="174" height="6" rx="3" fill="${TEAM_HEX[1]}"/>` : '');
}
