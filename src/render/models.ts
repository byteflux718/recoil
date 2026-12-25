import type { ShipId } from '../sim/ships.ts';
import { Sprite, type Model, type Part } from './bake.ts';

/** 所有物件的零件。單位是世界單位，一律朝右（+x），原點是碰撞圓心。 */

const CERAMIC = '#d6dde5';
const PANEL = '#9aa6b5';
const IRON = '#46536a';
const DARK = '#1c2536';
const GLASS = '#0f4a63';
const LAMP = '#5ef3ff';

const lamp = (d: string, more: Partial<Part> = {}): Part => ({ d, c: LAMP, glow: 1, gloss: 0, ...more });
const seam = (d: string, line = 0.55): Part => ({ d, c: '#5b6a80', line, z: -0.7 });
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const oval = (x: number, y: number, a: number, b: number) => `M${x - a} ${y}a${a} ${b} 0 1 0 ${a * 2} 0a${a} ${b} 0 1 0 ${-a * 2} 0Z`;

interface ShipModel {
  accent: string;
  hull: Part[];
  /** 砲管獨立一件，會被每一發往後推 */
  gun: Part[];
  /** 少一格血以上、只剩一格時疊加的傷痕 */
  worn: Part[];
  torn: Part[];
  /** 砲口位置，以及兩側反衝噴口的位置和角度 */
  muzzle: readonly (readonly [number, number])[];
  vents: readonly (readonly [number, number, number])[];
}

const canopy = (d: string, z: number, shine: string): Part[] => [
  { d, c: '#0a2433', z, h: 1.2, w: 1 },
  { d, c: GLASS, z: z + 0.2, h: 3, w: 3.4, dome: true, gloss: 1 },
  { d: shine, c: '#8fe6f7', line: 0.9, z: 0, glow: 0.55 },
];
const scorch = (x: number, y: number, r: number): Part[] => [
  { d: dot(x, y, r), c: '#3a3d46', paint: true }, { d: dot(x + 0.4, y - 0.3, r * 0.55), c: '#15171d', paint: true },
];
/** 裝甲破洞：缺口、裡面燒紅的骨架、兩道裂痕 */
const hole = (x: number, y: number, r: number, turn = 0): Part[] => {
  const at = (a: number, k: number) => `${(x + Math.cos(a + turn) * r * k).toFixed(2)} ${(y + Math.sin(a + turn) * r * k).toFixed(2)}`;
  const jag = [1, 0.55, 1.1, 0.6, 0.95, 0.5, 1.15, 0.65];
  const ring = (k: number) => `M${jag.map((v, i) => at((i / jag.length) * Math.PI * 2, v * k)).join('L')}Z`;
  return [
    { d: `M${at(0.8, 0.9)}L${at(1, 1.7)}L${at(0.7, 2.3)}M${at(3.8, 0.9)}L${at(4.1, 1.6)}L${at(3.7, 2.2)}`, c: '#20242d', line: 0.7, z: -0.8 },
    { d: ring(1), c: '#12141a', paint: true, z: 0 },
    { d: ring(0.55), c: '#ffc27a', paint: true, glow: 0.8 },
    { d: `M${at(0.4, 0.8)}L${at(3.5, 0.8)}`, c: '#12141a', line: 0.8, z: -0.5 },
  ];
};

export const SHIP_MODELS: Record<ShipId, ShipModel> = {
  // 靈活均衡：流線機身、後掠翼
  comet: {
    accent: '#19b9d6',
    hull: [
      { d: 'M6 -4L-5 -17L-15 -18L-11 -9L-13 -4Z', c: IRON, z: 0, h: 1.2, w: 1.4, mirror: true },
      { d: 'M6.5 -4.500L-3.8 -16.200L-11.6 -17L-8 -8.500L-9 -4Z', c: CERAMIC, z: 0.8, h: 1.3, w: 1.6, gloss: 0.35, mirror: true },
      { d: 'M-1.4 -13.500L-3.8 -16.200L-11.6 -17L-10.2 -13.500Z', c: '#19b9d6', paint: true, mirror: true },
      seam('M2 -8L-7.5 -8.5'), { ...seam('M2 8L-7.5 8.5') },
      { d: 'M-5 -8.200H-15.500L-17.5 -6.500V-4L-15.5 -2.600H-5Z', c: IRON, z: 0.6, h: 2.6, w: 2.4, dome: true, gloss: 0.6, mirror: true },
      lamp('M-17.6 -6.800H-15.800V-3.800H-17.600Z', { mirror: true }),
      { d: 'M8 -7.400L13.5 -8.600L14.2 -5.400L9 -3.400Z', c: IRON, z: 0.4, h: 1.6, w: 1.2, gloss: 0.6, mirror: true },
      { d: 'M17 0C14 -4.6 5 -6.6 -5 -6L-14 -3.200V3.200L-5 6C5 6.6 14 4.6 17 0Z', c: CERAMIC, z: 1.6, h: 4.6, w: 6, dome: true, gloss: 0.5 },
      { d: 'M-13.8 -1.300H-3.600V1.300H-13.800Z', c: '#19b9d6', paint: true },
      seam('M-4 -6V-2.800M-4 6V2.800M12 -3.600V3.6'),
      ...canopy('M10.5 0C9 -2.9 3 -3.5 -1 -2.700C-2.5 -1.3 -2.5 1.3 -1 2.700C3 3.5 9 2.9 10.5 0Z', 5.4, 'M0 -1.500C3 -2 6 -1.8 8 -1'),
    ],
    gun: [
      { d: 'M2 -2.300H18V2.300H2Z', c: IRON, z: 0, h: 2.4, w: 2.2, dome: true, gloss: 0.7 },
      { d: 'M16 -3.300H22.500V3.300H16Z', c: '#6b7a92', z: 0.4, h: 2.6, w: 1.6, gloss: 0.7 },
      { d: 'M18.4 -3.300V3.300M20.3 -3.300V3.3', c: DARK, line: 0.7, z: -1 },
    ],
    worn: [...scorch(-6, -10.5, 3), ...scorch(1, 4, 2.4), ...hole(-6, -11, 2.6)],
    torn: [{ d: 'M-7 19L-2 12.500L-6 11.500L-9.5 13L-13 11L-20 20Z', cut: true }, ...scorch(-5, 9, 3.6), ...hole(-4, 9, 2.6, 1), ...hole(2, -4.6, 2, 2)],
    muzzle: [[23, 0]], vents: [[14, -7.2, -0.5], [14, 7.2, 0.5]],
  },
  // 厚重滑行：花崗岩石盤加彩色把手
  puck: {
    accent: '#3f8fe8',
    hull: [
      { d: 'M9 -14.500L16.5 -11L15 -5.500L8 -8Z', c: IRON, z: 0, h: 1.6, w: 1.2, gloss: 0.6, mirror: true },
      { d: dot(0, 0, 17), c: '#8d99a9', z: 0, h: 5, w: 5.5, dome: true, gloss: 0.250, grain: 0.3 },
      { d: dot(0, 0, 15.2), c: '#2f8ae0', line: 1.7, z: -0.3 },
      { d: dot(0, 0, 12), c: CERAMIC, z: 4.6, h: 2, w: 3, dome: true, gloss: 0.6, grain: 0.050 },
      { d: dot(0, 0, 8.6), c: '#7d8b9e', line: 0.6, z: -0.6 },
      lamp('M-17.3 -3.200H-15.200V3.200H-17.300Z'),
      { d: 'M-11.5 -2.600C-11.5 -4.8 -9 -5 -7.5 -4C-5.5 -2.8 -4 -2.6 -1 -2.600V2.600C-4 2.6 -5.5 2.8 -7.5 4C-9 5 -11.5 4.8 -11.5 2.600Z', c: '#2f8ae0', z: 7, h: 3.4, w: 2.6, dome: true, gloss: 0.9 },
      ...canopy(oval(4, 0, 4.6, 4), 7, 'M1.5 -1.800C3 -2.8 5 -2.8 6.2 -1.9'),
    ],
    gun: [
      { d: 'M6 -5.500H18V5.500H6Z', c: IRON, z: 0, h: 3.4, w: 3, dome: true, gloss: 0.7 },
      { d: 'M15.5 -7H22.500V7H15.500Z', c: '#6b7a92', z: 0.6, h: 3, w: 1.8, gloss: 0.7 },
      { d: 'M19 -7V7', c: '#2f8ae0', line: 1.4, z: -0.3 },
    ],
    worn: [...scorch(-7, -9.5, 3), ...hole(-6.5, -10, 2.8), ...scorch(7, 9, 2.4)],
    torn: [{ d: 'M-20 8L-13 7.500L-10.5 11L-6.5 12L-5 19L-20 20Z', cut: true }, ...scorch(-7, 10, 3.4), ...hole(-6, 9.5, 3, 1), ...hole(5, -9.5, 2.6, 2)],
    muzzle: [[23, 0]], vents: [[16, -9, -0.550], [16, 9, 0.550]],
  },
  // 雙噴火口：前掠翼、兩側大燃料桶
  flare: {
    accent: '#6d7bff',
    hull: [
      { d: 'M-7 -9L6 -19L12.5 -19L6.5 -7Z', c: IRON, z: 0, h: 1.2, w: 1.4, mirror: true },
      { d: 'M-5.5 -9.500L6.5 -18.200L11 -18.200L5.5 -8Z', c: CERAMIC, z: 0.7, h: 1.2, w: 1.5, gloss: 0.350, mirror: true },
      { d: 'M2.2 -15L6.5 -18.200L11 -18.200L9.4 -15Z', c: '#6d7bff', paint: true, mirror: true },
      { d: 'M-9 -5L-18 -8.500L-16 -2Z', c: IRON, z: 0, h: 1.2, w: 1, mirror: true },
      { d: 'M9 0L4 -4.500L-9 -5L-19 -2V2L-9 5L4 4.500Z', c: CERAMIC, z: 1, h: 3.6, w: 4.5, dome: true, gloss: 0.5 },
      { d: 'M-15 -7.500C-15 -11 -12.5 -12 -10 -12H3V-3.500H-10C-12.5 -3.5 -15 -4.5 -15 -7.500Z', c: PANEL, z: 1.2, h: 4.6, w: 4.4, dome: true, gloss: 0.7, mirror: true },
      { d: 'M-8 -12V-3.500M-1.5 -12V-3.5', c: '#6d7bff', line: 1.6, z: 0.3, mirror: true },
      lamp('M-19.6 -1.400H-17.600V1.400H-19.600Z'),
      ...canopy('M7 0C6 -2.4 2 -2.9 -3 -2.300C-4.6 -1 -4.6 1 -3 2.300C2 2.9 6 2.4 7 0Z', 5, 'M-1 -1.300C1.5 -1.7 3.5 -1.5 5 -0.9'),
    ],
    gun: [
      { d: 'M0 -10.300H11V-5.200H0Z', c: IRON, z: 0, h: 2.6, w: 2.5, dome: true, gloss: 0.7, mirror: true },
      { d: 'M9 -10L19.5 -12V-3.600L9 -5.500Z', c: '#8a7ba6', z: 0.2, h: 3, w: 2.5, dome: true, gloss: 0.8, mirror: true },
      { d: 'M12.5 -10.600V-5M15.5 -11.200V-4.4', c: '#4b5c9e', line: 1, z: -0.6, mirror: true },
      { d: 'M18.3 -11.700V-3.9', c: '#141a28', line: 1.7, z: -1.2, mirror: true },
    ],
    worn: [...scorch(-6, -8, 3), ...hole(-6, -8, 2.5), ...scorch(6, 13, 2.3)],
    torn: [{ d: 'M3 -13L7 -12.500L9 -14L15 -13V-21H2Z', cut: true }, ...scorch(3, -11, 3.2), ...hole(3, -10, 2.2, 1), ...hole(-5, 7.6, 2.8, 2)],
    muzzle: [[20, -7.8], [20, 7.8]], vents: [[4, -14, -0.7], [4, 14, 0.7]],
  },
  // 巨砲：整艘船就是砲座
  hammer: {
    accent: '#f0c94b',
    hull: [
      { d: 'M-3 -8L5 -12.500L9 -11V-6H-3Z', c: IRON, z: 0, h: 1.6, w: 1.4, gloss: 0.6, mirror: true },
      { d: 'M-17 -9.500L-14 -18H-3L1 -14V-7H-17Z', c: IRON, z: 0, h: 3, w: 2, gloss: 0.5, mirror: true },
      { d: 'M-15 -10L-12.8 -16.800H-3.600L-0.5 -13.600V-8H-15Z', c: CERAMIC, z: 1.6, h: 2.6, w: 2, gloss: 0.4, mirror: true },
      { d: 'M-12.6 -16.800H-9.400L-11.2 -10H-14.800ZM-6.6 -16.800H-3.600L-2.6 -15.800L-4.2 -10H-8.400Z', c: '#e8b93a', paint: true, mirror: true },
      { d: 'M-18.5 -5.500H-15V5.500H-18.500Z', c: DARK, z: 0, h: 2, w: 1.2 },
      lamp('M-19 -4H-17.400V-1H-19ZM-19 1H-17.400V4H-19Z'),
      { d: 'M-16 -8L-13 -9.500H4L9 -6.500V6.500L4 9.500H-13L-16 8Z', c: PANEL, z: 2.4, h: 3.6, w: 2.6, gloss: 0.450 },
      { d: 'M-8 -7H3L6 -5V5L3 7H-8Z', c: CERAMIC, z: 5.4, h: 1.6, w: 1.8, gloss: 0.5 },
      seam('M-1.5 -7V7M2 -6V6', 0.7),
      ...canopy('M-6.5 -3.600H-12L-14 -2V2L-12 3.600H-6.500Z', 5.6, 'M-12.3 -1.600H-8'),
    ],
    gun: [
      { d: 'M-2 -5H22V5H-2Z', c: IRON, z: 1, h: 5, w: 4.8, dome: true, gloss: 0.7 },
      { d: 'M9 -6.400H12V6.400H9ZM14.5 -6.400H17.500V6.400H14.500Z', c: '#8896ab', z: 2, h: 4.4, w: 3, dome: true, gloss: 0.7 },
      { d: 'M20 -8L22 -9H28L29.5 -7.500V7.500L28 9H22L20 8Z', c: '#6b7a92', z: 1.6, h: 5, w: 3, gloss: 0.650 },
      { d: 'M23.5 -9V-4M26.5 -9V-4M23.5 9V4M26.5 9V4', c: '#11161f', line: 1.1, z: -2 },
    ],
    worn: [...scorch(-9, -13, 3), ...scorch(4, 6, 2.5), ...hole(-8, -12.5, 2.7)],
    torn: [{ d: 'M-20 13L-13 12.500L-10 14.500L-6 13L-3 20H-20Z', cut: true }, ...scorch(-8, 12, 3.8), ...hole(-7, 11.5, 2.8, 1), ...hole(1, -4, 2.6, 2)],
    muzzle: [[30, 0]], vents: [[8, -10.5, -0.9], [8, 10.5, 0.9]],
  },
};

const HULL_BOX = [-21, -20, 21, 20] as const;
const GUN_BOX = [-3, -13, 30, 13] as const;

const EYE = '#fff0f6';

/** 敵人的零件：分開畫才會動，死掉時也是碎成這些零件 */
export const PARTS = {
  // 追獵者：尖頭、鐮刀翅、大顎
  seekerBody: {
    box: [-25, -10, 19, 10],
    parts: [
      { d: 'M-10 -4L-24.5 0L-10 4Z', c: '#5b1230', z: 0, h: 2.2, w: 2.5, dome: true },
      { d: 'M15 0C11 -7 2 -9 -6 -7.500L-15 0L-6 7.500C2 9 11 7 15 0Z', c: '#2a0d20', z: 0, h: 3, w: 4, dome: true },
      { d: 'M-6 -6.500C-11 -5 -16 -2.5 -18.5 0C-16 2.5 -11 5 -6 6.500C-4 2 -4 -2 -6 -6.500Z', c: '#a81b48', z: 1.6, h: 3, w: 4, dome: true, gloss: 0.550 },
      { d: 'M2 -8.600C-3 -9 -7.5 -7.8 -10 -6C-7.5 -2 -7.5 2 -10 6C-7.5 7.8 -3 9 2 8.600C4.5 3 4.5 -3 2 -8.600Z', c: '#cc2456', z: 2.6, h: 3.2, w: 4, dome: true, gloss: 0.550 },
      { d: 'M18 0C15.5 -5.5 9 -9 1.5 -8.600C-1 -8.4 -2.5 -7.5 -3 -6.500C-0.5 -2 -0.5 2 -3 6.500C-2.5 7.5 -1 8.4 1.5 8.600C9 9 15.5 5.5 18 0Z', c: '#f0386e', z: 3.6, h: 3.6, w: 5, dome: true, gloss: 0.6 },
      { d: 'M16 0H0', c: '#ff8fb0', line: 1, z: 0.9 },
      { d: 'M14.5 -1.200L5 -6.300L4 -4.800L6.5 -1.600Z', c: '#1a0512', z: 5, h: 0, mirror: true },
      { d: 'M12.3 -1.900L6 -5.300L7 -2.500Z', c: EYE, glow: 1, z: 5, mirror: true },
    ],
  },
  seekerFin: {
    box: [-15, -14, 8, 4],
    parts: [
      { d: 'M6 2C4 -4 -3 -11 -14 -13C-9.5 -8 -8.5 -3 -7 2Z', c: '#4a0f2a', z: 0, h: 1, w: 1.5 },
      { d: 'M6 2C4 -4 -3 -11 -14 -13C-8 -10 -3 -5 0 2Z', c: '#e2305f', z: 0.8, h: 1.8, w: 1.8, dome: true, gloss: 0.5 },
      { d: 'M-7 1L-10.5 -8M-3.5 1L-7 -7', c: '#a02148', line: 0.7, z: 0.3 },
    ],
  },
  seekerJaw: {
    box: [-3, -5, 11, 4],
    parts: [{ d: 'M-2 1C-1 -4.5 6 -5 9.8 2.800C6 -0.5 3 -0.5 1.5 2Z', c: '#f3d9c9', z: 0, h: 2, w: 2, dome: true, gloss: 0.5 }],
  },
  // 砲手：圓殼、四隻腳、長砲管
  gunnerShell: {
    box: [-19, -17, 15, 17],
    parts: [
      { d: 'M13 -7C10 -14 3 -16.5 -4 -16C-13 -15 -18 -8 -18 0C-18 8 -13 15 -4 16C3 16.5 10 14 13 7Z', c: '#3a2410', z: 0, h: 3, w: 3, dome: true },
      { d: 'M11 -8C8 -13 3 -14.5 -3 -14.200C-11 -13.5 -15.5 -7.5 -15.5 0C-15.5 7.5 -11 13.5 -3 14.200C3 14.5 8 13 11 8L6 4.500V-4.500Z', c: '#d9982a', z: 2, h: 6, w: 9, dome: true, gloss: 0.7 },
      { d: 'M-15.5 0H-3M-12 -9L-2 -3M-12 9L-2 3M-1 -14V-4M-1 14V4', c: '#6d4310', line: 1.1, z: -1.2 },
      { d: 'M-8.5 -12.500L-6.5 -9.500L-10.5 -8ZM-15 -4L-11.5 -4.500L-13 -1Z', c: '#ffe0a0', z: 5, h: 1.4, w: 1, mirror: true },
      { d: dot(-1, 0, 5.4), c: '#24160c', z: 6.5, h: 0.5, w: 1 },
      { d: dot(-1, 0, 3.7), c: '#ffd057', z: 7, h: 1.6, w: 3, dome: true, gloss: 1, glow: 0.350 },
      { d: 'M9.5 -11.500L6.5 -8.500L10 -7.500Z', c: '#fff3cf', glow: 1, z: 6, mirror: true },
    ],
  },
  gunnerBarrel: {
    box: [-3, -7, 24, 7],
    parts: [
      { d: 'M-2 -3.600H15V3.600H-2Z', c: '#5b4630', z: 0, h: 3.6, w: 3.5, dome: true, gloss: 0.7 },
      { d: 'M2 -4.500H5V4.500H2ZM8 -4.500H11V4.500H8Z', c: '#b98127', z: 0.8, h: 3.2, w: 2.5, dome: true, gloss: 0.6 },
      { d: 'M14 -4L22 -6.500V6.500L14 4Z', c: '#e2a53a', z: 0.6, h: 4, w: 3.5, dome: true, gloss: 0.7 },
      { d: 'M21 -5.200V5.2', c: '#1d0f08', line: 2, z: -1.5 },
    ],
  },
  gunnerLeg: {
    box: [-3, -5, 14, 5],
    parts: [
      { d: 'M-2 -2.500L6 -3.500L8.5 -1L6 2L-2 2.500Z', c: '#8a5c1c', z: 0, h: 2.2, w: 2, dome: true, gloss: 0.5 },
      { d: 'M6 -3.600L13.5 -0.500L12 4.500L10 1.500L6 1Z', c: '#e0a43c', z: 0.5, h: 1.8, w: 1.6, dome: true, gloss: 0.5 },
    ],
  },
  // 裂核：三片甲殼包著核心
  splitterPlate: {
    box: [-2, -24, 31, 24],
    parts: [
      { d: 'M5 -6L13 -21.500C21 -18 27 -9 27 0C27 9 21 18 13 21.500L5 6L7 0Z', c: '#241046', z: 0, h: 3, w: 2.5 },
      { d: 'M8 -6.500L14 -19C20.5 -15.5 24.8 -8 24.8 0C24.8 8 20.5 15.5 14 19L8 6.500L9.5 0Z', c: '#7b57e0', z: 2, h: 5, w: 7, dome: true, gloss: 0.6 },
      { d: 'M22 -4L30.5 0L22 4L20 0Z', c: '#d9ccff', z: 5, h: 2.5, w: 2.5, dome: true, gloss: 0.5 },
      { d: 'M17.5 -16.500L24.5 -17.500L21.5 -11Z', c: '#c4b1ff', z: 3, h: 1.8, w: 1.5, dome: true, mirror: true },
      { d: 'M12 -15.500L15 -7M12 15.500L15 7', c: '#3a1f80', line: 1.1, z: -1.3 },
      { d: oval(14.5, 0, 3.3, 5), c: '#170830', z: 6.5 },
      { d: oval(14.8, 0, 1.5, 3.7), c: '#f1e8ff', glow: 1, z: 6.5 },
    ],
  },
  splitterCore: {
    box: [-12, -12, 12, 12],
    parts: [
      { d: dot(0, 0, 11), c: '#1a0a38', z: 0, h: 3, w: 6, dome: true },
      { d: dot(0, 0, 8), c: '#b48bff', z: 2, h: 5, w: 8, dome: true, gloss: 0.8, glow: 0.550 },
      { d: 'M-7 -2C-3 -4 0 1 6 -3M-4 6C-2 2 3 4 5 3M-1 -7C0 -3 -3 -1 -2 2', c: '#5a2fc0', line: 1.1, z: -0.5, glow: 0.3 },
    ],
  },
  mini: {
    box: [-11, -15, 16, 15],
    parts: [
      { d: 'M-8.5 -5L-4 -13.500C5 -11.5 10.5 -6 10.5 0C10.5 6 5 11.5 -4 13.500L-8.5 5L-6.5 0Z', c: '#2a1452', z: 0, h: 2.5, w: 2.5, dome: true },
      { d: 'M-6 -5L-3 -11C4 -9.5 8.7 -5 8.7 0C8.7 5 4 9.5 -3 11L-6 5L-4.5 0Z', c: '#9a7bff', z: 1.6, h: 3.8, w: 5, dome: true, gloss: 0.6 },
      { d: 'M7 -3.200L15 0L7 3.200L5.5 0Z', c: '#e6dcff', z: 4, h: 2, w: 2, dome: true, gloss: 0.5 },
      { d: oval(0.8, 0, 3.4, 5), c: '#170830', z: 5 },
      { d: oval(1.2, 0, 1.9, 3.5), c: '#f6f0ff', glow: 1, z: 5 },
    ],
  },
  // 頭目從黑洞裡伸出來的爪子
  claw: {
    box: [-3, -9, 38, 10],
    parts: [
      { d: 'M-2 -5C8 -9 22 -8 37 8C24 2 12 3 -2 5Z', c: '#1b0a1e', z: 0, h: 3, w: 3.5, dome: true, gloss: 0.7 },
      { d: 'M0 -4C6 -6.5 11 -6.8 15 -6L12 0.500L0 3Z', c: '#8a2f7d', z: 2, h: 3, w: 4, dome: true, gloss: 0.7 },
      { d: 'M14 -6C20 -4.5 25 -1.5 28.5 1.500L20 1L12.5 1Z', c: '#c652ad', z: 2, h: 2.6, w: 3.5, dome: true, gloss: 0.8 },
      { d: 'M27 -0.500C31 2 34.5 5 37 8C32 5 28 3 23 1.600Z', c: '#ffd9f6', z: 2, h: 1.5, w: 1.5, dome: true, gloss: 0.6 },
    ],
  },
  // 船掉下來的裝甲片
  scrap: {
    box: [-6, -5, 6, 5],
    parts: [
      { d: 'M-5.5 -1L-1 -4.5L5.5 -2.5L3 1L4 4L-3 3Z', c: CERAMIC, z: 0, h: 1.8, w: 1.6, gloss: 0.4 },
      { d: 'M-1 -4.5L5.5 -2.5L4.2 -0.6L-2.5 -3.3Z', c: '#19b9d6', paint: true },
    ],
  },
  mine: {
    box: [-13, -13, 13, 13],
    parts: [
      { d: 'M-1.8 -7L0 -12.500L1.8 -7ZM-1.8 7L0 12.500L1.8 7ZM-7 -1.800L-12.5 0L-7 1.800ZM7 -1.800L12.5 0L7 1.800Z', c: '#8896ab', z: 0, h: 2, w: 1.5, gloss: 0.7 },
      { d: dot(0, 0, 8.8), c: '#5b6a84', z: 0, h: 7, w: 8, dome: true, gloss: 0.7 },
      { d: 'M-8.8 0H8.8', c: '#dfe6ee', line: 2.4, z: 0 },
      { d: dot(0, 0, 3.8), c: '#0c1a2a', z: 7 },
    ],
  },
  crystal: {
    box: [-7, -10, 7, 10],
    parts: [
      { d: 'M0 -9.500L5.8 0L0 9.500L-5.8 0Z', c: '#3fdc8c', z: 0, h: 7, w: 5, gloss: 1, glow: 0.350 },
      { d: 'M0 -5.500L2.8 0L0 5.500L-2.8 0Z', c: '#c9ffe1', glow: 0.8, paint: true },
    ],
  },
} satisfies Record<string, Model>;

/** 殘骸：沿著鋸齒切開、眼睛熄掉、甲殼燻黑，不會被看成活的 */
function wreck(m: Model, keep: string): Model {
  const parts = m.parts.filter((p) => !p.glow).map((p) => (p.c ? { ...p, c: soot(p.c) } : p));
  return { box: m.box, parts: [...parts, { d: `M-60 -60H60V60H-60Z${keep}`, cut: true }] };
}
const soot = (c: string): string => `#${[1, 3, 5].map((i, k) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.55 + [14, 14, 18][k]!).toString(16).padStart(2, '0')).join('')}`;
// 保留的範圍以相反方向繞，和外框相減後剩下的就是要挖掉的部分
const WRECKS = {
  seekerHead: wreck(PARTS.seekerBody, 'M3 -30L-1 -5L4 -1L0 4L5 30H40V-30Z'),
  seekerTail: wreck(PARTS.seekerBody, 'M1 -30L-3 -5L2 -1L-2 4L3 30H-40V-30Z'),
  shellHalf: wreck(PARTS.gunnerShell, 'M-40 -1L-12 1L-7 -3L-2 1L4 -2L9 1L40 -1V-40H-40Z'),
  coreHalf: wreck(PARTS.splitterCore, 'M-40 -1L-6 1L-2 -3L3 1L7 -2L40 0V-40H-40Z'),
  miniHalf: wreck(PARTS.mini, 'M-40 -1L-6 1L-2 -2L3 1L7 -1L40 0V-40H-40Z'),
} satisfies Record<string, Model>;
export type PartId = keyof typeof PARTS | keyof typeof WRECKS;
const modelOf = (id: PartId): Model => ({ ...PARTS, ...WRECKS })[id];
const PART_IDS = [...Object.keys(PARTS), ...Object.keys(WRECKS)] as PartId[];

/** 爆開時各種敵人碎成哪些零件：零件、相對位置（往前、往側）、角度、鏡射 */
type Piece = readonly [id: PartId, x: number, y: number, rot: number, mirror?: boolean];
export const PIECES: Record<'seeker' | 'gunner' | 'splitter' | 'mini', Piece[]> = {
  seeker: [['seekerHead', 4, 0, 0], ['seekerTail', -6, 0, 0], ['seekerFin', -2, -7, 0], ['seekerFin', -2, 7, 0, true], ['seekerJaw', 13, -4, 0], ['seekerJaw', 13, 4, 0, true]],
  gunner: [['shellHalf', 0, -5, 0], ['shellHalf', 0, 5, 0, true], ['gunnerBarrel', 8, 0, 0], ['gunnerLeg', 8, -12, -0.9], ['gunnerLeg', 8, 12, 0.9, true], ['gunnerLeg', -10, -12, -2.3, true], ['gunnerLeg', -10, 12, 2.3]],
  // 三片甲殼變成三隻碎核，所以只剩核心和尖角
  splitter: [['coreHalf', 0, -4, 0], ['coreHalf', 0, 4, 0, true], ['seekerJaw', 16, 0, 0], ['seekerJaw', -8, 14, 2.1], ['seekerJaw', -8, -14, -2.1]],
  mini: [['miniHalf', 0, -4, 0], ['miniHalf', 0, 4, 0, true]],
};

export interface ShipSprites {
  hull: [Sprite, Sprite, Sprite];
  gun: Sprite;
}

/** 依目前的縮放烘焙，用到才算；scale 變很多時整批重來 */
export class Kit {
  readonly s: number;
  private parts = new Map<PartId, Sprite>();
  private ships = new Map<string, Sprite>();

  constructor(s: number) {
    this.s = s;
  }

  part(id: PartId): Sprite {
    let p = this.parts.get(id);
    if (!p) this.parts.set(id, (p = new Sprite(modelOf(id), this.s)));
    return p;
  }

  hull(id: ShipId, damage: number): Sprite {
    const key = id + damage;
    let p = this.ships.get(key);
    if (!p) this.ships.set(key, (p = new Sprite(hullModel(id, damage), this.s)));
    return p;
  }

  gun(id: ShipId): Sprite {
    const key = `${id}g`;
    let p = this.ships.get(key);
    if (!p) this.ships.set(key, (p = new Sprite({ box: GUN_BOX, parts: SHIP_MODELS[id].gun }, this.s)));
    return p;
  }

  /** 船身和砲可以畫了嗎 */
  ready(ship: ShipId): boolean {
    return this.hull(ship, 0).ready && this.gun(ship).ready;
  }

  /** 趁空檔先算一點；全部算完回傳 false */
  warm(ship: ShipId): boolean {
    const todo = [() => this.hull(ship, 0), () => this.gun(ship), ...PART_IDS.map((id) => () => this.part(id)), () => this.hull(ship, 1), () => this.hull(ship, 2)];
    // 先讓每樣東西都畫得出來，再補齊各個光線角度
    for (const get of todo) if (!get().ready) return get().warm();
    for (const get of todo) if (get().warm()) return true;
    return false;
  }
}

export function hullModel(id: ShipId, damage = 0): Model {
  const m = SHIP_MODELS[id];
  return { box: HULL_BOX, parts: [...m.hull, ...(damage > 0 ? m.worn : []), ...(damage > 1 ? m.torn : [])] };
}

const stills = new Map<string, [Sprite, Sprite]>();
/** 選船和成績圖用的大圖 */
export function shipStill(id: ShipId, s: number, rot = 0): [gun: Sprite, hull: Sprite] {
  const key = `${id}/${s}/${rot}`;
  let p = stills.get(key);
  if (!p) stills.set(key, (p = [new Sprite({ box: GUN_BOX, parts: SHIP_MODELS[id].gun }, s, rot), new Sprite(hullModel(id), s, rot)]));
  return p;
}
