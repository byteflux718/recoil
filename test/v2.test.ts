import { expect, it } from 'vitest';
import { aimBot, playGame, randomBot, randomPick, skilledBot } from '../src/sim/bots.ts';
import { createWorld } from '../src/sim/world.ts';

/** 用第二版（a6ff9d6）的程式跑出來的結果：場地、種子、時間、分數、擊殺、波次、最高連擊、選過的卡 */
const V2: [number, number, number, number, number, number, number, number, string][] = [
  [1280, 720, 1, 138.26666666670525, 121180, 185, 6, 126, "cannon mine ricochet cannon tail"],
  [1280, 720, 2, 146.62500000003098, 144190, 197, 6, 171, "ram trail brake cannon hull"],
  [1280, 720, 3, 113.85000000003667, 54560, 119, 5, 53, "ram trail trail mine"],
  [1280, 720, 4, 32.95833333333211, 3850, 20, 2, 11, "ram"],
  [1280, 720, 5, 15.066666666666451, 1200, 7, 1, 7, ""],
  [526, 1140, 1, 207.48333333330896, 263470, 326, 9, 170, "cannon mine ricochet cannon tail seek scatter trail"],
  [526, 1140, 2, 140.6750000000364, 90330, 148, 6, 102, "ram trail brake cannon hull"],
  [526, 1140, 3, 129.9666666667128, 92760, 130, 6, 105, "ram trail trail mine mine"],
  [526, 1140, 4, 44.09166666666481, 4350, 25, 3, 11, "ram ram"],
  [526, 1140, 5, 31.716666666665507, 1300, 12, 2, 3, "tail"],
];

it.each(V2)('一般模式的預設飛船和第二版逐步相同：%i×%i 種子 %i', (w, h, seed, ...want) => {
  const x = createWorld(seed, w, h);
  const bot = seed === 4 ? aimBot(seed) : seed === 5 ? randomBot(seed) : skilledBot(seed, 0.2, 0.1);
  playGame(x, bot, 600, randomPick(seed));
  expect([x.t, x.score, x.kills, x.wave, x.maxCombo, x.picked.join(' ')]).toEqual(want);
});
