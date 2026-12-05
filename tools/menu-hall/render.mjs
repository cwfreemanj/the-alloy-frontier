/**
 * Make the menus' backdrop again: start the client (`npm run dev`), then
 *   node tools/menu-hall/render.mjs [http://localhost:5178]
 */
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const site = process.argv[2] ?? 'http://localhost:5178';
const [W, H, samples] = (process.argv[3] ?? '1920x1080x48').split('x').map(Number);
const scene = fileURLToPath(new URL('./hall.js', import.meta.url)).replaceAll('\\', '/');
const out = process.argv[4] ?? fileURLToPath(new URL('../../apps/web/src/ui/img/forge-hall.webp', import.meta.url));

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error(e.message));
await page.route('**/menu-hall-blank', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>hall</title>' }));
await page.goto(`${site}/menu-hall-blank`);
const data = await page.evaluate(
  async ([src, w, h, n]) => {
    const { renderHall } = await import(`/@fs/${src}`);
    return (await renderHall(w, h, n)).toDataURL('image/webp', 0.8);
  },
  [scene, W, H, samples],
);
const bytes = Buffer.from(data.split(',')[1], 'base64');
writeFileSync(out, bytes);
console.log(`${out}: ${Math.round(bytes.length / 1024)} KB`);
await browser.close();
