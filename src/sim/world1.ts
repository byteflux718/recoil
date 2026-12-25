import type { Block, BlockKind, ByShip, Level } from './levels.ts';

/** 第一個世界「漂流帶」。每關的點子、解法和怎麼調，見 docs/LEVELS.md。 */

const box = (kind: BlockKind, x: number, y: number, w: number, h: number, hp?: number): Block =>
  ({ at: 'box', kind, x, y, w, h, ...(hp ? { hp } : {}) });
const bar = (kind: BlockKind, x: number, y: number, x1: number, y1: number, r = 12): Block => ({ at: 'bar', kind, x, y, x1, y1, r });
const by = (comet: number, puck: number, flare: number, hammer: number): ByShip => ({ comet, puck, flare, hammer });
const line = (x0: number, y0: number, x1: number, y1: number, n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / (n - 1)), Math.round(y0 + ((y1 - y0) * i) / (n - 1))]);

/** 場地都用同一個大小，和每日挑戰相同：一眼看得完，不需要鏡頭 */
const size = { world: 1, w: 1040, h: 560 } as const;

export const WORLD1: readonly Level[] = [
  {
    ...size, id: 'w1-1', no: 1, name: '反方向', hint: '想去哪邊，就往反方向開槍。', kind: 'lesson', scene: 'isles',
    start: [120, 200], goal: { kind: 'exit', x: 930, y: 440, need: 8 },
    stars: [{ kind: 'clear' }, { kind: 'time', max: 25 }, { kind: 'shots', max: by(130, 48, 240, 34) }],
    upgrades: false, heavy: false, ammo: null, ease: 0, threat: 0,
    blocks: [box('wall', 330, 0, 36, 300), box('wall', 670, 260, 36, 300)],
    gems: [[250, 80], [90, 470], [250, 470], [518, 470], [518, 90], [690, 120], [950, 90], [800, 470]],
  },
  {
    ...size, id: 'w1-2', no: 2, name: '越打越遠', hint: '打它的時候，你正在離開它。', kind: 'action', scene: 'ringed',
    start: [520, 280], goal: { kind: 'clear' },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 28 }],
    upgrades: true, heavy: true, ammo: null, ease: 0, threat: 4, blocks: [],
    script: [
      { wait: 1, foes: [['seeker', 900, 200], ['seeker', 940, 280], ['seeker', 900, 360]] },
      { wait: 7, foes: [['seeker', 140, 200], ['seeker', 100, 280], ['seeker', 140, 360]] },
      { wait: 8, foes: [['seeker', 420, 70], ['seeker', 520, 60], ['seeker', 620, 70]] },
      { wait: 8, foes: [['seeker', 420, 490], ['seeker', 520, 500], ['seeker', 620, 490]] },
      { wait: 8, foes: [['seeker', 940, 120], ['seeker', 940, 440], ['seeker', 100, 120], ['seeker', 100, 440]] },
    ],
  },
  {
    ...size, id: 'w1-3', no: 3, name: '煞車', hint: '往前進的方向開槍，就停得下來。', kind: 'action', scene: 'rocks',
    start: [80, 85], goal: { kind: 'exit', x: 950, y: 475 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 22 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.1, threat: 8,
    blocks: [
      box('wall', 0, 170, 800, 26), box('wall', 240, 364, 800, 26),
      box('spikes', 1012, 30, 28, 300), box('spikes', 0, 230, 28, 300),
    ],
    gems: [...line(240, 85, 760, 85, 4), ...line(800, 280, 280, 280, 4), ...line(280, 475, 780, 475, 4)],
    script: [
      { wait: 7, foes: [['seeker', 940, 280]] },
      { wait: 6, foes: [['seeker', 940, 90], ['seeker', 100, 85]] },
      { wait: 9, foes: [['seeker', 900, 280], ['seeker', 500, 85]] },
    ],
  },
  {
    ...size, id: 'w1-4', no: 4, name: '撞牆轉彎', hint: '子彈就是燃料。讓牆幫你轉彎。', kind: 'puzzle', scene: 'wreck',
    start: [90, 475], goal: { kind: 'exit', x: 690, y: 280, need: 3 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'shots', max: by(76, 25, 172, 23) }],
    upgrades: false, heavy: false, ammo: by(95, 31, 215, 29), ease: 0.4, threat: 0,
    blocks: [
      box('wall', 210, 166, 590, 28), box('wall', 210, 366, 590, 28), box('wall', 772, 166, 28, 228),
      bar('wall', 880, 560, 1040, 400, 14), bar('wall', 1040, 160, 880, 0, 14), bar('wall', 160, 0, 0, 160, 14),
      box('spikes', 800, 200, 24, 160),
    ],
    gems: [[500, 475], [930, 280], [500, 82]],
  },
  {
    ...size, id: 'w1-5', no: 5, name: '逆風', hint: '往風吹去的方向開槍，才頂得住。', kind: 'action', scene: 'whale',
    start: [420, 280], goal: { kind: 'survive', seconds: 35 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'shards', min: 14 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.3, threat: 16,
    blocks: [box('spikes', 1012, 40, 28, 480)],
    winds: [{ x: 0, y: 0, w: 1040, h: 560, vx: 65, vy: 0 }],
    script: [
      { wait: 1, foes: [['seeker', 880, 180], ['seeker', 880, 380]] },
      { wait: 5, foes: [['gunner', 900, 280]] },
      { wait: 5, foes: [['seeker', 880, 100], ['seeker', 880, 460], ['seeker', 900, 280]] },
      { wait: 6, foes: [['gunner', 860, 120], ['seeker', 860, 440]] },
      { wait: 6, foes: [['seeker', 140, 280], ['seeker', 880, 200], ['seeker', 880, 360]] },
    ],
    loop: true,
  },
  {
    ...size, id: 'w1-6', no: 6, name: '拆出一條路', hint: '箱子打得破。打完記得轉身飛過去。', kind: 'action', scene: 'town',
    start: [100, 280], goal: { kind: 'exit', x: 960, y: 100 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 30 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.4, threat: 22,
    blocks: [
      box('wall', 280, 0, 34, 200), box('wall', 280, 360, 34, 200), box('crate', 277, 200, 40, 80), box('crate', 277, 280, 40, 80),
      box('wall', 540, 180, 34, 380), box('crate', 537, 20, 40, 80), box('crate', 537, 100, 40, 80),
      box('wall', 790, 0, 34, 380), box('crate', 787, 380, 40, 80), box('crate', 787, 460, 40, 80),
    ],
    script: [
      { wait: 1, foes: [['seeker', 60, 80], ['seeker', 60, 480]] },
      { wait: 4, foes: [['gunner', 430, 470], ['seeker', 430, 280]] },
      { wait: 12, foes: [['seeker', 60, 280], ['gunner', 680, 120]] },
      { wait: 8, foes: [['splitter', 680, 420], ['seeker', 60, 280], ['gunner', 930, 300]] },
      { wait: 9, foes: [['gunner', 930, 420], ['seeker', 430, 280], ['seeker', 60, 120]] },
    ],
  },
  {
    ...size, id: 'w1-7', no: 7, name: '一發當兩發', hint: '子彈從橡皮牆彈回來，會再推你一次。', kind: 'puzzle', scene: 'isles',
    start: [100, 440], goal: { kind: 'exit', x: 100, y: 100, need: 2 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'shots', max: by(80, 28, 190, 24) }],
    upgrades: false, heavy: false, ammo: by(110, 40, 250, 34), ease: 0.5, threat: 0,
    blocks: [
      box('wall', 200, 210, 200, 350), box('wall', 640, 0, 200, 350),
      box('spikes', 215, 186, 170, 24), box('spikes', 655, 350, 170, 24),
      box('bumper', 20, 536, 160, 24), box('bumper', 0, 20, 24, 170), box('bumper', 430, 0, 180, 24),
      box('bumper', 400, 380, 24, 160), box('bumper', 860, 536, 160, 24),
      box('bumper', 860, 0, 160, 24), box('bumper', 1016, 380, 24, 160), box('bumper', 430, 536, 180, 24),
      box('bumper', 616, 20, 24, 170), box('bumper', 40, 0, 140, 24),
    ],
    gems: [[520, 440], [940, 110]],
  },
  {
    ...size, id: 'w1-8', no: 8, name: '推一把', hint: '打貨艙不會壞，它會跑得更快。', kind: 'action', scene: 'rocks',
    start: [90, 330], goal: { kind: 'escort', path: [[70, 440], [430, 440], [430, 130], [970, 130]], speed: 22, hp: 6 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 38 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.6, threat: 20,
    blocks: [box('wall', 180, 190, 140, 140), box('wall', 560, 260, 300, 120)],
    script: [
      { wait: 2, foes: [['seeker', 560, 500], ['seeker', 420, 50]] },
      { wait: 6, foes: [['gunner', 700, 470], ['seeker', 960, 60]] },
      { wait: 7, foes: [['seeker', 80, 70], ['seeker', 960, 460]] },
      { wait: 7, foes: [['splitter', 940, 460], ['seeker', 700, 50]] },
      { wait: 8, foes: [['gunner', 80, 100], ['seeker', 520, 500], ['seeker', 960, 300]] },
    ],
    loop: true,
  },
  {
    ...size, id: 'w1-9', no: 9, name: '隔牆開火', hint: '子彈和你都能穿過傳送門。', kind: 'action', scene: 'ringed',
    start: [120, 280], goal: { kind: 'clear' },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 48 }],
    upgrades: true, heavy: true, ammo: null, ease: 0.75, threat: 42,
    blocks: [box('wall', 503, 0, 34, 560)],
    portals: [{ a: [420, 130], b: [620, 430] }, { a: [420, 430], b: [620, 130] }],
    script: [
      { wait: 1, foes: [['gunner', 900, 130], ['gunner', 900, 430], ['seeker', 960, 280]] },
      { wait: 7, left: 1, foes: [['seeker', 960, 280], ['seeker', 860, 200], ['seeker', 860, 360], ['seeker', 80, 80]] },
      { wait: 7, left: 1, foes: [['splitter', 900, 280], ['gunner', 940, 100], ['gunner', 940, 460]] },
      { wait: 10, foes: [['splitter', 100, 280], ['gunner', 90, 90], ['gunner', 90, 470], ['seeker', 960, 280]] },
      { wait: 9, foes: [['seeker', 960, 160], ['seeker', 960, 400], ['seeker', 80, 160], ['seeker', 80, 400], ['splitter', 780, 280], ['gunner', 940, 280]] },
    ],
  },
  {
    ...size, id: 'w1-10', no: 10, name: '奇點', hint: '箱子擋得住爆炸，但只能擋幾次。', kind: 'boss', scene: 'storm',
    start: [150, 280], goal: { kind: 'boss', hp: 105 },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 60 }],
    upgrades: true, heavy: true, ammo: null, ease: 1, threat: 34,
    blocks: [box('crate', 175, 90, 56, 90, 14), box('crate', 809, 90, 56, 90, 14), box('crate', 175, 380, 56, 90, 14), box('crate', 809, 380, 56, 90, 14)],
    script: [
      { wait: 4, foes: [['seeker', 80, 60], ['seeker', 960, 60]] },
      { wait: 5, foes: [['seeker', 80, 500], ['seeker', 960, 500]] },
      { wait: 5, foes: [['seeker', 520, 50], ['seeker', 960, 280]] },
    ],
    loop: true,
  },
];
