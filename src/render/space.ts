import { dice, drain, Noise, rgb, sheet, smooth, type Chore, type Rgb } from './noise.ts';

/**
 * 背景：星雲、星星、行星，一波一景。整張先畫好，遊戲中只貼圖。
 * 亮度刻意壓低，也不用敵彈的橘紅和碎片的薄荷綠。
 */
type PlanetKind = 'ringed' | 'moon' | 'ocean' | 'ice' | 'dead' | 'storm';
interface Scene {
  /** 底色、星雲主色、星雲亮部 */
  deep: string; gas: string; light: string;
  planet: PlanetKind; land: string; sea: string;
  /** 行星中心（畫面比例）和半徑（短邊比例） */
  x: number; y: number; r: number;
}
const SCENES: Scene[] = [
  { deep: '#070c18', gas: '#1b3f66', light: '#4f86a8', planet: 'ringed', land: '#b9a58a', sea: '#6f5f58', x: 0.84, y: 0.74, r: 0.3 },
  { deep: '#0b0a1a', gas: '#3b2a63', light: '#80619e', planet: 'moon', land: '#8f93a3', sea: '#4d5162', x: 0.14, y: 0.8, r: 0.26 },
  { deep: '#06110f', gas: '#17484a', light: '#5b8f86', planet: 'ocean', land: '#6d8a72', sea: '#1f4d74', x: 0.9, y: 0.24, r: 0.36 },
  { deep: '#0d0712', gas: '#46203f', light: '#8a4f78', planet: 'dead', land: '#5b4a58', sea: '#2c222e', x: 0.12, y: 0.22, r: 0.3 },
  { deep: '#080b14', gas: '#33405c', light: '#8290a8', planet: 'ice', land: '#b8cbd8', sea: '#5f7f9c', x: 0.82, y: 0.82, r: 0.38 },
  { deep: '#0d0b10', gas: '#4a3a34', light: '#94806f', planet: 'storm', land: '#a08672', sea: '#54506a', x: 0.1, y: 0.7, r: 0.4 },
  { deep: '#050c16', gas: '#1a3a6e', light: '#5c7fb4', planet: 'moon', land: '#a59a92', sea: '#5c5654', x: 0.88, y: 0.2, r: 0.2 },
];
/** 頭目每四波一次，固定落在「死星」那一景 */
const sceneOf = (wave: number): Scene => (wave % 4 === 0 ? SCENES[3]! : SCENES[[0, 1, 2, 4, 5, 6][(wave - 1 - Math.floor(wave / 4)) % 6]!]!);

const MARGIN = 30;
/** 背景畫布最多幾個像素；大螢幕用較低的解析度，省記憶體 */
const MAX_PIXELS = 2_600_000;

interface Plate {
  wave: number;
  w: number;
  h: number;
  base: HTMLCanvasElement;
  planet: HTMLCanvasElement;
  px: number;
  py: number;
  size: number;
}

export class Space {
  private now: Plate | null = null;
  private old: Plate | null = null;
  private ready: Plate | null = null;
  private fade = 1;
  private beat = 0;
  private near = Float32Array.from({ length: 70 * 3 }, dice(99));

  private job: { key: string; chore: Chore<Plate> } | null = null;

  /** 分段畫某一波的景，做到 deadline 為止；全部好了回傳 false。戰鬥中就慢慢準備，換波時才不會頓 */
  prepare(wave: number, w: number, h: number, dpr: number, deadline: number): boolean {
    const fits = (p: Plate | null) => p !== null && p.wave === wave && p.w === w && p.h === h;
    if (fits(this.ready) || fits(this.now)) return false;
    const key = `${wave}/${w}/${h}`;
    if (this.job?.key !== key) this.job = { key, chore: paint(wave, w, h, dpr) };
    do {
      const r = this.job.chore.next();
      if (!r.done) continue;
      this.ready = r.value;
      this.job = null;
      return false;
    } while (performance.now() < deadline);
    return true;
  }

  /** 這一波的景已經換上了；還沒的話先別準備下一波，兩份工作會互相打斷 */
  shows(wave: number): boolean {
    return this.now?.wave === wave;
  }

  /** 目前的景，給頭目扭曲用 */
  get plate(): { canvas: HTMLCanvasElement; w: number; h: number } | null {
    return this.now && { canvas: this.now.base, w: this.now.w + MARGIN * 2, h: this.now.h + MARGIN * 2 };
  }
  static readonly margin = MARGIN;

  draw(ctx: CanvasRenderingContext2D, wave: number, w: number, h: number, dpr: number, ox: number, oy: number, dt: number): void {
    // 新的景還沒好就繼續用舊的，絕不停下來等
    const skip = this.now !== null && dt > 0.02 && this.beat++ % 3 > 0;
    if (!skip && !this.prepare(wave, w, h, dpr, performance.now() + (this.now ? 1 : 14)) && this.ready?.wave === wave && this.ready.w === w && this.ready.h === h) {
      const same = !this.now || (this.now.w === w && this.now.h === h);
      this.old = same ? this.now : null;
      this.fade = same ? 0 : 1;
      this.now = this.ready;
      this.ready = null;
    }
    // 對齊整數像素，貼圖比較快也不會閃
    const snap = (v: number) => Math.round(v * dpr) / dpr;
    const layer = (p: Plate, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.drawImage(p.base, snap(ox * 0.25) - MARGIN, snap(oy * 0.25) - MARGIN, w + MARGIN * 2, h + MARGIN * 2);
      ctx.drawImage(p.planet, snap(p.px + ox * 0.55), snap(p.py + oy * 0.55), p.size, p.size);
    };
    if (this.fade < 1 || !this.now) {
      if (this.old) layer(this.old, 1);
      else {
        ctx.fillStyle = sceneOf(wave).deep;
        ctx.fillRect(0, 0, w, h);
      }
    }
    if (this.now) {
      this.fade = Math.min(1, this.fade + dt / (this.old ? 1.4 : 0.6));
      layer(this.now, this.fade);
      if (this.fade >= 1) this.old = null;
    }
    // 最近的一層星塵跟著船移動得最多
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#9fb4cc';
    ctx.beginPath();
    const { near } = this;
    for (let i = 0; i < near.length; i += 3) {
      const s = 0.7 + near[i + 2]! * 0.8;
      ctx.rect(near[i]! * (w + 60) - 30 + ox * (0.8 + s * 0.3), near[i + 1]! * (h + 60) - 30 + oy * (0.8 + s * 0.3), s, s);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function* paint(wave: number, w: number, h: number, dpr: number): Chore<Plate> {
  const s = sceneOf(wave);
  const W = w + MARGIN * 2;
  const H = h + MARGIN * 2;
  const k = Math.min(dpr, Math.sqrt(MAX_PIXELS / (W * H)));
  const base = document.createElement('canvas');
  base.width = Math.round(W * k);
  base.height = Math.round(H * k);
  // 不透明的畫布貼起來最快
  const ctx = base.getContext('2d', { alpha: false })!;
  ctx.setTransform(base.width / W, 0, 0, base.height / H, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(yield* nebula(s, wave, W, H), 0, 0, W, H);
  yield;
  stars(ctx, wave, W, H);

  const r = Math.min(w, h) * s.r;
  yield;
  const [planet, size] = yield* ball(s, wave, r, Math.min(dpr, 1.6));
  return { wave, w, h, base, planet, px: s.x * w - size / 2, py: s.y * h - size / 2, size };
}

/** 成績圖的背景：那一波的星雲加行星，偏暗一點好讓字清楚 */
export function postcard(size: number, wave: number): HTMLCanvasElement {
  const p = drain(paint(wave, size, size, 1));
  const [c, g] = sheet(size, size);
  g.drawImage(p.base, -MARGIN, -MARGIN, size + MARGIN * 2, size + MARGIN * 2);
  g.drawImage(p.planet, p.px, p.py, p.size, p.size);
  g.fillStyle = '#05080f59';
  g.fillRect(0, 0, size, size);
  return c;
}

/** 低解析度算雲氣再放大，本來就是柔的，看不出差別 */
function* nebula(s: Scene, wave: number, W: number, H: number): Chore<HTMLCanvasElement> {
  const step = Math.max(3, Math.sqrt((W * H) / 34000));
  const w = Math.ceil(W / step);
  const h = Math.ceil(H / step);
  const [c, ctx] = sheet(w, h, true);
  const img = ctx.createImageData(w, h);
  const n = new Noise(wave * 131 + 5);
  const rnd = dice(wave * 77 + 1);
  const [deep, gas, light] = [rgb(s.deep), rgb(s.gas), rgb(s.light)];
  // 雲帶斜斜橫過畫面
  const tilt = -0.9 + rnd() * 0.7 + (wave % 2) * 0.9;
  const nx = -Math.sin(tilt);
  const ny = Math.cos(tilt);
  const f = 3.1 / Math.min(W, H);
  const span = Math.min(W, H);
  let i = 0;
  for (let y = 0; y < h; y++) {
    if (y % 4 === 3) yield;
    for (let x = 0; x < w; x++, i += 4) {
      const X = x * step * f;
      const Y = y * step * f;
      const wx = n.fbm(X * 0.9 + 3, Y * 0.9, 3) - 0.5;
      const wy = n.fbm(X * 0.9, Y * 0.9 + 40, 3) - 0.5;
      const d = n.fbm(X + wx * 2.4, Y + wy * 2.4, 5);
      const lane = n.fbm(X * 1.7 + wy * 3 + 90, Y * 1.7 + wx * 3, 4);
      const off = ((x * step - W / 2) * nx + (y * step - H / 2) * ny) / span + wx * 0.6;
      const band = Math.exp(-off * off * 5.5);
      const g = smooth(0.34, 0.8, d) * (0.25 + 0.75 * band);
      const hot = smooth(0.55, 0.85, d) * band;
      const dust = 1 - smooth(0.46, 0.66, lane) * 0.75 * band;
      for (let q = 0; q < 3; q++) {
        const v = deep[q]! + (gas[q]! * g * 0.95 + light[q]! * hot * 0.42) * dust;
        // 一點顆粒，避免暗部出現色階
        img.data[i + q] = v + rnd() * 2.2 - 1.1;
      }
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function stars(ctx: CanvasRenderingContext2D, wave: number, W: number, H: number): void {
  const rnd = dice(wave * 991 + 7);
  const n = Math.min(900, (W * H) / 1100);
  const tint = ['#dfe9ff', '#b9ccec', '#fff0dc', '#c9d4ff'];
  for (let i = 0; i < n; i++) {
    const big = rnd() ** 7;
    const s = 0.55 + big * 1.5;
    ctx.globalAlpha = 0.14 + rnd() * 0.3 + big * 0.4;
    ctx.fillStyle = tint[(rnd() * 4) | 0]!;
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, s * 0.62, 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 逐點打光的行星。光和船一樣從左上來。 */
function* ball(s: Scene, wave: number, r: number, res: number): Chore<[HTMLCanvasElement, number]> {
  const reach = s.planet === 'ringed' ? 2.15 : 1.1;
  const size = r * reach * 2;
  const n = Math.ceil(size * Math.min(res, (s.planet === 'ringed' ? 620 : 480) / size));
  const [c, ctx] = sheet(n, n);
  const img = ctx.createImageData(n, n);
  const f = new Noise(wave * 17 + 3);
  const [land, sea] = [rgb(s.land), rgb(s.sea)];
  const glow: Rgb = rgb(s.light);
  const L = [-0.62, -0.58, 0.53];
  const px = (n / 2) / reach;
  const craters = s.planet === 'moon' || s.planet === 'dead' ? Array.from({ length: 26 }, dice3(wave + 40)) : [];
  let i = 0;
  for (let y = 0; y < n; y++) {
    if (y % 8 === 7) yield;
    for (let x = 0; x < n; x++, i += 4) {
      const u = (x + 0.5 - n / 2) / px;
      const v = (y + 0.5 - n / 2) / px;
      const d2 = u * u + v * v;
      if (d2 > 1.21 && (s.planet !== 'ringed' || Math.abs(u * 0.34 + v * 0.94) > 0.51)) continue;
      const d = Math.sqrt(d2);
      let col: [number, number, number] = [0, 0, 0];
      let a = 0;
      if (d < 1.005) {
        const z = Math.sqrt(Math.max(0, 1 - d2));
        // 球面座標讓紋理在邊緣自然壓縮
        const lon = Math.atan2(u, z) * 1.3;
        const lat = Math.asin(Math.max(-1, Math.min(1, v * 0.94 + u * 0.34)));
        let m = 0;
        let bump = 0;
        if (s.planet === 'ringed' || s.planet === 'storm') {
          const w = f.fbm(lon * 1.6 + 5, lat * 5, 3) - 0.5;
          m = f.fbm(lon * 0.7, lat * (s.planet === 'storm' ? 6 : 9) + w * 1.6, 3);
          m = smooth(0.25, 0.75, m);
        } else if (s.planet === 'ocean') {
          m = smooth(0.5, 0.58, f.fbm(lon * 2.2 + 7, lat * 2.2, 5));
          const cloud = smooth(0.52, 0.75, f.fbm(lon * 2.6 + 30, lat * 4.4, 4));
          bump = cloud * 0.9;
        } else if (s.planet === 'ice') {
          const q = f.fbm(lon * 2.4, lat * 2.4 + 60, 5);
          m = 0.35 + 0.65 * smooth(0.02, 0.09, Math.abs(q - 0.5));
        } else {
          m = f.fbm(lon * 2.6 + 11, lat * 2.6, 5);
          for (const k of craters) {
            const e = Math.hypot(u - k[0], v - k[1]) / k[2];
            if (e < 1.15) bump += e < 0.86 ? -0.28 * (1 + (u - k[0]) * 0.6 / k[2] + (v - k[1]) * 0.6 / k[2]) : 0.2;
          }
        }
        const lit = Math.max(0, u * L[0]! + v * L[1]! + z * L[2]!);
        const day = smooth(0, 0.55, lit) * (0.35 + 0.65 * lit);
        const crack = s.planet === 'dead' ? smooth(0.035, 0.008, Math.abs(f.fbm(lon * 1.9 + 50, lat * 1.9, 4) - 0.5)) : 0;
        for (let q = 0; q < 3; q++) {
          let base = sea[q]! + (land[q]! - sea[q]!) * m;
          base = base * (1 + bump * 0.8) + (s.planet === 'ocean' ? bump * 90 : 0);
          // 邊緣一圈很薄的大氣
          const air = (1 - z) ** 3 * smooth(0.05, 0.6, lit) * 0.8;
          col[q] = base * day * 0.4 + glow[q]! * air * 0.5 + crack * [120, 52, 104][q]! * (0.25 + 0.5 * lit) + 3;
        }
        a = smooth(1.005, 1.005 - 1.6 / px, d);
      } else if (d < 1.1 && s.planet !== 'moon' && s.planet !== 'dead') {
        const side = Math.max(0, (u * L[0]! + v * L[1]!) / d);
        a = (1 - (d - 1) / 0.1) ** 2 * side * 0.3;
        col = [glow[0], glow[1], glow[2]];
      }
      if (s.planet === 'ringed') {
        // 傾斜的環：後半被星球擋住，前半蓋過星球
        const ru = u * 0.94 - v * 0.34;
        const rv = (u * 0.34 + v * 0.94) / 0.24;
        const q = Math.hypot(ru, rv);
        if (q > 1.32 && q < 2.1 && (rv > 0 || d > 1)) {
          const stripe = f.fbm(q * 9, 3, 3);
          const ra = smooth(1.32, 1.4, q) * smooth(2.1, 1.95, q) * (0.25 + stripe * 0.6) * (Math.abs(q - 1.74) < 0.035 ? 0.15 : 1);
          const shade = rv < 0 && ru > 0.2 ? 0.35 : 0.9;
          for (let k = 0; k < 3; k++) col[k] = col[k]! * (1 - ra) + land[k]! * 0.42 * shade * ra;
          a = a + ra * (1 - a);
          if (d >= 1.005) for (let k = 0; k < 3; k++) col[k] = land[k]! * 0.42 * shade;
        }
      }
      img.data[i] = col[0];
      img.data[i + 1] = col[1];
      img.data[i + 2] = col[2];
      img.data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return [c, size];
}
/** 隕石坑：位置和大小 */
function dice3(seed: number): () => [number, number, number] {
  const r = dice(seed);
  return () => {
    const a = r() * 6.28;
    const d = Math.sqrt(r()) * 0.85;
    return [Math.cos(a) * d, Math.sin(a) * d, 0.05 + r() ** 3 * 0.2];
  };
}
