import { SHIP_IDS, type ShipId } from '../sim/ships.ts';
import { at, both, bright, disc, fill, ink, inside, line, oval, pill, puffy, star, type Art, type Box, type G } from './ink.ts';
import { COLOR, FOE, OUT, WHITE } from './palette.ts';

/**
 * 所有角色和道具的造型。單位是世界單位，朝右，原點是碰撞圓心。
 * 會動的地方拆成零件，表情各畫一張；怎麼動寫在 acting.ts。
 */
const { steel, steel2 } = COLOR;
const HULL = [WHITE, '#c5cfe6'] as const;
const GLASS = ['#39b7f0', '#1c6fb8'] as const;

// ---------- 飛船 ----------

export type ShipFace = 'calm' | 'fire' | 'blink' | 'ouch' | 'worry';
/** 受損程度：0 完好、1 受過傷、2 只剩一格 */
export type Wear = 0 | 1 | 2;

interface ShipArt {
  gun(g: G): void;
  body(g: G): void;
  /** 平常的眼睛：墨色斜塊，和瞳孔的位置 */
  eye: { d: string; at: readonly [number, number]; k: number };
  /** 砲口位置和火焰大小、兩側反衝噴口的位置和方向 */
  muzzle: readonly (readonly [number, number])[];
  flame: number;
  vents: readonly (readonly [number, number, number])[];
}
const nozzle = (g: G, y: number) => ink(g, pill(-22, y - 4, 7, 8, 1.5), steel);

export const SHIPS: Record<ShipId, ShipArt> = {
  // 鯊魚嘴戰機：大座艙、短翅膀
  comet: {
    gun: (g) => ink(g, pill(12, -4.5, 15, 9, 2), steel, steel2),
    body(g) {
      nozzle(g, -6);
      nozzle(g, 6);
      both(g, (s) => {
        ink(g, 'M5 -8L-8 -22L-20 -21L-16 -7Z', s > 0 ? '#27c8ea' : '#1699c4');
        fill(g, 'M-4.5 -18.3L-8 -22L-20 -21L-18.8 -17Z', s > 0 ? '#ffe26a' : '#e0b23a');
      });
      ink(g, 'M21 0C19 -8 11 -11.5 0 -11.5C-11 -11.5 -18 -8 -18 0C-18 8 -11 11.5 0 11.5C11 11.5 19 8 21 0Z', ...HULL, [0, -5]);
      ink(g, disc(-5, 0, 7.5), ...GLASS, [-1, -3], 2.2);
      line(g, 'M20 -2.5L17.5 0L20 2.5', OUT, 1.8);
    },
    eye: { d: 'M7 -8.2L16.5 -4.2L8 -2.8Z', at: [11.2, -4.8], k: 1 },
    muzzle: [[29, 0]], flame: 1, vents: [[6, -17, -0.8], [6, 17, 0.8]],
  },
  // 冰壺石：紅色頂蓋、白色提把，眼睛在石頭前緣
  puck: {
    gun: (g) => ink(g, pill(10, -8, 18, 16, 3), steel, steel2),
    body(g) {
      ink(g, disc(-1, 0, 19), '#aab6cc', '#7d89a8', [0, -6]);
      ink(g, disc(-4, 0, 11.5), '#f7528f', '#b92c68', [0, -5], 2.4);
      ink(g, 'M-19 -3.5H-6C-5 -6 1 -6 2 0C1 6 -5 6 -6 3.5H-19Z', ...HULL, [0, -4], 2.2);
    },
    eye: { d: 'M7 -13L15 -5.5L8.5 -3.5Z', at: [10.5, -7.2], k: 1.05 },
    muzzle: [[29, 0]], flame: 1.2, vents: [[11, -17, -0.75], [11, 17, 0.75]],
  },
  // 兩個大燃料桶夾著細船身，兩根噴嘴
  flare: {
    gun: (g) => both(g, () => ink(g, 'M6 -8.4L22 -5V-18L6 -14.6Z', steel)),
    body(g) {
      both(g, (s) => {
        const c = s > 0 ? '#8c7bff' : '#6a56e0';
        ink(g, 'M-12 -14L2 -25L12 -24L6 -12Z', c);
        ink(g, pill(-17, -17.5, 29, 12.5, 6), c);
        fill(g, pill(-9, -17.5, 4, 12.5, 0), '#ffe26a');
      });
      ink(g, 'M15 0C12 -7 4 -8 -6 -8C-15 -8 -21 -5 -22 0C-21 5 -15 8 -6 8C4 8 12 7 15 0Z', ...HULL, [0, -4]);
      ink(g, oval(-7, 0, 6, 4.6), ...GLASS, [-1, -2], 2);
    },
    eye: { d: 'M2.5 -6.4L12 -3L4.5 -1.4Z', at: [6.6, -3.6], k: 0.8 },
    muzzle: [[23, -11.5], [23, 11.5]], flame: 1, vents: [[10, -20, -0.9], [10, 20, 0.9]],
  },
  // 工地用的大砲：斑馬紋護墊、方船身
  hammer: {
    gun(g) {
      ink(g, pill(-4, -7.5, 28, 15, 2), steel, steel2, [0, -5]);
      ink(g, pill(21, -12, 14, 24, 4), '#8b88b5', '#5d5a88', [0, -8]);
    },
    body(g) {
      both(g, (s) => {
        ink(g, pill(-21, -22, 23, 15, 3), s > 0 ? '#ffd23f' : '#dba01e');
        inside(g, pill(-21, -22, 23, 15, 3), () => {
          for (const x of [-20, -9]) fill(g, `M${x} -7L${x + 7} -23H${x + 12}L${x + 5} -7Z`, OUT);
        });
      });
      ink(g, pill(-20, -12, 28, 24, 5), ...HULL, [0, -7]);
      ink(g, pill(-16, -5.5, 9, 11, 3), ...GLASS, [0, -3], 2);
    },
    eye: { d: 'M-4.5 -9.5L6 -5L-3.5 -2.3Z', at: [0, -5.6], k: 1.05 },
    muzzle: [[36, 0]], flame: 1.7, vents: [[4, -19, -0.8], [4, 19, 0.8]],
  },
};

function shipFace(g: G, id: ShipId, face: ShipFace): void {
  const { d, at: [x, y], k } = SHIPS[id].eye;
  both(g, () => {
    if (face === 'calm') {
      fill(g, d, OUT);
      fill(g, disc(x, y, 1.5), WHITE);
      return;
    }
    at(g, x, y, 0, k, () => {
      // 用力：眼睛瞇成一條斜線
      if (face === 'fire') line(g, 'M-4.6 -2.6L4.4 1', OUT, 3.4);
      else if (face === 'blink') line(g, 'M-3.4 0.4L3.4 0.4', OUT, 2.4);
      else if (face === 'ouch') line(g, 'M-3.6 -3.4L3 0L-3.6 2.8', OUT, 2.8);
      else {
        ink(g, disc(0, -0.6, 4.4), WHITE, undefined, undefined, 1.8);
        fill(g, disc(1.5, 0.2, 1.7), OUT);
      }
    });
  });
}
function shipWear(g: G, wear: Wear): void {
  if (wear === 0) return;
  at(g, 4, 9, -0.4, 1, () => {
    ink(g, pill(-5.5, -2.7, 11, 5.4, 1), '#ffd9b0', undefined, undefined, 1.4);
    line(g, 'M-1.5 -2.6V2.6M1.5 -2.6V2.6', '#d9a878', 0.9);
  });
  if (wear < 2) return;
  line(g, 'M-14 -10L-8 -6L-10 -1L-4 3L-7 9', OUT, 2.8);
  at(g, -9, -15, 0.3, 1, () => {
    fill(g, star(6, 5, 10, 0.2), OUT);
    fill(g, star(6, 2.2, 5.4, 0.2), COLOR.pop);
  });
  // 冒冷汗
  ink(g, 'M13 -15C16 -13 17 -10.5 15 -9C13 -8 11 -9.5 11.5 -11.5Z', '#bfe9ff', undefined, undefined, 1.6);
}
export function drawShipArt(g: G, id: ShipId, wear: Wear = 0, face: ShipFace = 'calm'): void {
  SHIPS[id].body(g);
  shipWear(g, wear);
  shipFace(g, id, face);
}
/** 砲口噴出的火，t 換形狀 */
export function drawFlame(g: G, t = 0): void {
  ink(g, FLAMES[t % 3]!, COLOR.flame, undefined, undefined, 2.4);
  fill(g, 'M0 -3L8 -4.5L17 -0.5L8 4L0 3Z', WHITE);
}
const FLAMES = [
  'M0 -6L9 -9L15 -6L27 -2L20 1L26 6L12 7L4 8L0 6Z',
  'M0 -6L7 -8L18 -8L16 -3L30 0L17 3L20 8L8 8L0 6Z',
  'M0 -6L6 -8L12 -7L24 -7L20 -2L28 3L15 5L11 9L4 8L0 6Z',
];

// ---------- 敵人 ----------

/** 生氣的圓眼睛 */
function glare(g: G, x: number, y: number, r: number, iris = 0.56): void {
  ink(g, disc(x, y, r), WHITE, undefined, undefined, 2);
  inside(g, disc(x, y, r), () => fill(g, disc(x + r * 0.38, y - r * 0.1, r * iris), OUT));
}
/** 被打到時擠成一團的眼睛 */
const pinch = (g: G, x: number, y: number, r: number) => line(g, `M${x - r} ${y - r}L${x + r * 0.8} ${y}L${x - r} ${y + r * 0.9}`, OUT, 3);
const [pinkA, pinkB, pinkC] = FOE.seeker;
const [goldA, goldB, goldC] = FOE.gunner;
const [vioA, vioB] = FOE.splitter;
const THORN = ['#efe6ff', '#c3b1f2'] as const;

export type FoeFace = 'open' | 'blink' | 'hit';
/** 食人魚：j 是嘴張開的程度，0 咬緊、1 張到最大 */
function piranha(g: G, j: number, face: FoeFace): void {
  const ty = 1.6 + 10.4 * j;
  const tx = 25 - 2.5 * j;
  const lip = 18 - j;
  const body = `M${tx} ${-ty}C20 ${-11 - 5 * j} 9 ${-15 - 2.5 * j} -1 -14C-11 -11 -17 -6 -17 0C-17 6 -11 11 -1 14C9 ${15 + 2.5 * j} 20 ${11 + 5 * j} ${tx} ${ty}L${lip} ${ty * 0.86}L5 0L${lip} ${-ty * 0.86}Z`;
  if (j > 0.1) ink(g, disc(5, 0, 4 + 6 * j), '#5a0f3c', undefined, undefined, 2);
  ink(g, body, pinkA, pinkB, [0, -7]);
  // 牙齒沿著嘴唇排，咬緊時上下交錯
  both(g, (s) => {
    const on = (t: number): [number, number] => [5 + (tx - 5) * t, -ty * t ** 0.9];
    let d = '';
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = on(0.2 + i * 0.2 + (j < 0.1 && s < 0 ? 0.1 : 0));
      const [bx, by] = on(Math.min(1, 0.4 + i * 0.2));
      const long = 3.6 + 3.2 * j;
      d += `M${ax} ${ay}L${(ax + bx) / 2 - 0.6} ${(ay + by) / 2 + long}L${bx} ${by}Z`;
    }
    ink(g, d, WHITE, undefined, undefined, 1.2);
  });
  both(g, () => {
    if (face === 'hit') return pinch(g, 3, -8.5, 3.6);
    if (face === 'blink') return line(g, 'M-0.5 -8L8.5 -7', OUT, 3);
    glare(g, 4.5, -8.6, 4.3);
    line(g, 'M-1.5 -13.8L11 -8.8', OUT, 3.2);
  });
}
function shell(g: G, face: FoeFace | 'aim'): void {
  ink(g, disc(-3, 0, 18), goldA, goldB, [1, -6]);
  line(g, 'M-20 -5C-12 -9 -8 -9 -3 -9M-20 5C-12 9 -8 9 -3 9M-9 -9V9', OUT, 2.2);
  ink(g, 'M15.5 -9C11 -15 3 -13 2 -7V7C3 13 11 15 15.5 9Z', '#ffe08a', undefined, undefined, 2.4);
  if (face === 'hit') return both(g, () => pinch(g, 8, -5.6, 3.6));
  if (face === 'blink') return both(g, () => line(g, 'M4.5 -5.4L13 -5', OUT, 3));
  if (face === 'open') return both(g, () => {
    glare(g, 8.8, -5.6, 4.4);
    line(g, 'M3.5 -11.4L14 -8.4', OUT, 3);
  });
  // 瞄準：一眼睜大、一眼瞇起來
  glare(g, 9, -5.2, 5, 0.5);
  line(g, 'M3.5 -11.5L15 -8', OUT, 3.2);
  line(g, 'M5 5.8L13 4.2M5.5 9L13 5.5', OUT, 2.4);
}
const plate = (g: G) => {
  for (const a of [-0.72, 0, 0.72]) at(g, 0, 0, a, 1, () => ink(g, 'M20 -7L35 0L20 7Z', ...THORN, [0, -5], 2.8));
  ink(g, 'M7 -4.5L15.5 -21.5C22 -17 26 -9 26 0C26 9 22 17 15.5 21.5L7 4.5Z', vioA, vioB, [1, -8], 2.8);
};
export type Lid = 'sleepy' | 'angry' | 'blink' | 'hit';
/** 裂核的眼皮，只畫在眼球裡面 */
function lid(g: G, kind: Lid): void {
  const ball = disc(0, 0, 13);
  if (kind === 'hit') {
    inside(g, ball, () => fill(g, disc(0, 0, 14), vioA));
    return pinch(g, 1, 0, 6.5);
  }
  const [near, far] = kind === 'angry' ? [-5, -11] : kind === 'blink' ? [-0.5, -0.5] : [-5.6, -4.6];
  both(g, () => {
    inside(g, ball, () => fill(g, `M-14 -14H15V${near}L-14 ${far}Z`, vioB));
    line(g, `M${kind === 'blink' ? -11.5 : -10.5} ${far + 0.6}L12 ${near}`, OUT, 3);
  });
}
function mini(g: G, face: FoeFace): void {
  for (const a of [-1.5, 0, 1.5]) at(g, 0, 0, a, 1, () => ink(g, 'M7 -5L18 0L7 5Z', THORN[0], undefined, undefined, 2.4));
  ink(g, disc(0, 0, 11.5), vioA, vioB, [1, -4], 2.8);
  if (face === 'hit') return pinch(g, 2, 0, 5);
  if (face === 'blink') return line(g, 'M3 -6V6', OUT, 3);
  // 嚇壞了：眼睛瞪得老大、瞳孔很小
  glare(g, 2.5, 0, 6.8, 0.36);
  line(g, 'M-6 -8.6L0 -10M-6 8.6L0 10', OUT, 2.4);
}

// ---------- 子彈和道具 ----------

/** 敵彈：全場最醒目，帶刺、白熱核心。turn 是轉到哪裡 */
export function drawBullet(g: G, turn = 0.1): void {
  ink(g, star(7, 8.5, 14.5, turn), COLOR.threat, undefined, undefined, 2.8);
  fill(g, disc(0, 0, 8.6), COLOR.threat);
  fill(g, disc(0, 0, 6.6), '#ffe04a');
  fill(g, disc(0, 0, 4), WHITE);
}
function shard(g: G): void {
  ink(g, 'M0 -11L7.5 -2L0 11L-7.5 -2Z', COLOR.shard, '#22b571', [-3, 0], 2.6);
}
/** 圓滾滾的地雷，瞇著眼睡覺，快爆時睜開 */
function mine(g: G, awake: boolean): void {
  for (let i = 0; i < 8; i++) at(g, 0, 0, (i / 8) * 6.2832, 1, () => ink(g, pill(9, -2.4, 7, 4.8, 1.5), '#a7a0d0', undefined, undefined, 2));
  ink(g, disc(0, 0, 11), '#4b6fd6', '#2f49a6', [-1, -4], 2.8);
  for (const s of [-4, 4]) {
    if (awake) {
      ink(g, disc(s, -1, 3), WHITE, undefined, undefined, 1.4);
      fill(g, disc(s, -0.6, 1.3), OUT);
    } else line(g, `M${s - 2.4} -1.4C${s - 1} 0.6 ${s + 1} 0.6 ${s + 2.4} -1.4`, OUT, 1.8);
  }
  if (awake) fill(g, oval(0, 5, 2, 2.6), OUT);
  else line(g, 'M-2 5H2', OUT, 1.8);
}
const jag = (i: number) => [1, 0.78, 1.12, 0.84, 0.98, 0.74, 1.08, 0.86, 1.02, 0.8][i % 10]!;
/** 炸完剩下的一圈碎片：十根往外指的尖角，中間是空的 */
function shards(): Path2D {
  const p = new Path2D();
  for (let i = 0; i < 10; i++) {
    const a = 0.1 + (i / 10) * 6.2832;
    const pt = (b: number, r: number) => p.lineTo(Math.cos(a + b) * r, Math.sin(a + b) * r);
    p.moveTo(Math.cos(a - 0.2) * 30, Math.sin(a - 0.2) * 30);
    pt(0, 52 * jag(i));
    pt(0.2, 30);
    pt(0.02, 36 * jag(i));
    p.closePath();
  }
  return p;
}
/** 大爆炸散掉時的一圈小雲團，大小不一，看不出方向 */
function wisps(): Path2D {
  const p = new Path2D();
  for (const [x, y, r] of [[-38, -14, 9], [-30, -23, 6], [2, -42, 8], [12, -39, 5], [36, -18, 10], [40, -6, 6], [27, 29, 9], [17, 35, 6], [-20, 36, 10], [-31, 29, 6], [-44, 8, 5]] as const) {
    p.moveTo(x + r, y);
    p.arc(x, y, r, 0, 7);
  }
  return p;
}
const blastShapes = () => ({
  bigDot: puffy(7, 19, 19, 9, 3), bigSplash: puffy(9, 35, 34, 14, 5), bigCore: puffy(8, 23, 22, 10, 8), wisps: wisps(),
  dot: star(8, 15, 30, 0.2), splash: star(10, 25, 50, 0.1, jag), core: star(10, 17, 33, 0.1, jag), shell: shards(),
});
/** 第一次爆炸才建立：測試會在沒有畫布的環境載入這個檔案 */
let blast: ReturnType<typeof blastShapes> | null = null;
const BOOM: Record<BoomTint, string> = { pop: COLOR.pop, blue: COLOR.flame, ash: '#cfc4fb', boss: FOE.boss[0] };
/** 漫畫爆炸：0 亮點、1 炸開、2 只剩中空的一圈，看得到後面。形狀簡單，直接畫比貼大圖便宜 */
export function drawBoom(g: G, frame: 0 | 1 | 2, tint: BoomTint, big = false): void {
  const s = (blast ??= blastShapes());
  // 大爆炸是一團雲：尖角放大到半個畫面會變成放射條紋
  const [dot, splash, core, shell] = big ? [s.bigDot, s.bigSplash, s.bigCore, s.wisps] : [s.dot, s.splash, s.core, s.shell];
  if (frame === 0) return ink(g, dot, WHITE, undefined, undefined, 3);
  if (frame === 1) {
    ink(g, splash, BOOM[tint], undefined, undefined, 3.4);
    return fill(g, core, WHITE);
  }
  ink(g, shell, BOOM[tint], undefined, undefined, 2.6);
}
function puff(g: G, a: string, b: string): void {
  const p = new Path2D();
  for (const [x, y, r] of [[-9, 3, 10], [4, -7, 12], [10, 6, 9], [-2, 8, 10]] as const) {
    p.moveTo(x + r, y);
    p.arc(x, y, r, 0, 7);
  }
  ink(g, p, a, b, [-3, -4], 3);
}

export type PuffTint = 'smoke' | 'dark' | 'blue' | 'steam';
export type BoomTint = 'pop' | 'blue' | 'ash' | 'boss';
export type ArtId =
  | `${ShipId}/gun` | `${ShipId}/${Wear}/${ShipFace}`
  | `seeker/${0 | 1 | 2}/${FoeFace}` | 'seeker/wingA' | 'seeker/wingB' | 'seeker/tail'
  | `gunner/${FoeFace | 'aim'}` | 'gunner/legA' | 'gunner/legB' | 'gunner/barrel'
  | 'splitter/plate' | 'splitter/plateHit' | 'splitter/ball' | 'splitter/iris' | `lid/${Lid}` | `mini/${FoeFace}`
  | `flame/${0 | 1 | 2}` | 'spark' | 'slug' | 'shell' | 'heavy' | 'seek' | 'shard' | 'mine/0' | 'mine/1'
  | `puff/${PuffTint}`
  | 'bit/seeker' | 'bit/gunner' | 'bit/mini' | 'bit/eye' | 'bit/hull' | 'bit/horn' | 'bit/ring' | 'bit/fang';

const art = (x0: number, y0: number, x1: number, y1: number, draw: (g: G) => void): Art => ({ box: [x0, y0, x1, y1] as Box, draw });
const lit = (hit: boolean, f: (g: G) => void) => (hit ? (g: G) => bright(() => f(g)) : f);

const out: Partial<Record<ArtId, Art>> = {
  'seeker/wingA': art(-29, -28, 5, 3, (g) => ink(g, 'M0 -8L-5 -23L-10 -16L-17 -23L-18 -13L-24 -13L-13 -1Z', pinkB)),
  'seeker/wingB': art(-29, -28, 5, 3, (g) => ink(g, 'M0 -8L-5 -23L-10 -16L-17 -23L-18 -13L-24 -13L-13 -1Z', pinkC)),
  'seeker/tail': art(-33, -14, -6, 14, (g) => ink(g, 'M-12 -4L-28 -9L-23 0L-28 9L-12 4Z', pinkB, pinkC, [0, -5])),
  'gunner/legA': art(-9, -9, 15, 9, (g) => ink(g, pill(-4, -4.5, 14, 9, 4), '#c9761d')),
  'gunner/legB': art(-9, -9, 15, 9, (g) => ink(g, pill(-4, -4.5, 14, 9, 4), goldC)),
  'gunner/barrel': art(2, -14, 37, 14, (g) => {
    ink(g, pill(8, -6, 18, 12, 2), '#7c4a8f', '#5b3170', [0, -4]);
    ink(g, pill(22, -9.5, 10, 19, 3), '#9b63ad', '#6f3f86', [0, -6]);
  }),
  'splitter/plate': art(-1, -36, 40, 36, plate),
  'splitter/plateHit': art(-1, -36, 40, 36, lit(true, plate)),
  'splitter/ball': art(-17, -17, 17, 17, (g) => ink(g, disc(0, 0, 13), WHITE, undefined, undefined, 3)),
  'splitter/iris': art(-9, -9, 9, 9, (g) => {
    fill(g, disc(0, 0, 8), '#7be05a');
    fill(g, oval(1, 0, 3, 6.5), OUT);
  }),
  spark: art(-20, -20, 20, 20, (g) => ink(g, star(6, 7, 16, 0.3), WHITE, undefined, undefined, 2)),
  slug: art(-26, -13, 14, 13, (g) => {
    ink(g, 'M-22 -5L-10 -3V3L-22 5L-17 0Z', COLOR.ship, undefined, undefined, 2.2);
    ink(g, disc(0, 0, 9), WHITE, '#b9d9f2', [0, -4], 2.6);
    ink(g, disc(0, 0, 4), COLOR.ship, undefined, undefined, 1.8);
  }),
  shell: art(-34, -23, 27, 23, (g) => {
    ink(g, 'M-29 -9L-14 -15V15L-29 9L-22 3L-31 0L-22 -3Z', COLOR.ship, undefined, undefined, 3);
    ink(g, 'M-14 -16H6C17 -15 23 -8 23 0C23 8 17 15 6 16H-14Z', WHITE, '#b9d9f2', [0, -8], 3);
    ink(g, pill(-9, -16, 6, 32, 1), COLOR.ship, undefined, undefined, 2);
  }),
  // 半徑 11 的重擊彈，畫的時候照實際大小放大
  heavy: art(-36, -17, 16, 17, (g) => {
    ink(g, 'M-32 0L-20 -4L-29 -10L-8 -12V12L-29 10L-20 4Z', COLOR.ship, undefined, undefined, 2);
    ink(g, star(8, 10.5, 14, 0.2), COLOR.ship, undefined, undefined, 2);
    fill(g, disc(0, 0, 8), WHITE);
  }),
  seek: art(-17, -11, 14, 11, (g) => {
    ink(g, 'M-7 -3L-13 -8L-10 0L-13 8L-7 3Z', '#22b571', undefined, undefined, 2);
    ink(g, 'M-8 0C-6 -6 3 -6 10 0C3 6 -6 6 -8 0Z', '#c9ffe0', undefined, undefined, 2);
    fill(g, disc(4, 0, 1.8), OUT);
  }),
  shard: art(-12, -16, 12, 16, shard),
  'mine/0': art(-20, -20, 20, 20, (g) => mine(g, false)),
  'mine/1': art(-20, -20, 20, 20, (g) => mine(g, true)),
  'bit/seeker': art(-13, -13, 13, 13, (g) => ink(g, 'M-9 -5L3 -9L9 0L2 8L-7 6Z', pinkA, pinkB, [0, -4], 2.4)),
  'bit/gunner': art(-15, -13, 15, 11, (g) => ink(g, 'M-11 5A11 11 0 0 1 11 5L6 2L2 6L-3 2L-7 6Z', goldA, goldB, [0, -4], 2.4)),
  'bit/mini': art(-12, -12, 12, 12, (g) => ink(g, 'M-7 -5L2 -8L8 3L-3 7Z', vioA, vioB, [0, -3], 2.4)),
  'bit/eye': art(-11, -11, 11, 11, (g) => {
    ink(g, disc(0, 0, 7), WHITE, undefined, undefined, 2.4);
    line(g, 'M-3 -3L3 3M3 -3L-3 3', OUT, 2.2);
  }),
  'bit/hull': art(-11, -11, 11, 11, (g) => ink(g, 'M-7 -4L3 -7L7 2L-2 6Z', ...HULL, [0, -3], 2.2)),
  'bit/horn': art(-14, -34, 26, 14, (g) => ink(g, 'M-8 8C-4 -10 6 -26 20 -30C14 -18 16 -4 14 10Z', ...THORN, [-3, -4])),
  'bit/ring': art(-32, -18, 32, 22, (g) => ink(g, 'M-26 6C-14 -12 14 -12 26 6L16 14C8 4 -8 4 -16 14Z', FOE.boss[0], FOE.boss[1], [0, -6])),
  'bit/fang': art(-9, -12, 9, 14, (g) => ink(g, 'M-6 -8H6L0 10Z', WHITE, undefined, undefined, 2.4)),
};
for (const id of SHIP_IDS) {
  out[`${id}/gun`] = art(-9, -24, 40, 24, SHIPS[id].gun);
  for (const w of [0, 1, 2] as const) {
    for (const f of ['calm', 'fire', 'blink', 'ouch', 'worry'] as const) out[`${id}/${w}/${f}`] = art(-28, -31, 26, 31, (g) => drawShipArt(g, id, w, f));
  }
}
for (const f of ['open', 'blink', 'hit'] as const) {
  for (const j of [0, 1, 2] as const) out[`seeker/${j}/${f}`] = art(-22, -23, 31, 23, lit(f === 'hit', (g) => piranha(g, j / 2, f)));
  out[`mini/${f}`] = art(-16, -23, 23, 23, lit(f === 'hit', (g) => mini(g, f)));
}
for (const f of ['open', 'blink', 'hit', 'aim'] as const) out[`gunner/${f}`] = art(-26, -23, 21, 23, lit(f === 'hit', (g) => shell(g, f)));
for (const f of ['sleepy', 'angry', 'blink', 'hit'] as const) out[`lid/${f}`] = art(-15, -15, 15, 15, (g) => lid(g, f));
for (const i of [0, 1, 2] as const) {
  out[`flame/${i}`] = art(-4, -13, 34, 13, (g) => drawFlame(g, i));
}
for (const [t, a, b] of [['smoke', '#d9d4f2', '#a7a0d0'], ['dark', '#8f8bb8', '#5d5a88'], ['blue', '#c9f3ff', '#4fb4ec'], ['steam', '#fff0fa', '#f3a9da']] as const) {
  out[`puff/${t}`] = art(-24, -24, 24, 24, (g) => puff(g, a, b));
}
export const ART = out as Record<ArtId, Art>;

/** 一艘船在戰鬥中會用到的貼圖，開局時先畫好 */
export const shipSet = (id: ShipId): ArtId[] => [
  `${id}/0/calm`, `${id}/gun`, `${id}/0/fire`, `${id}/0/blink`, 'flame/0', 'flame/1', 'flame/2', `${id}/0/ouch`,
  ...([1, 2] as const).flatMap((w) => (['calm', 'fire', 'blink', 'ouch', 'worry'] as const).map((f) => `${id}/${w}/${f}` as const)),
];
/** 和哪艘船無關的貼圖 */
export const COMMON = (Object.keys(ART) as ArtId[]).filter((k) => !SHIP_IDS.some((id) => k.startsWith(`${id}/`)));
