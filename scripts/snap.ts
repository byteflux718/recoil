// 素材總覽：角色、頭目、背景、圖示各截一張到 artifacts/gallery-*.png
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

mkdirSync('artifacts', { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const only = process.argv.slice(2);
await Promise.all(['cast', 'boss', 'scene', 'icons'].filter((v) => !only.length || only.includes(v)).map(async (v) => {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1330 } });
  page.on('pageerror', (e) => console.log(v, '錯誤', e.message));
  await page.goto(`http://127.0.0.1:5199/scripts/gallery.html?v=${v}`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 }).catch(() => console.log(v, '逾時'));
  await page.screenshot({ path: `artifacts/gallery-${v}.png`, fullPage: true });
}));
await browser.close();
await server.close();
