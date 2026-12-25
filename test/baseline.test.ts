import { expect, it } from 'vitest';
import { aimBot, playGame, randomBot, randomPick, skilledBot } from '../src/sim/bots.ts';
import { createWorld } from '../src/sim/world.ts';

/**
 * 彗星在一般模式的對照：改成經驗值升級後重新錄製（撿碎片升級、碎片變多、自動玩家會去撿）。場地、種子、時間、分數、擊殺、波次、最高連擊、選過的卡。
 * 數字變了代表規則或手感變了；若是故意的，重錄並在提交訊息說明。
 */
const BASELINE: [number, number, number, number, number, number, number, number, string][] = [
  [1280,720,1,153.0666666666918,169685,255,7,141,"cannon mine ricochet cannon tail seek scatter"],
  [1280,720,2,124.05833333337813,62595,112,5,63,"ram trail brake cannon"],
  [1280,720,3,114.98333333337091,39970,92,5,32,"ram trail trail mine mine"],
  [1280,720,4,47.433333333331284,6835,29,3,12,"ram ram"],
  [1280,720,5,34.033333333332045,3400,21,2,7,"tail ricochet"],
  [526,1140,1,206.82499999997623,271030,343,9,240,"cannon mine ricochet cannon tail seek scatter trail"],
  [526,1140,2,135.2083333333747,87640,141,6,96,"ram trail brake cannon hull cannon"],
  [526,1140,3,154.73333333335694,133175,203,7,145,"ram trail trail mine mine scatter ricochet"],
  [526,1140,4,50.39166666666445,6495,30,3,10,"ram ram"],
  [526,1140,5,15.316666666666437,520,5,1,2,""],
];

it.each(BASELINE)('彗星的規則和錄下的對照逐步相同：%i×%i 種子 %i', (w, h, seed, ...want) => {
  const x = createWorld(seed, w, h);
  const bot = seed === 4 ? aimBot(seed) : seed === 5 ? randomBot(seed) : skilledBot(seed, 0.2, 0.1);
  playGame(x, bot, 600, randomPick(seed));
  expect([x.t, x.score, x.kills, x.wave, x.maxCombo, x.picked.join(' ')]).toEqual(want);
});
