import type { Tint } from './effects.ts';
import { halo } from './blackhole.ts';
import { Noise, rgb, sheet, smooth } from './noise.ts';
import { COLOR } from './palette.ts';

/** 子彈、火焰、煙霧這些不需要打光的小圖。每一種先畫好一張，遊戲中只貼圖。 */
type Draw = (g: CanvasRenderingContext2D) => void;

export interface Stamp {
  c: HTMLCanvasElement;
  /** 世界單位的範圍 */
  x: number; y: number; w: number; h: number;
}

const TINTS: Record<Tint, [hot: string, body: string]> = {
  seeker: ['#fff0f4', '#e23a6c'], gunner: ['#fffbe6', '#e09a2c'], splitter: ['#f6f0ff', '#7f58e6'], mini: ['#efe8ff', '#8163dd'],
  boss: ['#ffe6fa', '#b83a9c'], blue: ['#bdeeff', '#2473cf'], fire: ['#7cc8ff', '#2a49e8'], smoke: ['#5a6473', '#39414f'], threat: ['#ffe9c8', '#e0492a'],
};

const PUFF = 60;
const STAGES = 4;
const TURNS = 8;
/** 一團火雲從白熱到變成暗煙的四個階段，上下兩排是不同形狀。畫的時候只貼一張，不用疊圖也不用旋轉 */
function cloud(hot: string, body: string): HTMLCanvasElement {
  const [c, g] = sheet(PUFF * STAGES, PUFF * 2, true);
  const [a, b, ash, soot] = [rgb(hot), rgb(body), rgb('#4f5866'), rgb('#232933')];
  for (let shape = 0; shape < 2; shape++) {
    const n = new Noise(31 + shape * 9);
    for (let stage = 0; stage < STAGES; stage++) {
      // 0 是剛爆開，1 是散掉前
      const age = stage / (STAGES - 1);
      const burnt = smooth(0.2, 0.95, age);
      const img = g.createImageData(PUFF, PUFF);
      for (let y = 0, i = 0; y < PUFF; y++) {
        for (let x = 0; x < PUFF; x++, i += 4) {
          const u = (x + 0.5) / PUFF * 2 - 1;
          const v = (y + 0.5) / PUFF * 2 - 1;
          const r = Math.hypot(u, v);
          const f = n.fbm(u * 2.6 + 9, v * 2.6 + 9, 4);
          const d = 1 - r - (f - 0.5) * 1.3 - 0.1 - age * 0.12;
          const heat = smooth(0.05 + age * 0.5, 0.6 + age * 0.5, d + (n.at(u * 5 + 30, v * 5 + 30) - 0.5) * 0.3);
          // 左上受光、右下暗，煙才有體積
          const shade = 0.75 + 0.4 * smooth(0.7, -0.7, u + v + (f - 0.5));
          for (let k = 0; k < 3; k++) {
            const fire = b[k]! + (a[k]! - b[k]!) * heat;
            const smoke = soot[k]! + (ash[k]! - soot[k]!) * f;
            img.data[i + k] = (fire + (smoke - fire) * burnt) * shade;
          }
          img.data[i + 3] = smooth(0, 0.5, d) * smooth(1, 0.75, r) * (235 - age * 60);
        }
      }
      g.putImageData(img, stage * PUFF, shape * PUFF);
    }
  }
  return c;
}

/** 細長的火焰，從原點往右噴 */
const flame = (len: number, wide: number, colors: [string, string, string]): Draw => (g) => {
  const lick = (l: number, w: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(-1, -w * 0.45);
    g.bezierCurveTo(l * 0.18, -w * 1.15, l * 0.5, -w * 0.75, l * 0.72, -w * 0.5);
    g.quadraticCurveTo(l * 0.62, -w * 0.3, l, 0);
    g.quadraticCurveTo(l * 0.62, w * 0.3, l * 0.8, w * 0.42);
    g.bezierCurveTo(l * 0.5, w * 0.75, l * 0.18, w * 1.15, -1, w * 0.45);
    g.closePath();
    g.fill();
  };
  g.globalAlpha = 0.5;
  lick(len, wide, colors[0]);
  g.globalAlpha = 0.85;
  lick(len * 0.76, wide * 0.7, colors[1]);
  g.globalAlpha = 1;
  lick(len * 0.5, wide * 0.4, colors[2]);
};

/** 曳光彈：頭亮尾淡，深色邊緣讓它在亮背景上也看得到 */
const tracer = (len: number, r: number, mid: string, core: string): Draw => (g) => {
  const body = (l: number, w: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(-l, 0);
    g.quadraticCurveTo(-l * 0.4, -w, 0, -w);
    g.arc(0, 0, w, -Math.PI / 2, Math.PI / 2);
    g.quadraticCurveTo(-l * 0.4, w, -l, 0);
    g.fill();
  };
  const fade = g.createLinearGradient(-len, 0, r, 0);
  fade.addColorStop(0, `${mid}00`);
  fade.addColorStop(0.55, `${mid}cc`);
  fade.addColorStop(1, mid);
  body(len, r + 1.1, '#06122080');
  body(len, r, fade);
  body(len * 0.5, r * 0.55, core);
};

const ART = {
  bolt: { box: [-30, -7, 7, 7], draw: tracer(26, 4.2, '#2fc4ef', '#f2feff') },
  /** 冰壺：又短又重的石塊彈 */
  slug: {
    box: [-30, -10, 11, 10],
    draw: (g) => {
      tracer(26, 7, '#2f7fd6', '#6fc3ff')(g);
      g.fillStyle = '#0a1a2c';
      g.fill(new Path2D('M8.6 0L4.3 -7.400H-4.300L-8.6 0L-4.3 7.400H4.300Z'));
      g.fillStyle = '#cfe2f2';
      g.fill(new Path2D('M7.2 0L3.6 -6.200H-3.600L-7.2 0L-3.6 6.200H3.600Z'));
      g.fillStyle = '#ffffff';
      g.fill(new Path2D('M-7.2 0L-3.6 -6.200H3.600L1.5 -2.600H-1.500L-3 0Z'));
      g.fillStyle = '#3f8fe8';
      g.fill(new Path2D('M3 0L1.5 -2.600H-1.500L-3 0L-1.5 2.600H1.500Z'));
    },
  },
  /** 重錘：砲彈本體加前方的震波。以半徑 18 畫 */
  shell: {
    box: [-74, -26, 28, 26],
    draw: (g) => {
      tracer(70, 15, '#2a86cc', '#8fe3ff')(g);
      g.fillStyle = '#0b1522';
      g.fill(new Path2D('M19 0C15 -8 7 -12.5 -3 -12.500H-15V12.500H-3C7 12.5 15 8 19 0Z'));
      g.fillStyle = '#c9d5e0';
      g.fill(new Path2D('M17 0C13.5 -7 6 -11 -3 -11H-13.500V11H-3C6 11 13.5 7 17 0Z'));
      g.fillStyle = '#ffffff';
      g.fill(new Path2D('M15 -2.500C11.5 -7.5 5 -9.5 -3 -9.500H-12V-4H-3C4 -4 10 -3.5 15 -2.500Z'));
      g.fillStyle = '#f0c94b';
      g.fill(new Path2D('M-9 -11H-5V11H-9Z'));
      g.strokeStyle = '#aef4ff';
      g.lineWidth = 2.4;
      g.globalAlpha = 0.8;
      g.stroke(new Path2D('M10 -20C19 -14 24 -7 25 0C24 7 19 14 10 20'));
    },
  },
  seek: {
    box: [-24, -7, 8, 7],
    draw: (g) => {
      tracer(20, 3.2, COLOR.shard, '#f0fff6')(g);
      g.fillStyle = COLOR.shard;
      g.fill(new Path2D('M-2 -2L-9 -6.500L-6 -1.500ZM-2 2L-9 6.500L-6 1.500Z'));
      g.fillStyle = '#ffffff';
      g.fill(new Path2D('M7 0L0 -3.500L-3 0L0 3.500Z'));
    },
  },
  /** 重擊：以半徑 10 畫，再依實際半徑縮放 */
  heavy: {
    box: [-62, -16, 16, 16],
    draw: (g) => {
      const fade = g.createLinearGradient(-60, 0, 10, 0);
      fade.addColorStop(0, '#2f9fe600');
      fade.addColorStop(0.6, '#35b9f099');
      fade.addColorStop(1, '#8ff1ff');
      g.fillStyle = fade;
      g.fill(new Path2D('M-60 0C-36 -4 -20 -11 -2 -11.500A11.5 11.5 0 0 1 -2 11.500C-20 11 -36 4 -60 0Z'));
      g.fillStyle = '#c9faff';
      g.fill(new Path2D('M-34 0C-20 -3 -10 -8 0 -8A8 8 0 0 1 0 8C-10 8 -20 3 -34 0Z'));
      g.fillStyle = '#ffffff';
      g.fill(new Path2D('M11 0L3 -6L-12 0L3 6Z'));
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.6;
      g.stroke(new Path2D('M4 -13.500C10 -10 13.5 -5 13.5 0C13.5 5 10 10 4 13.5'));
    },
  },
  /** 敵彈：帶刺的圓珠。白熱核心、橘紅外殼、深色描邊，全場最亮 */
  enemy: {
    box: [-19, -19, 19, 19],
    draw: (g) => {
      const light = g.createRadialGradient(0, 0, 6, 0, 0, 18);
      light.addColorStop(0, `${COLOR.threat}aa`);
      light.addColorStop(0.5, `${COLOR.threat}38`);
      light.addColorStop(1, `${COLOR.threat}00`);
      g.fillStyle = light;
      g.beginPath();
      g.arc(0, 0, 18, 0, 7);
      g.fill();
      const star = (r0: number, r1: number) => {
        g.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const r = i % 2 ? r0 : r1;
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
      };
      const disc = (r: number, c: string) => {
        g.fillStyle = c;
        g.beginPath();
        g.arc(0, 0, r, 0, 7);
        g.fill();
      };
      g.fillStyle = '#1c0505';
      star(9.4, 13.5);
      disc(9.8, '#1c0505');
      g.fillStyle = COLOR.threat;
      star(7, 11.6);
      disc(8.5, COLOR.threat);
      disc(6.2, '#ff9a4d');
      disc(4.7, '#fffbe8');
    },
  },
  jet: { box: [-3, -10, 50, 10], draw: flame(46, 8, ['#2f7fe0', '#6fe6ff', '#ffffff']) },
  /** 噴口裡的火苗，火舌用紫藍色 */
  torch: { box: [-3, -12, 50, 12], draw: flame(44, 9, ['#4f4fe8', '#7fb6ff', '#ffffff']) },
} satisfies Record<string, { box: [number, number, number, number]; draw: Draw }>;
export type ArtId = keyof typeof ART;

export class FxArt {
  private s: number;
  private stamps = new Map<ArtId, Stamp>();
  private clouds = new Map<Tint, HTMLCanvasElement>();
  private halos = new Map<string, HTMLCanvasElement>();
  private red: HTMLCanvasElement | null = null;

  constructor(s: number) {
    this.s = s;
  }

  stamp(id: ArtId): Stamp {
    let p = this.stamps.get(id);
    if (!p) {
      const { box: [x0, y0, x1, y1], draw } = ART[id];
      const [c, g] = sheet((x1 - x0) * this.s, (y1 - y0) * this.s);
      g.setTransform(c.width / (x1 - x0), 0, 0, c.height / (y1 - y0), (-x0 * c.width) / (x1 - x0), (-y0 * c.height) / (y1 - y0));
      draw(g);
      this.stamps.set(id, (p = { c, x: x0, y: y0, w: x1 - x0, h: y1 - y0 }));
    }
    return p;
  }

  private pearls = new Map<number, HTMLCanvasElement>();
  /**
   * 敵彈：數量最多，所以照螢幕像素大小先畫好轉動的八格，之後直接對齊像素貼上，不旋轉也不縮放。
   * k 是一單位幾個螢幕像素。
   */
  pearl(k: number): HTMLCanvasElement {
    let c = this.pearls.get(k);
    if (!c) {
      const size = Math.ceil(38 * k);
      const [canvas, g] = sheet(size * TURNS, size);
      for (let i = 0; i < TURNS; i++) {
        g.setTransform(k, 0, 0, k, (i + 0.5) * size, size / 2);
        // 六根刺，轉 60 度就回到原樣；順便一脹一縮
        g.rotate((i / TURNS) * (Math.PI / 3));
        const puls = 1 + 0.07 * Math.sin((i / TURNS) * Math.PI * 2);
        g.scale(puls, puls);
        ART.enemy.draw(g);
      }
      this.pearls.set(k, (c = canvas));
    }
    return c;
  }
  static readonly turns = TURNS;

  /** 以 (x,y) 為中心貼一團雲；age 從 0 到 1，shape 是 0 或 1 */
  puff(ctx: CanvasRenderingContext2D, t: Tint, age: number, shape: number, x: number, y: number, r: number): void {
    const stage = Math.min(STAGES - 1, Math.max(0, Math.floor(age * STAGES)));
    ctx.drawImage(this.cloud(t), stage * PUFF, shape * PUFF, PUFF, PUFF, x - r, y - r, r * 2, r * 2);
  }

  private cloud(t: Tint): HTMLCanvasElement {
    let c = this.clouds.get(t);
    if (!c) this.clouds.set(t, (c = cloud(...TINTS[t])));
    return c;
  }

  halo(color: string): HTMLCanvasElement {
    let c = this.halos.get(color);
    if (!c) this.halos.set(color, (c = halo(color)));
    return c;
  }

  /** 受擊與瀕死時的紅色邊緣 */
  vignette(): HTMLCanvasElement {
    if (!this.red) {
      const [c, g] = sheet(128, 128);
      const grad = g.createRadialGradient(64, 64, 38, 64, 64, 90);
      grad.addColorStop(0, '#d8203800');
      grad.addColorStop(1, '#d82038');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      this.red = c;
    }
    return this.red;
  }

  /** 先畫好戰鬥中一定會用到的，第一次爆炸才不會頓 */
  warm(): boolean {
    for (const t of Object.keys(TINTS) as Tint[]) {
      if (this.clouds.has(t)) continue;
      this.cloud(t);
      return true;
    }
    for (const id of Object.keys(ART) as ArtId[]) {
      if (this.stamps.has(id)) continue;
      this.stamp(id);
      return true;
    }
    return false;
  }
}

