// 법칙 목록. 새 법칙은 파일을 하나 만들고 여기에 등록한 뒤 data/catalog.json 에 추가한다.
import bounceCascade from './bounce-cascade.js';
import brachistochrone from './brachistochrone.js';
import chaos from './chaos.js';
import collisionPi from './collision-pi.js';
import energyTransfer from './energy-transfer.js';
import galtonBoard from './galton-board.js';
import lissajous from './lissajous.js';
import lorenz from './lorenz.js';
import magnus from './magnus.js';
import pendulumWave from './pendulum-wave.js';
import synchronization from './synchronization.js';
import threeBody from './three-body.js';

const all = [brachistochrone, pendulumWave, chaos, galtonBoard, threeBody, lissajous, synchronization, magnus, collisionPi, bounceCascade, lorenz, energyTransfer];
export const LAWS = Object.fromEntries(all.map((l) => [l.id, l]));
export function getLaw(id) { if (!Object.hasOwn(LAWS, id)) throw new Error(`없는 법칙: ${id} (가능: ${Object.keys(LAWS).join(', ')})`); return LAWS[id]; }
