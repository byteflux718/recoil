/**
 * 樂器音色：全部用算式產生一小段波形，播放時只要變速就能換音高。
 * 不碰 WebAudio，所以可以在還沒有聲音權限時先一個一個算好，也能在測試裡直接檢查。
 */
const TAU = Math.PI * 2;

export interface Tone {
  data: Float32Array<ArrayBuffer>;
  rate: number;
  /** 這段波形原本的音高；打擊樂是 0 */
  freq: number;
  /** 可以無縫重複，用在長音 */
  loop: boolean;
}

/** 固定的雜訊，每次開啟聽起來都一樣 */
function noise(): () => number {
  let s = 0x2f6e2b1;
  return () => {
    s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9;
    return ((s ^ (s >>> 13)) >>> 0) / 2 ** 31 - 1;
  };
}

/** 一個還在算的音色：可以一次算完，也可以一小段一小段算 */
interface Job {
  /** 再算這麼多個取樣；算完了回傳成品 */
  run(count: number): Tone | null;
}
function make(rate: number, seconds: number, freq: number, f: (t: number) => number, peak = 0.9, loop = false): Job {
  const n = Math.round(rate * seconds);
  const data = new Float32Array(n);
  let i = 0;
  return {
    run(count) {
      for (const end = Math.min(n, i + count); i < end; i++) data[i] = f(i / rate);
      if (i < n) return null;
      const top = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      // 頭尾收乾淨，才不會有喀聲
      const edge = loop ? 0 : Math.min(n >> 2, Math.round(rate * 0.012));
      for (let k = 0; k < n; k++) data[k] = (data[k]! / top) * peak * (k >= n - edge ? (n - 1 - k) / edge : 1);
      return { data, rate, freq, loop };
    },
  };
}
const RATE = 22050;
/** 一組泛音：[倍數, 音量, 衰減速度] */
const ring = (freq: number, parts: readonly (readonly [number, number, number])[]) => (t: number) => {
  let v = 0;
  for (const [m, a, d] of parts) v += a * Math.sin(TAU * freq * m * t) * Math.exp(-d * t);
  return v;
};
const attack = (t: number, s: number) => Math.min(1, t / s);

const MAKERS = {
  /** 木琴：圓潤、很快就收 */
  mallet: () => {
    const f = ring(262, [[1, 1, 7], [3.93, 0.32, 22], [9.4, 0.1, 60]]);
    return make(RATE, 0.75, 262, (t) => f(t) * attack(t, 0.002));
  },
  /** 音樂盒：亮，但沒有金屬的尖聲 */
  bell: () => {
    const f = ring(523, [[1, 1, 4.2], [2.01, 0.34, 6], [3.02, 0.16, 11], [5.4, 0.07, 26]]);
    return make(RATE, 1.1, 523, (t) => f(t) * attack(t, 0.002));
  },
  /** 橡皮筋般的低音，泛音夠多，手機喇叭也聽得到 */
  bass: () => {
    const f = ring(65, [[1, 1, 2.6], [2, 0.62, 4], [3, 0.36, 6], [4, 0.2, 8], [5, 0.14, 10], [7, 0.07, 14]]);
    return make(RATE, 0.9, 65, (t) => Math.tanh(1.5 * f(t)) * attack(t, 0.004));
  },
  /** 主旋律：像陶笛的合成音，帶一點抖音 */
  flute: () => {
    let a = 0;
    const r = noise();
    let air = 0;
    return make(RATE, 2, 523, (t) => {
      a += (TAU * 523 * (1 + 0.0045 * attack(Math.max(0, t - 0.12), 0.2) * Math.sin(TAU * 5.4 * t))) / RATE;
      air += (r() - air) * 0.3;
      return (Math.sin(a) + 0.16 * Math.sin(2 * a) + 0.2 * Math.sin(3 * a) + 0.05 * Math.sin(5 * a) + air * 0.06) * attack(t, 0.018);
    });
  },
  /** 戰鬥的主旋律：軟一點的方波 */
  chip: () => {
    let a = 0;
    return make(RATE, 1.4, 523, (t) => {
      a += (TAU * 523 * (1 + 0.004 * attack(Math.max(0, t - 0.14), 0.2) * Math.sin(TAU * 6 * t))) / RATE;
      let v = 0;
      for (const [m, g] of [[1, 1], [2, 0.18], [3, 0.36], [5, 0.17], [7, 0.07]] as const) v += g * Math.sin(m * a) * Math.exp(-m * 0.5 * t);
      return v * attack(t, 0.006) * (0.62 + 0.38 * Math.exp(-7 * t));
    });
  },
  /** 頭目的銅管：先悶後亮再悶 */
  brass: () => make(RATE, 0.9, 262, (t) => {
    let v = 0;
    const open = 2.2 + 6 * attack(t, 0.05) * Math.exp(-4 * t);
    for (let m = 1; m <= 10; m++) v += (Math.sin(TAU * 262 * m * t) + 0.6 * Math.sin(TAU * 263.2 * m * t)) / m / (1 + (m / open) ** 3);
    return v * attack(t, 0.014) * (0.5 + 0.5 * Math.exp(-3 * t));
  }),
  /** 墊底的長音：頻率全是整數，剛好一秒重複一次，接起來沒有縫 */
  pad: () => make(RATE, 1, 220, (t) => {
    let v = 0;
    for (const d of [-1, 0, 1]) for (let m = 1; m <= 5; m++) v += Math.sin(TAU * (220 + d) * m * t + d * m) / m ** 1.8;
    return v;
  }, 0.9, true),
  kick: () => {
    let a = 0;
    const r = noise();
    return make(RATE, 0.3, 0, (t) => {
      a += (TAU * (48 + 170 * Math.exp(-38 * t))) / RATE;
      return Math.tanh(1.6 * Math.sin(a)) * Math.exp(-11 * t) + r() * 0.25 * Math.exp(-260 * t);
    });
  },
  /** 拍手加一點鼓皮 */
  snare: () => {
    const r = noise();
    let low = 0;
    return make(44100, 0.2, 0, (t) => {
      const n = r();
      low += (n - low) * 0.42;
      const clap = t < 0.024 ? 0.6 + 0.4 * Math.cos(TAU * 130 * t) : 1;
      return low * clap * Math.exp(-21 * t) + 0.5 * Math.sin(TAU * 205 * t) * Math.exp(-32 * t);
    });
  },
  hat: () => {
    const r = noise();
    let last = 0;
    let low = 0;
    return make(44100, 0.06, 0, (t) => {
      const n = r();
      const high = n - last;
      last = n;
      // 把最高的一段磨掉，才不刺耳
      low += (high - low) * 0.5;
      return low * Math.exp(-75 * t);
    });
  },
  open: () => {
    const r = noise();
    let last = 0;
    let low = 0;
    return make(44100, 0.24, 0, (t) => {
      const n = r();
      const high = n - last;
      last = n;
      low += (high - low) * 0.45;
      return low * Math.exp(-15 * t);
    });
  },
  /** 木魚 */
  block: () => {
    const f = ring(880, [[1, 1, 46], [1.52, 0.6, 60], [2.7, 0.2, 90]]);
    return make(RATE, 0.12, 0, (t) => f(t));
  },
  tom: () => {
    let a = 0;
    return make(RATE, 0.32, 0, (t) => {
      a += (TAU * (92 + 80 * Math.exp(-18 * t))) / RATE;
      return (Math.sin(a) + 0.25 * Math.sin(2.3 * a)) * Math.exp(-10 * t);
    });
  },
  /** 換段落時的嘩一聲：越來越大再收掉 */
  swell: () => {
    const r = noise();
    let low = 0;
    return make(RATE, 1.5, 0, (t) => {
      low += (r() - low) * (0.05 + 0.3 * (t / 1.5));
      return low * (t < 1.2 ? (t / 1.2) ** 2.2 : (1.5 - t) / 0.3);
    });
  },
} satisfies Record<string, () => Job>;

export type InstrumentId = keyof typeof MAKERS;
export const INSTRUMENTS = Object.keys(MAKERS) as InstrumentId[];

const made = new Map<InstrumentId, Tone>();
const jobs = new Map<InstrumentId, Job>();
function work(id: InstrumentId, count: number): void {
  let job = jobs.get(id);
  if (!job) jobs.set(id, (job = MAKERS[id]()));
  const t = job.run(count);
  if (t) made.set(id, t);
}
export function tone(id: InstrumentId): Tone {
  if (!made.has(id)) work(id, Infinity);
  return made.get(id)!;
}
/** 先算一小段（中階手機約幾毫秒），分散在標題畫面慢慢做；全部都好了回傳 false */
export function warmSome(): boolean {
  const id = INSTRUMENTS.find((k) => !made.has(k));
  if (!id) return false;
  work(id, 4000);
  return true;
}
