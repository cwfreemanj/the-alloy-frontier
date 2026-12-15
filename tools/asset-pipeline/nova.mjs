// Nova VFX (a canvas effect studio the creative director supplied, 14 Dec 2026): a chosen set of its effects drawn into
// flipbook sheets for fx/Nova.ts: 36 frames, 6 × 6 cells of CELL px, as WebP with alpha, plus nova.json (each
// effect's length and whether it loops). Its drawing code runs in a headless browser, as the studio's own export does.
//
// Usage: node nova.mjs (reads source-assets/Nova/Nova-Studio.html; needs Playwright's Chrome).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { OUT, SOURCE } from './paths.mjs';

const CELL = 128;
/**
 * id: [Nova effect, palette, why, overlay?, its palette?]. Overlays are drawn under the effect on its timeline, as the
 * studio's Overlay does; palettes are the studio's twelve (an elite's fall comes in its element's).
 */
export const NOVA = {
  crit: ['crown-break', 'Solar', 'a critical hit', 'triple-talon', 'Solar'],
  cross: ['cross-rend', 'Blood', 'a heavy blade landing'],
  shatter: ['glass-shatter', 'Aurora', 'a guard broken, glass and ice breaking', 'resonance', 'Pearl'],
  crush: ['gravity-crush', 'Void', "an elite's slam", 'fault-line', 'Void'],
  fault: ['fault-line', 'Ember', 'a heavy blow driven into the ground', 'cinder-drift', 'Ember'],
  sky: ['sky-strike', 'Iris', 'lightning striking (thunder arrow)', 'tesla-orb', 'Aurora'],
  chain: ['chain-reaction', 'Aurora', 'chain lightning leaping'],
  inferno: ['inferno-pillar', 'Ember', 'the fireball bursting', 'phoenix-heart', 'Sun'],
  frost: ['winter-crown', 'Pearl', 'an ice arrow landing', 'diamond-dust', 'Pearl'],
  geyser: ['geyser', 'Aurora', "the mere's water bursting up", 'ripple-well', 'Aurora'],
  spores: ['spore-cloud', 'Venom', 'spores drifting'],
  sigil: ['sun-covenant', 'Solar', "a fire skill's casting circle"],
  sigil_ice: ['moon-dial', 'Iris', "a frost or storm skill's casting circle"],
  sigil_grove: ['serpent-gate', 'Mint', "the staff's casting circle"],
  renew: ['renewal', 'Mint', 'healing (a potion drunk)', 'mana-spring', 'Mint'],
  ascend: ['ascension', 'Solar', 'levelling up', 'seraph-wings', 'Solar'],
  warp: ['warp-jump', 'Pearl', 'a dodge roll'],
  bloom_fire: ['nova-bloom', 'Ember', 'an elite of fire falling'],
  bloom_ice: ['nova-bloom', 'Pearl', 'an elite of ice falling'],
  bloom_glass: ['nova-bloom', 'Aurora', 'an elite of glass falling'],
  bloom_grove: ['nova-bloom', 'Venom', 'an elite of the grove falling'],
  bloom_stone: ['nova-bloom', 'Solar', 'an elite of stone falling'],
  bloom_mere: ['nova-bloom', 'Iris', 'an elite of the mere falling'],
};

const page0 = path.join(SOURCE, 'Nova', 'Nova-Studio.html');
const DEST = path.join(OUT, 'vfx', 'nova');
fs.mkdirSync(DEST, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
const page = await b.newPage();
await page.goto(pathToFileURL(page0).href);
await page.waitForFunction(() => !!globalThis.Nova);
const index = {};
let total = 0;
for (const [id, [nova, palette, , overlay, overPalette]] of Object.entries(NOVA)) {
  const r = await page.evaluate(
    ([nova, palette, CELL, overlay, overPalette]) => {
      const item = Nova.list.find((a) => a.id === nova);
      const over = overlay ? Nova.list.find((a) => a.id === overlay) : null;
      const sheet = document.createElement('canvas');
      sheet.width = sheet.height = CELL * 6;
      const s = sheet.getContext('2d');
      const cell = document.createElement('canvas');
      cell.width = cell.height = CELL;
      const c = cell.getContext('2d');
      for (let j = 0; j < 36; j++) {
        c.clearRect(0, 0, CELL, CELL);
        if (over) Nova.draw(c, overlay, (j / 36) * over.duration, CELL / 2, CELL / 2, CELL, { palette: overPalette });
        Nova.draw(c, nova, (j / 36) * item.duration, CELL / 2, CELL / 2, CELL, { palette });
        s.drawImage(cell, (j % 6) * CELL, Math.floor(j / 6) * CELL);
      }
      return { png: sheet.toDataURL('image/png'), duration: item.duration, loop: item.loop && (!over || over.loop) };
    },
    [nova, palette, CELL, overlay ?? null, overPalette ?? null],
  );
  const file = path.join(DEST, `${id}.webp`);
  await sharp(Buffer.from(r.png.split(',')[1], 'base64')).webp({ quality: 74, alphaQuality: 85 }).toFile(file);
  const n = fs.statSync(file).size;
  total += n;
  index[id] = { duration: r.duration, loop: r.loop };
  console.log(id, nova, (n / 1024).toFixed(1), 'KB');
}
fs.writeFileSync(path.join(DEST, 'nova.json'), JSON.stringify(index, null, 1) + '\n');
console.log('total', (total / 1024).toFixed(1), 'KB');
await b.close();
