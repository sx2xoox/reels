#!/usr/bin/env node
// 참가 페이지 미리보기 서버
import { serve } from '../src/render.js';
const s = await serve({ port: Number(process.env.PORT ?? 8080) }); const { port } = s.address(); console.log(`참가 페이지: http://localhost:${port}/site/   빌드 결과: http://localhost:${port}/dist/`);
