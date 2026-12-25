/** 畫面專用的平滑雜訊：星雲、行星、吸積盤的紋理都從這裡來。和遊戲亂數無關。 */
export class Noise {
  private t = new Float32Array(65536);

  constructor(seed: number) {
    let s = seed | 0;
    for (let i = 0; i < this.t.length; i++) {
      s = (s + 0x6d2b79f5) | 0;
      let v = Math.imul(s ^ (s >>> 15), 1 | s);
      v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
      this.t[i] = ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    }
  }

  /** 0 到 1 */
  at(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let u = x - xi;
    let v = y - yi;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const { t } = this;
    const a = (yi & 255) << 8;
    const b = ((yi + 1) & 255) << 8;
    const c = xi & 255;
    const d = (xi + 1) & 255;
    const p = t[a | c]!;
    const q = t[b | c]!;
    return p + (t[a | d]! - p) * u + (q - p) * v + (p - t[a | d]! - q + t[b | d]!) * u * v;
  }

  /** 多層疊加，0 到 1 */
  fbm(x: number, y: number, octaves: number): number {
    let sum = 0;
    let amp = 0.5;
    let total = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.at(x, y) * amp;
      total += amp;
      amp *= 0.5;
      x = x * 2.03 + 17.7;
      y = y * 2.03 + 9.1;
    }
    return sum / total;
  }
}

/** 固定種子的亂數，擺星星用 */
export function dice(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let v = Math.imul(s ^ (s >>> 15), 1 | s);
    v ^= v + Math.imul(v ^ (v >>> 7), 61 | v);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

/** 可以分段做的工作：每 yield 一次就能停下來，下個畫面再繼續 */
export type Chore<T> = Generator<void, T>;
/** 一口氣做完 */
export function drain<T>(c: Chore<T>): T {
  for (;;) {
    const r = c.next();
    if (r.done) return r.value;
  }
}

export type Rgb = readonly [number, number, number];
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
export const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function sheet(w: number, h: number, read = false): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext('2d', read ? { willReadFrequently: true } : undefined)!];
}
