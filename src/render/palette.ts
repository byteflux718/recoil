import type { EnemyKind } from '../sim/config.ts';

export const COLOR = {
  bg: '#070a14',
  ship: '#5ef3ff',
  heavy: '#d8fbff',
  shard: '#7dffb0',
  /** 敵彈獨佔的顏色，其他東西都不用 */
  threat: '#ff5630',
  text: '#eaf6ff',
};

export const ENEMY_COLOR: Record<EnemyKind, string> = {
  seeker: '#ff4d94',
  gunner: '#ffc23d',
  splitter: '#a98bff',
  mini: '#c9b6ff',
};
