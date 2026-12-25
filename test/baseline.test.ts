import { expect, it } from 'vitest';
import { aimBot, playGame, randomBot, randomPick, skilledBot } from '../src/sim/bots.ts';
import { createWorld } from '../src/sim/world.ts';

/**
 * 彗星在一般模式的對照：第四版放慢開局後重新錄製。場地、種子、時間、分數、擊殺、波次、最高連擊、選過的卡。
 * 數字變了代表規則或手感變了；若是故意的，重錄並在提交訊息說明。
 */
const BASELINE: [number, number, number, number, number, number, number, number, string][] = [
  [1280,720,1,145.37500000003212,158000,220,7,177,"cannon mine ricochet cannon tail seek"],
  [1280,720,2,118.28333333337353,85900,125,5,94,"ram trail brake cannon"],
  [1280,720,3,145.45833333336537,117860,190,6,92,"ram trail trail mine mine"],
  [1280,720,4,30.76666666666556,3760,20,2,10,"ram"],
  [1280,720,5,29.066666666665657,1870,11,2,7,"tail"],
  [526,1140,1,338.2166666665234,666450,790,14,593,"cannon mine ricochet cannon tail seek scatter trail scatter trail mine ricochet ram"],
  [526,1140,2,143.84166666670018,112700,182,6,126,"ram trail brake cannon hull"],
  [526,1140,3,138.85000000003805,65240,123,6,66,"ram trail trail mine mine"],
  [526,1140,4,31.17499999999887,2990,17,2,10,"ram"],
  [526,1140,5,43.91666666666482,4000,23,3,8,"tail ricochet"],
];

it.each(BASELINE)('彗星的規則和錄下的對照逐步相同：%i×%i 種子 %i', (w, h, seed, ...want) => {
  const x = createWorld(seed, w, h);
  const bot = seed === 4 ? aimBot(seed) : seed === 5 ? randomBot(seed) : skilledBot(seed, 0.2, 0.1);
  playGame(x, bot, 600, randomPick(seed));
  expect([x.t, x.score, x.kills, x.wave, x.maxCombo, x.picked.join(' ')]).toEqual(want);
});
