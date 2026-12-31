// 프레임 k 하나를 그린다. 시각에서 모든 것을 다시 계산하므로 어느 프레임부터 그려도 같다
import * as THREE from 'three';
import { HALF, R } from '../src/course.js';
import { FPS } from '../src/director.js';
import { KIND, stateAt } from '../src/sim.js';
import { materialLabel } from '../src/characters.js';
import { createFigures, studioEnvironment } from './figures.js';
import { createFx } from './fx.js';
import { FONT, buildSet } from './set.js';

const W = 1080; const H = 1920; const q = new URLSearchParams(location.search); const SCALE = Number(q.get('scale') ?? 1); const INK = '#33251e'; const FOV = 24;
const ease = (u) => { const v = Math.max(0, Math.min(1, u)); return 1 - (1 - v) ** 3; };
async function start() {
  const [st, rec] = await Promise.all([fetch('/__bundle').then((r) => r.json()), fetch('/__rec').then((r) => r.arrayBuffer())]); const { course, cast, m, tl, plan, hook, champion } = st; const run = { ...st.run, rec: new Float32Array(rec) }; for (const k of ['out', 'finishAt']) run[k] = run[k].map((v) => v ?? Infinity); for (const g of run.gates) { g.open ??= Infinity; g.close ??= Infinity; }
  const text = cast.map((c) => c.name).join('') + hook.join(''); await Promise.all([500, 800].map((w) => document.fonts.load(`${w} 40px ${FONT}`, `${text}ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#.,`)));
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setSize(W * SCALE, H * SCALE, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.92;
  const out = document.getElementById('out'); out.width = W * SCALE; out.height = H * SCALE; const g = out.getContext('2d', { willReadFrequently: true }); const set = buildSet(course); const { scene } = set; scene.environment = studioEnvironment(renderer); scene.environmentIntensity = 0.42;
  const figs = createFigures(run.n, R); scene.add(figs.group); const fx = createFx(); scene.add(fx.group); const cam = new THREE.PerspectiveCamera(FOV, W / H, 5, 90);
  const hits = Array.from({ length: run.n }, () => []); for (const e of run.events) { const h = { t: e[0], kind: e[1], j: e[4], x: e[5], y: e[6], z: e[7] }; hits[e[2]].push(h); if (e[1] === KIND.BODY) hits[e[3]].push(h); }
  const strong = hits.map((l) => { const o = []; for (const h of l) if (h.j > 1.7 && (!o.length || h.t - o.at(-1).t > 0.3)) o.push(h); return o; });
  const lerpCam = (f) => plan.cam[Math.max(0, Math.min(plan.cam.length - 1, f))]; const isChamp = (i) => champion && cast[i].id === champion; const s = [0, 0, 0, 0]; const V = new THREE.Vector3();
  const txt = (str, x, y, size, { w = 800, c = INK, a = 'left', max = 0 } = {}) => { g.font = `${w} ${size}px ${FONT}`; if (max && g.measureText(str).width > max) g.font = `${w} ${(size * max) / g.measureText(str).width}px ${FONT}`; g.textAlign = a; g.textBaseline = 'alphabetic'; g.fillStyle = c; g.fillText(str, x, y); return g.measureText(str).width; };
  const card = (x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

  function race(f) {
    const v = f / FPS; const t = tl.table[f]; const [cx, cy, vw] = lerpCam(f); const vh = (vw * H) / W; const D = vh / 2 / Math.tan((FOV * Math.PI) / 360); cam.position.set(cx, cy + 3.4, D + 1); cam.lookAt(cx, cy, 0); cam.updateMatrixWorld(); set.light(0, cy); set.update(t, run); const list = []; fx.begin(); const near = [];
    for (let i = 0; i < run.n; i++) { stateAt(run, i, t, s); if (Math.abs(s[1] - cy) > vh / 2 + 3.5) continue; near.push(i); let sq = 0; const L = hits[i]; for (let k = L.length - 1; k >= 0; k--) { const age = t - L[k].t; if (age < 0) continue; if (age > 0.35) break; sq = Math.min(0.2, L[k].j * 0.035) * Math.exp(-age * 13) * Math.cos(age * 30); break; } list.push({ look: cast[i], x: s[0], y: s[1], z: s[2], tilt: s[3] * 0.6, yaw: ((i * 37) % 21) / 60 - 0.17, squash: sq, out: run.out[i] <= t, champion: isChamp(i) }); }
    figs.set(list); const lead = new Set(plan.top[f]); near.sort((a, b) => lead.has(b) - lead.has(a)); for (const i of near) { if (cast[i].fx === 'none') continue; if (cast[i].fx === 'dust' || cast[i].fx === 'ribbon') { stateAt(run, i, t, s); const y0 = s[1]; stateAt(run, i, Math.max(0, t - 0.15), s); if (Math.abs(y0 - s[1]) < 0.06) continue; } const recent = strong[i].filter((h) => h.t <= t && h.t > t - 1); fx.character(i, cast[i], st.colors[cast[i].color], (b) => { const o = [0, 0, 0, 0]; stateAt(run, i, b, o); return o; }, recent.slice(-2), t, R); }
    const since = v - tl.win; fx.burst('w', since * 0.8, course.goalX, course.finishY - 0.4, 0.6, 70, 7, 5); fx.end(); renderer.render(scene, cam); g.drawImage(renderer.domElement, 0, 0, W * SCALE, H * SCALE); g.save(); g.scale(SCALE, SCALE);
    // 이름표: 앞선 셋
    const tags = []; const ci = cast.findIndex((_, i) => isChamp(i)); const shown = v > 1.6 ? [...plan.top[f]] : []; if (ci >= 0 && run.out[ci] > t && !shown.includes(ci)) shown.push(ci); for (const i of shown) { stateAt(run, i, t, s); V.set(s[0], s[1] + R * (i === ci ? 2.7 : 1.9), s[2]).project(cam); const x = ((V.x + 1) / 2) * W; let y = ((1 - V.y) / 2) * H; if (y < 590 || y > 1880) continue; const first = v > 1.6 && i === plan.top[f][0]; const name = i === ci ? `Last winner · ${cast[i].name}` : cast[i].name; g.font = `800 28px ${FONT}`; const w = g.measureText(name).width + 32; const lx = Math.max(24 + w / 2, Math.min(W - 24 - w / 2, x)); for (let k = 0; k < 4; k++) for (const o of tags) if (Math.abs(o.x - lx) < (o.w + w) / 2 + 6 && Math.abs(o.y - y) < 50) y = o.y - 50; tags.push({ x: lx, y, w }); card(lx - w / 2, y - 56, w, 44, 22, first ? INK : i === ci ? '#e3b655' : 'rgba(250,243,230,.94)'); txt(name, lx, y - 24, 28, { a: 'center', c: first ? '#fbf4e6' : INK }); }
    hud(f, v, t); g.restore();
  }
  function hud(f, v, t) {
    const gr = g.createLinearGradient(0, 0, 0, 580); gr.addColorStop(0, 'rgba(244,234,214,.97)'); gr.addColorStop(0.76, 'rgba(244,234,214,.92)'); gr.addColorStop(1, 'rgba(244,234,214,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, 580);
    txt(hook[0], 72, 266, 62, { max: 930 }); txt(hook[1], 72, 326, 36, { w: 500, c: '#6b5344', max: 900 });
    const n = plan.alive[f]; const a = txt(String(n), 72, 420, 54); txt('left', 72 + a + 12, 420, 30, { w: 500, c: '#6b5344' }); if (v > 1.6) plan.top[f].forEach((i, k) => { const x = 330 + k * 222; txt(String(k + 1), x, 416, 28, { w: 500, c: '#8a6c55' }); txt(cast[i].name, x + 24, 416, 28, { max: 180 }); });
  }
  function podium(f) {
    const v = f / FPS - tl.podium; const P = set.podium; const k = 1.02 - 0.04 * ease(v / 3); const D = 30.5 * k; cam.position.set(0, P.y + 5.4, D); cam.lookAt(0, P.y + 2.0, 0); cam.updateMatrixWorld(); set.light(0, P.y + 4); const list = []; const size = 2.95;
    run.finish.slice(0, 3).forEach((i, r) => { const [x, h] = P.steps[r]; const u = v - 0.12 - (2 - r) * 0.2; if (u < 0) return; const land = 0.26; const drop = u < land ? 3 * (1 - (u / land) ** 2) : 0; const e = u - land; const sq = e > 0 ? 0.2 * Math.exp(-e * 8) * Math.cos(e * 22) : -0.05; const hop = r === 0 && e > 0.7 ? Math.abs(Math.sin((e - 0.7) * 4.6)) * 0.22 : 0; const rr = size * (r ? 0.86 : 1); list.push({ look: cast[i], x, y: P.y + h + R * rr * 0.95 + drop + hop, z: 0.2, yaw: -x * 0.05, pitch: 0.02, squash: sq, scale: rr, champion: r === 0 }); });
    figs.set(list); fx.begin(); fx.burst('l', v - 0.75, -3.6, P.y + 2.6, 0.6, 90, 9, 11); fx.burst('r', v - 0.75, 3.6, P.y + 2.6, 0.6, 90, 9, 12); fx.end(); renderer.render(scene, cam); g.drawImage(renderer.domElement, 0, 0, W * SCALE, H * SCALE); g.save(); g.scale(SCALE, SCALE);
    const w = cast[run.finish[0]]; g.globalAlpha = ease((v - 0.35) / 0.3); txt('WINNER', W / 2, 372, 128, { a: 'center' }); txt(w.name, W / 2, 478, 78, { a: 'center', max: 900 }); g.font = `500 36px ${FONT}`; const tag = materialLabel(w.material); const tw = g.measureText(tag).width + 56; card(W / 2 - tw / 2, 512, tw, 62, 31, INK); txt(tag, W / 2, 555, 36, { w: 500, a: 'center', c: '#fbf4e6' }); if (st.streak > 1) txt(`${st.streak} wins in a row`, W / 2, 630, 34, { w: 500, a: 'center', c: '#6b5344' });
    const by = 1412; ['1st', '2nd', '3rd'].forEach((lab, r) => { const c = cast[run.finish[r]]; const y = by + r * 92; txt(lab, 150, y, 40, { w: 500, c: '#7a5f4c' }); txt(c.name, 262, y, 46, { max: 380 }); txt(materialLabel(c.material), 930, y, 34, { w: 500, a: 'right', c: '#6b5344', max: 260 }); if (r < 2) { g.fillStyle = 'rgba(90,65,50,.22)'; g.fillRect(150, y + 30, 780, 2); } }); g.restore();
  }
  const draw = (f) => (f < plan.cam.length ? race(f) : podium(f));
  window.__frame = async (f) => { draw(f); const im = g.getImageData(0, 0, out.width, out.height); await fetch('/__frame', { method: 'POST', body: im.data }); }; window.__still = (f, type = 'image/png') => { draw(f); return out.toDataURL(type, 0.93); }; window.__winnerBox = [200, 270, 680, 110]; window.__ready = true;
  if (q.has('play')) { const t0 = performance.now(); const loop = () => { draw(Math.floor((performance.now() - t0) / 1000 * FPS) % tl.frames); requestAnimationFrame(loop); }; loop(); }
}
start().catch((e) => { window.__error = String(e?.stack ?? e); });
