#!/usr/bin/env node
// 참가 페이지를 정적 파일 dist/ 로 묶는다. 아무 정적 호스팅에나 그대로 올리면 된다 (서버·비밀값 없음)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const D = path.join(ROOT, 'dist'); const cp = (a, b) => { fs.mkdirSync(path.dirname(path.join(D, b)), { recursive: true }); fs.copyFileSync(path.join(ROOT, a), path.join(D, b)); };
fs.rmSync(D, { recursive: true, force: true }); for (const f of ['src/characters.js', 'src/names.js', 'src/rng.js', 'render/figures.js', 'render/fx.js', 'render/textures.js', 'site/app.js']) cp(f, f); for (const f of ['build/three.module.js', 'build/three.core.js', 'examples/jsm/utils/BufferGeometryUtils.js', 'LICENSE']) cp(`node_modules/three/${f}`, `vendor/three/${f}`);
const F = 'node_modules/@fontsource/noto-sans-kr'; for (const w of [500, 800]) { const css = fs.readFileSync(path.join(ROOT, F, `${w}.css`), 'utf8').replace(/, url\([^)]*\.woff\) format\('woff'\)/g, ''); fs.mkdirSync(path.join(D, 'vendor/font/files'), { recursive: true }); fs.writeFileSync(path.join(D, `vendor/font/${w}.css`), css); for (const [, f] of css.matchAll(/url\(\.\/(files\/[^)]+)\)/g)) cp(`${F}/${f}`, `vendor/font/${f}`); } cp(`${F}/LICENSE`, 'vendor/font/LICENSE');
fs.writeFileSync(path.join(D, 'index.html'), fs.readFileSync(path.join(ROOT, 'site/index.html'), 'utf8').replaceAll('/node_modules/@fontsource/noto-sans-kr/', './vendor/font/').replaceAll('/node_modules/three/', './vendor/three/').replace('./app.js', './site/app.js')); console.log('dist/ 완성');
