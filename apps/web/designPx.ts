/**
 * A px in the interface's style sheets is a design pixel: a thing's size while the interface is drawn at its normal size
 * (docs/text-size.md). This step of the build (PostCSS, in vite.config.ts) sends them to the browser as rem, sixteenths of
 * the page's font size, which src/ui/textSize.ts sets from the window and the text size the player picked. So the text and
 * the boxes round it grow together, and a style sheet is still written, and read, in px.
 */

/** 13px -> 0.8125rem. A hairline (1px or less) stays a pixel of the screen, and so does what's in quotes or a url(). */
export function toRem(value: string): string {
  const kept: string[] = [];
  return value
    .replace(/url\([^)]*\)|"[^"]*"|'[^']*'/g, (m) => `\u0000${kept.push(m) - 1}\u0000`)
    .replace(/(^|[^\w.#-])(-?\d*\.?\d+)px\b/g, (all: string, before: string, n: string) => (Math.abs(Number(n)) <= 1 ? all : `${before}${Number((Number(n) / 16).toFixed(5))}rem`))
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => kept[Number(i)]);
}

/** Text sized by the window (0.9vw, 1.5vh) follows the text size the player picked too. */
export const withTextSize = (value: string): string => value.replace(/(-?\d*\.?\d+)(vw|vh)\b/g, 'calc($1$2 * var(--text-size, 1))');

/** As much of PostCSS as the step uses. */
interface Sheet {
  walkDecls(each: (d: { prop: string; value: string }) => void): void;
  walkAtRules(name: string, each: (r: { params: string }) => void): void;
}

export const designPx = () => ({
  postcssPlugin: 'design-px',
  Once(sheet: Sheet): void {
    sheet.walkDecls((d) => {
      if (d.value.includes('px')) d.value = toRem(d.value);
      if (/^font(-size)?$/.test(d.prop)) d.value = withTextSize(d.value);
    });
    // @container page (max-width: 1250px): the room there is, counted in design pixels.
    sheet.walkAtRules('container', (r) => {
      r.params = toRem(r.params);
    });
  },
});
