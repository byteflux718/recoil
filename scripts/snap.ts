// 開素材總覽頁並截圖到 artifacts/gallery.png
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

mkdirSync('artifacts', { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1330 } });
page.on('pageerror', (e) => console.log('錯誤', e.message));
page.on('console', (m) => console.log(m.text()));
await page.goto('http://127.0.0.1:5199/scripts/gallery.html');
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 }).catch(() => console.log('逾時'));
await page.screenshot({ path: 'artifacts/gallery.png' });
await browser.close();
await server.close();
