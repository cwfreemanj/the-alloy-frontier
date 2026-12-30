/**
 * How big the interface is drawn (docs/text-size.md).
 *
 * The style sheets are written in design pixels and reach the browser as rem (apps/web/designPx.ts), so the page's font
 * size, set here, is the size of everything: text, boxes, the play screen and the menus. It's one screen pixel to a design
 * pixel in a small window, grows with a larger one, and is multiplied by the text size the player picked, as far as the
 * screens still fit.
 */

/** The text sizes in the pause menu, and how many times the normal size each is. */
export const TEXT_SIZES = { small: 0.85, normal: 1, large: 1.15, 'very large': 1.3 } as const;
export type TextSize = keyof typeof TEXT_SIZES;
export const isTextSize = (x: unknown): x is TextSize => typeof x === 'string' && Object.hasOwn(TEXT_SIZES, x);

/**
 * The room the interface has at the normal size, in design pixels: a browser's own window on a 1920 x 1080 screen is about
 * 1920 x 912, so there and full screen alike a design pixel is 1.2 of the screen's.
 */
const ROOM = { w: 1600, h: 760 };
/** The least room every screen fits in. A larger text size stops growing there. */
export const LEAST_ROOM = { w: 1180, h: 640 };

/** For a window and a text size: screen pixels to a design pixel, and how much of that is the text size's doing. */
export function interfaceSize(w: number, h: number, pick: TextSize): { scale: number; text: number } {
  const normal = Math.max(1, Math.min(w / ROOM.w, h / ROOM.h));
  const most = Math.max(1, Math.min(w / LEAST_ROOM.w, h / LEAST_ROOM.h));
  const scale = Math.min(normal * TEXT_SIZES[pick], most);
  return { scale, text: scale / normal };
}

let scale = 1;
let picked: TextSize = 'normal';
let watching = false;

/** Screen pixels to a design pixel now: for what code draws on a canvas, or measures from the mouse. */
export const uiScale = (): number => scale;

/** A size in design pixels, for a style set in code: rem(6) is what 6px is in a style sheet. */
export const rem = (px: number): string => `${Number((px / 16).toFixed(4))}rem`;

function fit(): void {
  const s = interfaceSize(window.innerWidth, window.innerHeight, picked);
  scale = s.scale;
  const root = document.documentElement.style;
  root.fontSize = `${16 * s.scale}px`;
  root.setProperty('--text-size', String(s.text));
  // The style sheets' rules for small windows ask the page how much room it has (@container page). It answers from here on,
  // not from the style sheet: a page laid out before its font size is set goes on counting in the old one (Chrome 159).
  document.body.style.container = 'page / size';
}

/** Draw the interface at this text size, from now on and as the window changes. */
export function setTextSize(pick: TextSize): void {
  picked = pick;
  if (!watching) window.addEventListener('resize', fit);
  watching = true;
  fit();
}
