// 三種平面風格的樣張：手機場景圖、近看圖，以及和舊版、立體版同場景的總圖，輸出到 artifacts/styles/。
// 用法：node scripts/styles.ts
// 總圖的前兩格要先用 node scripts/compare.ts <舊版.html> style 截好，再把 style.old.png、style.new.png
// 複製成 artifacts/styles/old.png、solid.png；沒有這兩張就只出樣張。
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const OUT = 'artifacts/styles';
mkdirSync(OUT, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 5198 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
await Promise.all(['a', 'b', 'c'].flatMap((s) => ['scene', 'close'].map(async (v) => {
  const size = v === 'scene' ? { width: 390, height: 844 } : { width: 1180, height: 1500 };
  const p = await browser.newPage({ viewport: size, deviceScaleFactor: v === 'scene' ? 2 : 1 });
  p.on('pageerror', (e) => console.log(s, v, '錯誤', e.message));
  await p.goto(`http://127.0.0.1:5198/scripts/styles/index.html?s=${s}&v=${v}`);
  await p.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await p.waitForTimeout(150);
  await p.screenshot({ path: `${OUT}/${s}-${v}.png` });
  await p.close();
})));
await server.close();

const cells = [['舊版', 'old'], ['目前（立體）', 'solid'], ['A　扁平插畫', 'a-scene'], ['B　粗線卡通', 'b-scene'], ['C　精緻霓虹', 'c-scene']];
if (cells.every(([, f]) => existsSync(`${OUT}/${f}.png`))) {
  const p = await browser.newPage({ viewport: { width: 390 * 5 + 16 * 6, height: 100 } });
  await p.setContent(`<body style="margin:0;padding:16px;background:#fff;display:flex;gap:16px;font:700 24px 'Noto Sans CJK TC',sans-serif">${cells
    .map(([t, f]) => `<div><div style="padding:0 0 10px">${t}</div><img src="data:image/png;base64,${readFileSync(`${OUT}/${f}.png`).toString('base64')}" style="display:block;width:390px"></div>`).join('')}`);
  await p.screenshot({ path: `${OUT}/overview.png`, fullPage: true });
}
await browser.close();
console.log('完成');
