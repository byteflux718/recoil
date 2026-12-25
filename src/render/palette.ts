import type { EnemyKind } from '../sim/config.ts';

/** 描邊的墨色和白色：全遊戲只有這一組，規範見 docs/ART.md */
export const OUT = '#160f2e';
export const WHITE = '#fffdf6';

/** 一個顏色只代表一件事 */
export const COLOR = {
  ship: '#38d3ff',
  /** 自己噴出的火 */
  flame: '#4fd9ff',
  shard: '#55f0a0',
  /** 敵彈和爆炸預告獨佔的顏色，其他東西都不用 */
  threat: '#ff4a26',
  /** 擊破的亮光、場地邊框、重擊鈕 */
  pop: '#ffe26a',
  steel: '#6d6a94',
  steel2: '#4b4872',
};

/** 每種敵人的亮面、暗面、最暗的零件 */
export const FOE: Record<EnemyKind, readonly [string, string, string]> = {
  seeker: ['#ff4f93', '#d8246c', '#ab1658'],
  gunner: ['#ffbe2e', '#e08e18', '#a85c12'],
  splitter: ['#9466ff', '#6a3ddb', '#4a2aa8'],
  mini: ['#9466ff', '#6a3ddb', '#4a2aa8'],
  boss: ['#ff62bd', '#c42e94', '#7c1552'],
};
