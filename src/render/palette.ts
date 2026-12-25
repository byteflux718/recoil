import type { EnemyKind } from '../sim/config.ts';

/** 一個顏色只代表一件事，規範見 docs/ART.md */
export const COLOR = {
  bg: '#070a12',
  ship: '#5ef3ff',
  heavy: '#d8fbff',
  shard: '#7dffb0',
  /** 敵彈獨佔的顏色，其他東西都不用 */
  threat: '#ff5630',
  /** 自己留下的火與爆炸 */
  flame: '#4aa8ff',
  text: '#eaf1f8',
  /** 場地邊界的金屬框 */
  rail: '#27344a',
  railLight: '#7f96b4',
};

export const ENEMY_COLOR: Record<EnemyKind, string> = {
  seeker: '#ff5c8a',
  gunner: '#f2b84a',
  splitter: '#a98bff',
  mini: '#c0a8ff',
  boss: '#ff8cf0',
};
