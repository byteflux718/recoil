import { rgb, sheet, type Chore } from './noise.ts';

/**
 * 把向量零件烘焙成打好光的貼圖。
 * 每個零件先算成高度圖（輪廓往內隆起），得到表面方向後，用固定的左上主光加右下邊光打亮。
 * 物件會轉，光不會轉，所以每個零件預先存 24 個光線方向，畫的時候挑最接近的一張。
 */
export interface Part {
  /** SVG 路徑，單位是世界單位，朝右，原點是物件中心 */
  d: string;
  c?: string;
  /** 底部高度、隆起高度、從邊緣隆起到頂的寬度 */
  z?: number;
  h?: number;
  w?: number;
  /** 圓頂；預設是平頂加斜邊 */
  dome?: boolean;
  /** 反光強度，0 到 1 */
  gloss?: number;
  /** 自發光，0 到 1 */
  glow?: number;
  /** 表面顆粒，石材用 */
  grain?: number;
  /** 上下對稱再畫一份 */
  mirror?: boolean;
  /** 有值就是線條：z 是相對原本表面的高低，負的是刻痕 */
  line?: number;
  /** 挖掉這塊，受損用 */
  cut?: boolean;
  /** 只染色，不改高度 */
  paint?: boolean;
}
export interface Model {
  /** 涵蓋範圍 x0, y0, x1, y1 */
  box: readonly [number, number, number, number];
  parts: Part[];
  /** 描邊寬度，預設 1.1 */
  edge?: number;
}

/** 沒有打光的平面版，直接用 svg 畫。打光版還沒算好時先頂著，頁面才不會空一塊 */
export function flat(parts: readonly Part[]): string {
  return parts
    .filter((p) => p.c && !p.cut)
    .map((p) => {
      const paint = p.line ? `fill="none" stroke="${p.c}" stroke-width="${p.line}"` : `fill="${p.c}" stroke="none"`;
      const one = `<path d="${p.d}" ${paint}/>`;
      return p.mirror ? `${one}<g transform="scale(1,-1)">${one}</g>` : one;
    })
    .join('');
}

export const FRAMES = 24;
const COLS = 5;
/** 光從左上來。x、y 分量相同，所以直向每日挑戰把座標對調後，光的方向不變 */
const LIGHT = -Math.PI * 0.75;
const ELEV = 0.86;
const TAU = Math.PI * 2;

const SPEC_SIZE = 512;
const SPEC = [18, 60].map((p) => Float32Array.from({ length: SPEC_SIZE + 1 }, (_, i) => (i / SPEC_SIZE) ** p));

let scratch: CanvasRenderingContext2D | null = null;

/** 輪廓內每一點到邊緣的距離（像素），超過 limit 就不用再算準 */
function inset(a: Uint8ClampedArray, w: number, h: number, bx0: number, by0: number, bx1: number, by1: number, out: Float32Array): void {
  const D = 1.41421;
  for (let y = by0; y <= by1; y++) {
    for (let x = bx0; x <= bx1; x++) {
      const i = y * w + x;
      const v = a[i * 4 + 3]!;
      if (v === 0) {
        out[i] = 0;
        continue;
      }
      if (v < 255) {
        out[i] = v / 255;
        continue;
      }
      const l = x > 0 ? out[i - 1]! : 0;
      const u = y > 0 ? out[i - w]! : 0;
      const ul = x > 0 && y > 0 ? out[i - w - 1]! : 0;
      const ur = x < w - 1 && y > 0 ? out[i - w + 1]! : 0;
      out[i] = Math.min(l + 1, u + 1, ul + D, ur + D);
    }
  }
  for (let y = by1; y >= by0; y--) {
    for (let x = bx1; x >= bx0; x--) {
      const i = y * w + x;
      if (a[i * 4 + 3]! < 255) continue;
      const r = x < w - 1 ? out[i + 1]! : 0;
      const d = y < h - 1 ? out[i + w]! : 0;
      const dr = x < w - 1 && y < h - 1 ? out[i + w + 1]! : 0;
      const dl = x > 0 && y < h - 1 ? out[i + w - 1]! : 0;
      out[i] = Math.min(out[i]!, r + 1, d + 1, dr + D, dl + D);
    }
  }
}

/** 水平加垂直的平均模糊，半徑 r 像素 */
function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const pass = (from: Float32Array, to: Float32Array, n: number, m: number, step: number, line: number) => {
    const k = 1 / (2 * r + 1);
    for (let j = 0; j < m; j++) {
      const o = j * line;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += from[o + Math.max(0, Math.min(n - 1, i)) * step]!;
      for (let i = 0; i < n; i++) {
        to[o + i * step] = sum * k;
        sum += from[o + Math.min(n - 1, i + r + 1) * step]! - from[o + Math.max(0, i - r) * step]!;
      }
    }
  };
  const a = new Float32Array(src.length);
  const b = new Float32Array(src.length);
  pass(src, a, w, h, 1, w);
  pass(a, b, h, w, w, 1);
  return b;
}

export class Sprite {
  private canvas!: HTMLCanvasElement;
  /** 每格的像素大小，以及一單位幾像素 */
  private w = 0;
  private h = 0;
  private s: number;
  private x0 = 0;
  private y0 = 0;
  private ctx!: CanvasRenderingContext2D;
  private done = new Uint8Array(FRAMES);
  private n!: Float32Array;
  private rgbA!: Float32Array;
  private mat!: Float32Array;
  private rim!: Uint8Array;
  private height!: Float32Array;
  /** 還沒做完的部分；急著用就一口氣做完，不急就趁空檔分段做 */
  private job: Chore<void> | null;

  /** still 有值就是單張大圖（選船、成績圖），固定朝向那個角度 */
  constructor(m: Model, s: number, still: number | null = null) {
    this.s = s;
    this.job = this.build(m, s, still);
  }

  get ready(): boolean {
    return this.job === null;
  }

  private finish(): void {
    while (this.job) this.step();
  }

  private step(): void {
    if (this.job!.next().done) this.job = null;
  }

  private *build(m: Model, s: number, still: number | null): Chore<void> {
    const pad = 2;
    const [mx0, my0, mx1, my1] = m.box;
    this.x0 = mx0 - pad;
    this.y0 = my0 - pad;
    const w = Math.ceil((mx1 - mx0 + pad * 2) * s);
    const h = Math.ceil((my1 - my0 + pad * 2) * s);

    // 先用兩倍解析度算，邊緣才平順
    const S = s * 2;
    const W = w * 2;
    const H = h * 2;
    const N = W * H;
    scratch ??= sheet(8, 8, true)[1];
    const g = scratch;
    const col = new Float32Array(N * 3);
    const alpha = new Float32Array(N);
    let hgt = new Float32Array(N);
    const glow = new Float32Array(N);
    const gloss = new Float32Array(N);
    const dist = new Float32Array(N);
    let seed = 7;
    for (const p of m.parts) {
      yield;
      // 畫布是共用的，中間可能被別的貼圖用過
      if (g.canvas.width < W) g.canvas.width = W;
      if (g.canvas.height < H) g.canvas.height = H;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = p.line ?? 1;
      const path = new Path2D(p.d);
      for (const my of p.mirror ? [1, -1] : [1]) {
        g.setTransform(S, 0, 0, S * my, -this.x0 * S, -this.y0 * S);
        if (p.line) g.stroke(path);
        else g.fill(path);
      }
      const px = g.getImageData(0, 0, W, H).data;
      const whole = new Uint32Array(px.buffer);
      let bx0 = W, by0 = H, bx1 = -1, by1 = -1;
      for (let y = 0, i = 0; y < H; y++) {
        for (let x = 0; x < W; x++, i++) {
          if (whole[i] === 0) continue;
          if (x < bx0) bx0 = x;
          if (x > bx1) bx1 = x;
          if (y < by0) by0 = y;
          by1 = y;
        }
      }
      if (bx1 < 0) continue;
      const solid = !p.line && !p.cut && !p.paint;
      const up = p.h ?? 0;
      if (solid && up) inset(px, W, H, bx0, by0, bx1, by1, dist);
      const c = p.c ? rgb(p.c) : null;
      const z = p.z ?? 0;
      const reach = (p.w ?? 2) * S;
      const shine = p.gloss ?? 0.3;
      const lit = p.glow ?? 0;
      for (let y = by0; y <= by1; y++) {
        for (let x = bx0; x <= bx1; x++) {
          const i = y * W + x;
          const a = px[i * 4 + 3]! / 255;
          if (a === 0) continue;
          if (p.cut) {
            alpha[i] = alpha[i]! * (1 - a);
            continue;
          }
          let shade = 1;
          if (p.grain) {
            seed = (seed * 16807) % 2147483647;
            shade = 1 + (seed / 2147483647 - 0.5) * p.grain;
          }
          if (c) {
            const k = i * 3;
            col[k] = col[k]! + (c[0] * shade - col[k]!) * a;
            col[k + 1] = col[k + 1]! + (c[1] * shade - col[k + 1]!) * a;
            col[k + 2] = col[k + 2]! + (c[2] * shade - col[k + 2]!) * a;
            glow[i] = glow[i]! + (lit - glow[i]!) * a;
            if (!p.line) gloss[i] = gloss[i]! + (shine - gloss[i]!) * a;
          }
          if (solid) {
            let t = up ? Math.min(1, dist[i]! / reach) : 1;
            if (p.dome) t = Math.sqrt(1 - (1 - t) * (1 - t));
            hgt[i] = hgt[i]! + (z + up * t - hgt[i]!) * a;
            alpha[i] = Math.max(alpha[i]!, a);
          } else if (p.line) {
            hgt[i] = hgt[i]! + z * a;
          }
        }
      }
    }
    yield;
    hgt = blur(hgt, W, H, Math.max(1, Math.round(S * 0.18))) as Float32Array<ArrayBuffer>;
    const wide = blur(hgt, W, H, Math.max(1, Math.round(S * 1.7)));

    yield;

    // 縮回一倍：法線、顏色、材質
    const n = w * h;
    const normal = new Float32Array(n * 3);
    const rgba = new Float32Array(n * 4);
    const mat = new Float32Array(n * 3);
    const tall = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      if (y % 32 === 31) yield;
      for (let x = 0; x < w; x++) {
        const o = y * w + x;
        let nx = 0, ny = 0, nz = 0, r = 0, gg = 0, b = 0, a = 0, e = 0, sp = 0, ao = 0, hh = 0;
        for (let q = 0; q < 4; q++) {
          const X = x * 2 + (q & 1);
          const Y = y * 2 + (q >> 1);
          const i = Y * W + X;
          const f = alpha[i]!;
          if (f === 0) continue;
          const gx = ((X < W - 1 ? hgt[i + 1]! : 0) - (X > 0 ? hgt[i - 1]! : 0)) * S * 0.5;
          const gy = ((Y < H - 1 ? hgt[i + W]! : 0) - (Y > 0 ? hgt[i - W]! : 0)) * S * 0.5;
          const l = f / Math.sqrt(gx * gx + gy * gy + 1);
          nx -= gx * l;
          ny -= gy * l;
          nz += l;
          r += col[i * 3]! * f;
          gg += col[i * 3 + 1]! * f;
          b += col[i * 3 + 2]! * f;
          e += glow[i]! * f;
          sp += gloss[i]! * f;
          ao += Math.max(0.3, Math.min(1, 1 - (wide[i]! - hgt[i]!) * 0.3)) * f;
          hh += hgt[i]! * f;
          a += f;
        }
        if (a === 0) continue;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        normal.set([nx / l, ny / l, nz / l], o * 3);
        rgba.set([r / a, gg / a, b / a, a / 4], o * 4);
        mat.set([ao / a, sp / a, e / a], o * 3);
        tall[o] = hh / a;
      }
    }
    yield;
    // 描邊：只從輪廓邊緣的像素往外擴一圈，裡面的不用算
    const rim = new Uint8Array(n);
    const er = (m.edge ?? 1.1) * s;
    const R = Math.ceil(er);
    const ring: [number, number, number][] = [];
    for (let j = -R; j <= R; j++) {
      for (let i = -R; i <= R; i++) {
        const k = Math.min(1, er + 0.5 - Math.sqrt(i * i + j * j));
        if (k > 0) ring.push([i, j, k * 225]);
      }
    }
    const cover = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : rgba[(y * w + x) * 4 + 3]!);
    for (let y = 0; y < h; y++) {
      if (y % 32 === 31) yield;
      for (let x = 0; x < w; x++) {
        const a = cover(x, y);
        if (a === 0) continue;
        rim[y * w + x] = Math.max(rim[y * w + x]!, a * 225);
        if (Math.min(cover(x - 1, y), cover(x + 1, y), cover(x, y - 1), cover(x, y + 1)) >= a) continue;
        for (const [i, j, k] of ring) {
          const X = x + i;
          const Y = y + j;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const o = Y * w + X;
          if (a * k > rim[o]!) rim[o] = a * k;
        }
      }
    }
    // 裁掉四周空白：貼圖的成本就是面積
    let l = w, t = h, r = 0, b = 0;
    for (let i = 0; i < n; i++) {
      if (rim[i] === 0) continue;
      const x = i % w;
      const y = (i / w) | 0;
      l = Math.min(l, x);
      r = Math.max(r, x + 1);
      t = Math.min(t, y);
      b = y + 1;
    }
    // 留一格空白，縮放時邊緣才不會被切平
    l = Math.max(0, l - 1);
    t = Math.max(0, t - 1);
    this.w = Math.min(w, r + 1) - l;
    this.h = Math.min(h, b + 1) - t;
    this.x0 += l / s;
    this.y0 += t / s;
    const cut = <T extends Float32Array | Uint8Array>(src: T, k: number): T => {
      const out = src.slice(0, this.w * this.h * k) as T;
      for (let y = 0; y < this.h; y++) out.set(src.subarray(((y + t) * w + l) * k, ((y + t) * w + l + this.w) * k), y * this.w * k);
      return out;
    };
    this.n = cut(normal, 3);
    this.rgbA = cut(rgba, 4);
    this.mat = cut(mat, 3);
    this.height = cut(tall, 1);
    this.rim = cut(rim, 1);
    yield;
    if (still === null) {
      [this.canvas, this.ctx] = sheet(this.w * COLS, this.h * COLS);
      // 受擊閃白的那一格
      this.flash();
    } else {
      [this.canvas, this.ctx] = sheet(this.w, this.h);
      this.light(0, 0, 0, LIGHT - still);
      this.done.fill(1);
    }
  }

  /** 世界裡轉 rot、可上下鏡射時，該用哪一張 */
  frame(rot: number, mirror: boolean): number {
    this.finish();
    const a = mirror ? rot - LIGHT : LIGHT - rot;
    const k = ((Math.round((a / TAU) * FRAMES) % FRAMES) + FRAMES) % FRAMES;
    if (!this.done[k]) this.light(k, (k % COLS) * this.w, Math.floor(k / COLS) * this.h);
    return k;
  }

  /** 還沒算好的先算一小段；都好了回傳 false */
  warm(): boolean {
    if (this.job) {
      this.step();
      return true;
    }
    const k = this.done.indexOf(0);
    if (k < 0) return false;
    this.light(k, (k % COLS) * this.w, Math.floor(k / COLS) * this.h);
    return true;
  }

  private light(k: number, ox: number, oy: number, az = (k / FRAMES) * TAU): void {
    this.done[k] = 1;
    const { w, h, n, rgbA, mat, rim, height, s } = this;
    const img = this.ctx.createImageData(w, h);
    const out = img.data;
    const ce = Math.cos(ELEV);
    const lx = Math.cos(az) * ce;
    const ly = Math.sin(az) * ce;
    const lz = Math.sin(ELEV);
    const hl = Math.sqrt(lx * lx + ly * ly + (lz + 1) ** 2);
    const hx = lx / hl;
    const hy = ly / hl;
    const hz = (lz + 1) / hl;
    // 陰影：往光的方向走幾步，看有沒有更高的東西擋住
    const sx = Math.cos(az);
    const sy = Math.sin(az);
    const steps = [1.1, 2.2, 3.6, 5.2].map((u) => ({ dx: Math.round(sx * u * s), dy: Math.round(sy * u * s), rise: u * 1.05 }));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const o = i * 4;
        const a = rgbA[o + 3]!;
        const edge = rim[i]! / 255;
        if (a === 0) {
          out[o] = 4;
          out[o + 1] = 6;
          out[o + 2] = 14;
          out[o + 3] = rim[i]!;
          continue;
        }
        const nx = n[i * 3]!;
        const ny = n[i * 3 + 1]!;
        const nz = n[i * 3 + 2]!;
        const ao = mat[i * 3]!;
        const gl = mat[i * 3 + 1]!;
        const em = mat[i * 3 + 2]!;
        let sh = 1;
        const z0 = height[i]!;
        for (const q of steps) {
          const X = x + q.dx;
          const Y = y + q.dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) break;
          const over = height[Y * w + X]! - z0 - q.rise;
          if (over > 0) sh = Math.min(sh, 1 - Math.min(0.75, over));
        }
        const diff = Math.max(0, nx * lx + ny * ly + nz * lz) * sh;
        const nh = Math.max(0, nx * hx + ny * hy + nz * hz);
        const spec = (gl > 0.6 ? SPEC[1]! : SPEC[0]!)[(nh * SPEC_SIZE) | 0]! * gl * sh * 255;
        // 右下的冷色邊光
        const back = Math.max(0, -(nx * sx + ny * sy)) * (1 - nz) * 0.75;
        const amb = (0.2 + 0.14 * nz) * ao;
        const kr = amb * 0.86 + diff * 1.06;
        const kg = amb * 0.98 + diff * 1.0;
        const kb = amb * 1.22 + diff * 0.93;
        const r = rgbA[o]!;
        const g = rgbA[o + 1]!;
        const b = rgbA[o + 2]!;
        const cr = r * (kr + (1 - kr) * em) + spec + back * 58;
        const cg = g * (kg + (1 - kg) * em) + spec * 0.98 + back * 105;
        const cb = b * (kb + (1 - kb) * em) + spec * 0.95 + back * 165;
        // 半透明的邊緣疊在描邊上
        const t = a + edge * (1 - a);
        const m = a / t;
        out[o] = cr * m + 4 * (1 - m);
        out[o + 1] = cg * m + 6 * (1 - m);
        out[o + 2] = cb * m + 14 * (1 - m);
        out[o + 3] = t * 255;
      }
    }
    this.ctx.putImageData(img, ox, oy);
  }

  private flash(): void {
    const { w, h, rgbA, n } = this;
    const img = this.ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const v = 205 + n[i * 3 + 2]! * 50;
      img.data.set([v, v, v, rgbA[i * 4 + 3]! * 255], i * 4);
    }
    this.ctx.putImageData(img, (COLS - 1) * w, (COLS - 1) * h);
  }

  /** 貼上第 k 格；座標系已經移到物件中心 */
  blit(ctx: CanvasRenderingContext2D, k: number): void {
    this.finish();
    const { w, h, s } = this;
    ctx.drawImage(this.canvas, (k % COLS) * w, Math.floor(k / COLS) * h, w, h, this.x0, this.y0, w / s, h / s);
  }
}
/** 閃白那一格的編號 */
export const FLASH = COLS * COLS - 1;

/** 以一個底座標系連續貼很多零件。直接算矩陣，比每次 save、rotate、restore 快。 */
export class Painter {
  ctx: CanvasRenderingContext2D;
  matrix: readonly [number, number, number, number, number, number] = [1, 0, 0, 1, 0, 0];

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  base(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.matrix = [a, b, c, d, e, f];
    this.reset();
  }

  reset(): void {
    this.ctx.setTransform(...this.matrix);
  }

  /** 把座標系移到 (x,y) 並旋轉、縮放 */
  at(x: number, y: number, rot: number, sx = 1, sy = sx): void {
    const [a, b, c, d, e, f] = this.matrix;
    const p = Math.cos(rot);
    const q = Math.sin(rot);
    this.ctx.setTransform((a * p + c * q) * sx, (b * p + d * q) * sx, (c * p - a * q) * sy, (d * p - b * q) * sy, a * x + c * y + e, b * x + d * y + f);
  }

  put(sp: Sprite, x: number, y: number, rot: number, scale = 1, mirror = false, flash = false): void {
    this.at(x, y, rot, scale, mirror ? -scale : scale);
    sp.blit(this.ctx, flash ? FLASH : sp.frame(rot, mirror));
  }
}
