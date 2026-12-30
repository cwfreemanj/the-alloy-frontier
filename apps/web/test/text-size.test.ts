/** How big the interface's text is (docs/text-size.md): the size for a window, the build step, and what the style sheets ask for. */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { designPx, toRem, withTextSize } from '../designPx';
import { interfaceSize, isTextSize, LEAST_ROOM, rem, TEXT_SIZES, type TextSize } from '../src/ui/textSize';

const UI = resolve(import.meta.dirname, '../src/ui');
/** Every style sheet of the interface, without its comments. */
const SHEETS = readdirSync(UI)
  .filter((f) => f.endsWith('.css'))
  .map((name) => ({ name, css: readFileSync(resolve(UI, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ') }));
const PICKS = Object.keys(TEXT_SIZES) as TextSize[];

describe('the size for a window', () => {
  it('is one screen pixel to a design pixel in a small window, and grows with the window', () => {
    for (const [w, h, scale] of [
      [1100, 680, 1],
      [1280, 720, 1],
      [1366, 768, 1],
      [1536, 864, 1],
      [1920, 912, 1.2], // a browser's window on a 1920 x 1080 screen
      [1920, 1080, 1.2],
      [2560, 1440, 1.6],
      [3840, 2160, 2.4],
    ])
      expect(interfaceSize(w, h, 'normal').scale, `${w} x ${h}`).toBeCloseTo(scale, 3);
  });

  it('never leaves a larger text size less room than every screen fits in', () => {
    for (let w = 1000; w <= 3900; w += 145)
      for (let h = 560; h <= 2200; h += 105)
        for (const pick of PICKS) {
          const { scale } = interfaceSize(w, h, pick);
          expect(w / scale, `${w} x ${h}, ${pick}: width`).toBeGreaterThanOrEqual(Math.min(w, LEAST_ROOM.w) - 0.01);
          expect(h / scale, `${w} x ${h}, ${pick}: height`).toBeGreaterThanOrEqual(Math.min(h, LEAST_ROOM.h) - 0.01);
        }
  });

  it('goes up with the text size, and says how much of it is the text size', () => {
    for (const [w, h] of [[1366, 768], [1920, 1080], [2560, 1440]]) {
      const all = PICKS.map((p) => interfaceSize(w, h, p));
      for (let i = 1; i < all.length; i++) expect(all[i].scale, `${w} x ${h}: ${PICKS[i]}`).toBeGreaterThan(all[i - 1].scale);
      expect(all[PICKS.indexOf('normal')].text).toBe(1);
      for (const s of all) expect(s.scale / s.text).toBeCloseTo(all[PICKS.indexOf('normal')].scale, 6);
    }
    expect(interfaceSize(1920, 1080, 'very large').scale).toBeCloseTo(1.2 * 1.3, 3); // the whole step fits at 1080p
  });

  it('knows its own text sizes from anything else a kept setting could hold', () => {
    for (const p of PICKS) expect(isTextSize(p)).toBe(true);
    for (const x of ['huge', 'toString', '', 3, null, undefined, {}]) expect(isTextSize(x), String(x)).toBe(false);
  });
});

describe('design pixels', () => {
  it('become sixteenths of the page’s font size', () => {
    expect(toRem('16px')).toBe('1rem');
    expect(toRem('13px')).toBe('0.8125rem');
    expect(toRem('0 -8px 24px rgba(0, 0, 0, 0.5)')).toBe('0 -0.5rem 1.5rem rgba(0, 0, 0, 0.5)');
    expect(toRem('calc(100vh - 336px)')).toBe('calc(100vh - 21rem)');
    expect(rem(6)).toBe('0.375rem'); // the same, for a style set in code
  });

  it('leave hairlines, and what is in quotes or a url, as they are', () => {
    expect(toRem('1px solid #333')).toBe('1px solid #333');
    expect(toRem('inset 0 -1px 0 0.5px red')).toBe('inset 0 -1px 0 0.5px red');
    expect(toRem(`url("data:image/svg+xml,width='22px'") 0 0 / 22px`)).toBe(`url("data:image/svg+xml,width='22px'") 0 0 / 1.375rem`);
    expect(toRem(`'12px'`)).toBe(`'12px'`);
  });

  it('take the text size along where text is sized by the window', () => {
    expect(withTextSize('0.92vw')).toBe('calc(0.92vw * var(--text-size, 1))');
    expect(withTextSize('15px')).toBe('15px');
  });

  it('are changed in every declaration and in the rules for small windows', () => {
    const decls = [
      { prop: 'padding', value: '8px 2vw' },
      { prop: 'font', value: '600 clamp(12px, 1.5vh, 16px) / 1.2 serif' },
    ];
    const rules = [{ params: 'page (max-width: 1250px)' }];
    designPx().Once({ walkDecls: (f) => decls.forEach(f), walkAtRules: (name, f) => name === 'container' && rules.forEach(f) });
    expect(decls.map((d) => d.value)).toEqual(['0.5rem 2vw', '600 clamp(0.75rem, calc(1.5vh * var(--text-size, 1)), 1rem) / 1.2 serif']);
    expect(rules[0].params).toBe('page (max-width: 78.125rem)');
  });
});

describe('the style sheets', () => {
  /** The least size, in design pixels, each font declaration can give. */
  const sizes = SHEETS.flatMap(({ name, css }) =>
    [...css.matchAll(/([^{};]*)\{([^{}]*)\}/g)].flatMap(([, selector, body]) =>
      [...body.matchAll(/(?:^|[;\s])font(?:-size)?\s*:\s*([^;]+)/g)].map(([, value]) => {
        const size = value.match(/(?:^|[\s(])(\d*\.?\d+)(px|em)\b/); // the first is the size; a clamp()'s first is its least
        return { at: `${name}: ${selector.trim().replace(/\s+/g, ' ')} { ${value.trim()} }`, selector: selector.trim(), n: size ? Number(size[1]) : null, unit: size?.[2] };
      }),
    ),
  );

  it('ask for no text under 12px', () => {
    expect(sizes.filter((s) => s.unit === 'px').length).toBeGreaterThan(300);
    expect(sizes.filter((s) => s.unit === 'px' && s.n! < 12).map((s) => s.at)).toEqual([]);
    expect(sizes.filter((s) => s.unit === 'em' && s.n! < 0.85).map((s) => s.at)).toEqual([]);
  });

  it('give 15px or more to what is read while playing', () => {
    for (const read of ['.toast', '.prompt', '.caption p', '.qt-step', '.qt-desc', '.qt-row, .qt-con', '.chat', '.bubble', '.hud-who', '.npc-label .nm', '.player-label .nm']) {
      const s = sizes.find((x) => x.selector === read && x.unit === 'px');
      expect(s, read).toBeDefined();
      expect(s!.n, s!.at).toBeGreaterThanOrEqual(15);
    }
  });

  it('ask for the room there is, never the window’s own pixels, which know no text size', () => {
    for (const { name, css } of SHEETS) expect(css.match(/@media[^{]*(width|height)[^{]*/g), name).toBeNull();
  });
});
