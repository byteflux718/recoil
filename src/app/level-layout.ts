import type { Level } from './campaign-data.ts';

/**
 * 關卡的版面：場地盡量放大，資訊壓成一條細條。只算數字，不碰畫面，所以能直接測。
 * - strip：資訊排成一條，在場地上方。直向、平板和大螢幕都用它
 * - side：手機橫向旁邊有空位時，資訊排在場地左邊，暫停和重擊鈕在右邊
 */
export interface Box { x: number; y: number; w: number; h: number }
export interface Edges { top: number; right: number; bottom: number; left: number }
export interface Button {
  /** 中心和直徑（CSS 像素） */
  x: number; y: number; size: number;
  /** 疊在場地上，要畫成半透明 */
  over: boolean;
}
export interface LevelLayout {
  mode: 'strip' | 'side';
  /** 細條的高度；side 是左欄的寬度 */
  bar: number;
  /** 細條裡的字放大幾倍 */
  unit: number;
  field: Box;
  scale: number;
  flip: boolean;
  heavy: Button | null;
}

/** 場地和畫面邊緣留的空隙，剛好放得下邊框 */
const GAP = 4;
/** 手機的細條高度和單位；大螢幕乘上 unit */
const STRIP = 36;
const SIDE = 72;
const PAUSE = 52;
const HEAVY = 60;

type Spec = Pick<Level, 'w' | 'h' | 'goal' | 'blocks' | 'gems' | 'portals' | 'start' | 'heavy'>;

export function levelLayout(level: Spec, w: number, h: number, safe: Edges, touch: boolean): LevelLayout {
  const flip = h > w;
  const [fw, fh] = flip ? [level.h, level.w] : [level.w, level.h];
  const wide = w - safe.left - safe.right;
  const tall = h - safe.top - safe.bottom;
  const unit = Math.min(w, h) >= 600 ? 1.4 : 1;
  const bar = STRIP * unit;
  const strip = Math.min((wide - GAP * 2) / fw, (tall - bar - GAP * 1.5) / fh);
  const side = Math.min((wide - SIDE - PAUSE) / fw, (tall - GAP * 2) / fh);

  if (!flip && unit === 1 && side >= strip) {
    const s = side;
    const spare = wide - SIDE - PAUSE - fw * s;
    // 多的寬度先給右欄，放得下重擊鈕就不用疊在場地上
    const right = PAUSE + Math.min(spare, HEAVY + 8 - PAUSE);
    const field = { x: safe.left + SIDE + (wide - SIDE - right - fw * s) / 2, y: safe.top + (tall - fh * s) / 2, w: fw * s, h: fh * s };
    const size = Math.min(HEAVY, right - 6);
    const heavy = !touch || !level.heavy ? null
      : size >= 50 ? { x: w - safe.right - right / 2, y: h - safe.bottom - size / 2 - 12, size, over: false }
        : spot(level, field, s, flip);
    return { mode: 'side', bar: SIDE, unit, field, scale: s, flip, heavy };
  }

  const s = strip;
  const top = safe.top + bar + GAP / 2;
  const spare = h - safe.bottom - GAP - top - fh * s;
  // 長螢幕：場地下方留給重擊鈕。每一關都留，場地才不會忽上忽下
  const below = touch && spare >= HEAVY + 6 ? HEAVY + 6 : 0;
  const field = { x: safe.left + (wide - fw * s) / 2, y: top + (spare - below) / 2, w: fw * s, h: fh * s };
  const floor = field.y + field.h;
  const heavy = !touch || !level.heavy ? null
    : below ? { x: Math.min(field.x + field.w, w - safe.right - GAP) - HEAVY / 2 - 6, y: floor + 5 + HEAVY / 2, size: HEAVY, over: false }
      : spot(level, field, s, flip);
  return { mode: 'strip', bar, unit, field, scale: s, flip, heavy };
}

/** 出口和貨艙終點的半徑（場地單位），含外圈 */
const GOAL_R = 46;
/** 疊在場地上時按鈕放哪裡：不碰到終點，也盡量不蓋到尖刺、碎片、傳送門和起點；差不多就選右下角 */
function spot(level: Spec, field: Box, scale: number, flip: boolean): Button {
  const size = HEAVY;
  const r = size / 2 + 5;
  const at = (x: number, y: number) => ({ x: field.x + (flip ? y : x) * scale, y: field.y + (flip ? x : y) * scale });
  const { goal } = level;
  const ends: { x: number; y: number }[] = goal.kind === 'exit' ? [at(goal.x, goal.y)] : goal.kind === 'escort' ? [at(...goal.path.at(-1)!)] : [];
  const near = (b: { x: number; y: number }, q: { x: number; y: number }, more: number) => Math.hypot(b.x - q.x, b.y - q.y) < r + more * scale;
  const cost = (b: { x: number; y: number }): number => {
    if (ends.some((q) => near(b, q, GOAL_R))) return Infinity;
    let n = 0;
    for (const k of level.blocks) {
      if (k.kind !== 'spikes' || k.at !== 'box') continue;
      const p = at(k.x, k.y);
      const q = at(k.x + k.w, k.y + k.h);
      const dx = Math.max(p.x - b.x, 0, b.x - q.x);
      const dy = Math.max(p.y - b.y, 0, b.y - q.y);
      if (Math.hypot(dx, dy) < r) n += 3;
    }
    for (const [x, y] of level.gems ?? []) if (near(b, at(x, y), 12)) n += 2;
    for (const q of level.portals ?? []) for (const [x, y] of [q.a, q.b]) if (near(b, at(x, y), 34)) n += 4;
    if (near(b, at(...level.start), 30)) n += 4;
    return n;
  };
  const right = field.x + field.w - r;
  const left = field.x + r;
  const floor = field.y + field.h - r;
  let best: Button | null = null;
  let least = Infinity;
  // 從底下往上找，同一個高度先右後左
  for (let up = 0; up <= 3; up++) {
    for (const [i, x] of [right, left].entries()) {
      const b = { x, y: floor - up * size * 0.75 };
      const c = cost(b) + up * 1.5 + i * 0.5;
      if (c < least) {
        least = c;
        best = { ...b, size, over: true };
      }
    }
  }
  return best!;
}
