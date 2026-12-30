/**
 * Small icons for the menus, drawn as inline SVG (no external assets). 24×24 and coloured by CSS (currentColor): lines,
 * or solid shapes for those whose path starts with `#`.
 */

/** A cog: eight teeth round a hole. */
const COG = (() => {
  const at = (r: number, a: number) => `${(12 + r * Math.cos(a)).toFixed(1)} ${(12 + r * Math.sin(a)).toFixed(1)}`;
  const teeth = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return [at(7, a - 0.27), at(9.7, a - 0.17), at(9.7, a + 0.17), at(7, a + 0.27)].join('L');
  });
  return `M${teeth.join('L')}z M12 8.6a3.4 3.4 0 1 0 0.01 0z`;
})();
const P: Record<string, string> = {
  // Equipment slots
  head: 'M5 14a7 7 0 0 1 14 0v3H5z M8 17v3 M16 17v3 M9 11h6',
  shoulders: 'M3 12c2-4 5-5 9-5s7 1 9 5 M5 12v4 M19 12v4 M9 9l3 3 3-3',
  neck: 'M7 4c0 5 2 8 5 8s5-3 5-8 M12 12v3 M10 15h4l-2 5z',
  cape: 'M8 4h8l3 16-7-3-7 3z M10 4l2 3 2-3',
  chest: 'M7 4l-3 4 2 3v9h12v-9l2-3-3-4-3 2h-2z M12 8v12',
  belt: 'M3 10h18v4H3z M10 9h4v6h-4z M12 11v2',
  hands: 'M8 21v-7l-2-3V6h2v5 M8 11V4h2v7 M10 11V3h2v8 M12 11V4h2v8 M14 12V6h2v8l-2 7',
  legs: 'M7 3h10l-1 18h-3l-1-11-1 11H8z',
  feet: 'M8 3v11l-4 3v3h14v-3l-4-2V3z',
  ring: 'M12 9a6 6 0 1 0 0.01 0z M10 3h4l1 3H9z',
  tool: 'M4 20l9-9 M10 4c4-1 8 1 10 5-3-2-6-2-8 0 M12 9l3 3',
  // The three tools apart (the durability chips under the vitals).
  pickaxe: 'M12 9L4 21 M4 7c5-4 11-4 16 0 M12 5v4',
  hatchet: 'M7 21L15 5 M12 4l7 3-2 6-5-2',
  sickle: 'M6 21l3-4 M9 17c-3-6 1-13 9-13-4 2-6 6-5 10',
  weapon: 'M14 3h7v7L9 22l-3-3z M5 15l4 4 M3 21l3-3',
  offhand: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z M12 7v10',
  // Screens
  character: 'M12 3a4 4 0 1 0 0.01 0z M4 21c1-5 4-7 8-7s7 2 8 7',
  inventory: 'M6 8h12l1 13H5z M9 8V6a3 3 0 0 1 6 0v2 M9 12h6',
  proficiencies: 'M12 3l2.5 6 6.5.5-5 4.3 1.6 6.4L12 17l-5.6 3.2L8 13.8 3 9.5 9.5 9z',
  skills: 'M4 3.5l11 12 M20 3.5l-11 12 M6.2 14.2l4 4 M17.8 14.2l-4 4 M7.8 16.6L4 20.5 M16.2 16.6l3.8 3.9 M4 3.5l.8 3 M20 3.5l-.8 3',
  codex: 'M12 6.6C9.8 5.1 6.8 4.6 3 4.9v13.2c3.8-.3 6.8.2 9 1.8 2.2-1.6 5.2-2.1 9-1.8V4.9c-3.8-.3-6.8.2-9 1.7z M12 6.6v13.3',
  brand: '#M12 2.2L22.6 21.6h-4.9L12 10.9 6.3 21.6H1.4z M12 14.4l3.9 7.2H8.1z',
  close: 'M6 6l12 12 M18 6L6 18',
  coin: 'M12 4a8 8 0 1 0 0.01 0z M12 8v8 M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4',
  coins: 'M3 6.5c0-1.5 3.1-2.6 7-2.6s7 1.1 7 2.6-3.1 2.6-7 2.6-7-1.1-7-2.6z M3 6.5v3.3c0 1.5 3.1 2.6 7 2.6s7-1.1 7-2.6V6.5 M3 9.8v3.3c0 1.3 2.2 2.2 5.2 2.5 M8 15.2c0-1.5 3-2.6 6.6-2.6s6.6 1.1 6.6 2.6-3 2.6-6.6 2.6S8 16.7 8 15.2z M8 15.2v2.7c0 1.5 3 2.6 6.6 2.6s6.6-1.1 6.6-2.6v-2.7',
  emblem: 'M12 2l3 6 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1z M12 8v6',
  // Stats
  health: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  stamina: 'M13 2L5 13h6l-1 9 8-12h-6z',
  defense: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z',
  damage: 'M14 3h7v7L9 22l-3-3z',
  crit: 'M12 3v4 M12 17v4 M3 12h4 M17 12h4 M12 9a3 3 0 1 0 0.01 0z',
  speed: 'M4 12h10 M4 7h7 M4 17h7 M15 6l5 6-5 6',
  stagger: 'M4 18c4-2 4-10 8-12s4 10 8 12',
  strength: 'M5 14c0-4 3-7 7-7 2 0 3 1 3 3h3c1 0 2 1 2 3v5H9a4 4 0 0 1-4-4z',
  dexterity: 'M3 18c5 0 7-3 9-7s4-7 9-7 M15 4h6v6',
  vitality: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z M8 11h2l1-2 2 4 1-2h2',
  endurance: 'M13 2L5 13h6l-1 9 8-12h-6z',
  // Records and proficiencies
  enemies: 'M5 4l14 16 M19 4L5 20 M4 7l3-3 M17 20l3-3',
  forge: 'M3 10h14l-2 4H7l-1 3h8 M17 10l4-3 M9 17v3h6v-3',
  deaths: 'M12 3a7 7 0 0 0-7 7v4l2 2v4h10v-4l2-2v-4a7 7 0 0 0-7-7z M9 11h.01 M15 11h.01',
  time: 'M12 3a9 9 0 1 0 0.01 0z M12 7v5l3 3',
  rank: 'M12 2l3 6 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1z',
  mining: 'M4 20.5L15 9 M6.5 4.3C12.5 3.6 19.2 9.8 20 17.2 M6.5 4.3c3.7 1.2 6.3 2.7 8.5 4.7 M20 17.2c-.8-3.2-2.5-6-5-8.2 M13.2 7.6l3.2 3.2',
  woodcutting: '#M12 1.8l4.3 5.7h-2.2l3.9 4.9h-2.6l4.1 5.2H13.2V22h-2.4v-4.4H4.5l4.1-5.2H6l3.9-4.9H7.7z',
  herbalism: '#M20.7 3.3C11 3.5 4.5 8.2 4.7 16.2L2.9 20.5l1.7.7 1.5-3.5c8.6.6 14.5-4.8 14.6-14.4z M7.3 15.5c2.3-3.4 5-5.9 8.6-7.8-3.1 2.8-5.4 5.5-7.1 8.1z',
  smithing: '#M1.8 7.2h5.8V5.6h14.6V9c-3.2.2-5.3 1.5-6 3.7v1.5c0 1.1.8 1.7 2.6 2.1v2.5H6.4v-2.5c1.9-.4 2.7-1 2.7-2.1v-1.5C5.3 12.3 2.5 10.3 1.8 7.2z',
  slash: 'M4 20L20 4 M14 4h6v6',
  heavy: 'M5 19l9-9 M12 4l8 8-3 3-8-8z',
  guard: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M9 12l2 2 4-4',
  storm: 'M12 3a9 9 0 1 0 0.01 0z M13 6l-4 7h4l-2 5',
  // Awakenings (docs/awakenings.md): Débâcle's floes breaking along a line, Embâcle's rime.
  floes: 'M2 20l5-3 2.2 2.6-5 3z M9 15l5-3 2.2 2.6-5 3z M16 10l5-3 1.6 2.4-5 3z M5 13l3-5 M13 7l2-4',
  snowflake: 'M12 2v20 M3.3 7l17.4 10 M3.3 17l17.4-10 M9.8 3.8L12 6l2.2-2.2 M9.8 20.2L12 18l2.2 2.2',
  // Moves of the weapon skills (entities/models/skillMoves.ts)
  thrust: 'M3 12h15 M14 7l6 5-6 5 M3 8.5h5 M3 15.5h5',
  cut: 'M4 17C9 17 16 13 20 5 M20 5l-5.4 1.2 M20 5l-.8 5.4',
  sweep: 'M3 9c2 7 16 7 18 0 M21 9l-4.8 1.6 M21 9l.6 5 M7 18.5h10',
  knock: 'M4 5l8 8 M12 13l-5 .4 M12 13l-.4-5 M14 4l6 3v4c0 4-2.5 7-6 9',
  overhead: 'M12 3v13 M6.5 11l5.5 6 5.5-6 M4 21h16',
  spin: 'M20 12a8 8 0 1 1-2.6-5.9 M17.6 2.4l.2 4.2-4.2.3',
  slam: 'M12 2v9 M8 7.5l4 4 4-4 M12 13.5c-5 0-9 1.6-9 3.5s4 3.5 9 3.5 9-1.6 9-3.5-4-3.5-9-3.5z M8.5 17h7',
  shoot: 'M6 3c7 3 10 6 10 9s-3 6-10 9 M6 3v18 M3 12h18 M18 9l3 3-3 3',
  leap: 'M21 12H8 M12 8l-4 4 4 4 M3 5v14 M16 8h5 M16 16h5',
  cast: 'M4 20L14 10 M17 2.5l1 3.5 3.5 1-3.5 1-1 3.5-1-3.5-3.5-1 3.5-1z',
  burn: 'M12 21c-4 0-6-2.6-6-5.6 0-3.6 4-5.4 4-10.4 3 2 8 5.6 8 10.4 0 3-2 5.6-6 5.6z M12 21v-6',
  lock: 'M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3',
  info: 'M12 3a9 9 0 1 0 0.01 0z M12 11v6 M12 7h.01',
  // Forge screen
  ingot: 'M4 15l3-6h10l3 6z M4 15v3h16v-3 M8 12h8',
  flame: 'M12 21c-4 0-6-3-6-6 0-4 4-6 4-11 3 2 7 6 7 11 0 3-2 6-5 6z M12 21c-2 0-3-1.5-3-3 0-2 2-3 2-5 2 1 4 3 4 5 0 1.5-1 3-3 3z',
  hammer: 'M4 20l9-9 M10 6l4-3 6 6-3 4z M13 9l2 2',
  quench: 'M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z M9 15a3 3 0 0 0 3 3',
  scales: 'M12 4v16 M8 20h8 M5 7h14 M5 7l-3 6a3 3 0 0 0 6 0z M19 7l-3 6a3 3 0 0 0 6 0z',
  feather: 'M20 4C11 4 6 9 5 19 M5 19l3-3 M9 15c5 0 9-4 11-11 M12 12h4',
  scroll: 'M7 4h11v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-1h11v1a3 3 0 0 0 3 3 M7 4a2 2 0 0 0-2 2v10 M10 8h5 M10 11h5',
  target: 'M12 3a9 9 0 1 0 0.01 0z M12 8a4 4 0 1 0 0.01 0z M12 2v4 M12 18v4 M2 12h4 M18 12h4',
  gear: COG,
  users: 'M9 4a3 3 0 1 0 0.01 0z M3 19c0-4 3-6 6-6s6 2 6 6 M16 5a3 3 0 0 1 0 6 M18 14c2 1 3 3 3 5',
  box: 'M4 8l8-4 8 4v9l-8 4-8-4z M4 8l8 4 8-4 M12 12v9',
  ore: 'M5 16l2-7 5-4 6 3 2 7-5 4H9z M9 10l3 2 3-2 M12 12v5',
  log: 'M7 6h11a3 6 0 0 1 0 12H7 M7 6a3 6 0 1 0 0.01 0z M7 10a1 2 0 1 0 0.01 0z',
  crystal: 'M12 2l5 7-5 13-5-13z M7 9h10 M12 2v20',
  // People
  chat: 'M4 5h16v11H11.5L7 20v-4H4z M8 9h8 M8 12.5h5',
  banner: 'M6 2.5v19 M6 4h13l-3.2 4.5L19 13H6 M4 21.5h4',
  add: 'M12 5v14 M5 12h14',
  leave: 'M10 4H5v16h5 M14 8l4 4-4 4 M18 12H9',
  notice: 'M5 4h14v16H5z M12 4v3 M8.5 10h7 M8.5 13h7 M8.5 16h4',
  // Menus
  perks: 'M12 1.8L22.2 12 12 22.2 1.8 12z M12 6.2l1.5 4.3 4.3 1.5-4.3 1.5L12 17.8l-1.5-4.3L6.2 12l4.3-1.5z',
  laurel: 'M10.5 21C5 19.5 2.5 13.5 4.3 5.5 M13.5 21C19 19.5 21.5 13.5 19.7 5.5 M4 9.5L1.8 7.5 M3.7 13.5L1 12.5 M5 17.2l-3 .3 M7.5 19.7l-2 1.8 M4.2 8.5l2.6-1.7 M3.8 12.8l3-1.3 M5 16.5l2.5-2 M20 9.5l2.2-2 M20.3 13.5l2.7-1 M19 17.2l3 .3 M16.5 19.7l2 1.8 M19.8 8.5l-2.6-1.7 M20.2 12.8l-3-1.3 M19 16.5l-2.5-2',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  drop: 'M12 3v11 M7 10l5 5 5-5 M4 20h16',
  give: 'M3 14h4l4-3h4a1.5 1.5 0 0 1 0 3h-4 M15 12l5-3a1.5 1.5 0 0 1 1 3l-6 6H7l-4 1 M12 3v5 M9.5 5.5L12 3l2.5 2.5',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13 M10 11v5 M14 11v5',
  check: 'M5 12l5 5L19 7',
  up: 'M12 19V6 M6 12l6-6 6 6',
  repick: 'M19 8a8 8 0 1 0 1 6 M20 3v6h-6',
  back: 'M15 5l-7 7 7 7',
  eye: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7z M12 9a3 3 0 1 0 0.01 0z',
  crown: 'M4 18h16 M4 15l-1-8 5 4 4-6 4 6 5-4-1 8z',
  pick: 'M4 20l9-9 M10 4c4-1 8 1 10 5-3-2-6-2-8 0 M12 9l3 3',
  mouse: 'M12 3a5 5 0 0 0-5 5v8a5 5 0 0 0 10 0V8a5 5 0 0 0-5-5z M12 7v3',
  flask: 'M9 3h6 M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3 M7 15h10',
  rating: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M12 8l1.2 2.6 2.8.3-2.1 1.9.6 2.8L12 14.2 9.5 15.6l.6-2.8L8 10.9l2.8-.3z',
};

export type IconName = keyof typeof P;
/** Whether there is an icon of this name (otherwise `icon` draws an "i"). */
export const hasIcon = (name: string): boolean => Object.prototype.hasOwnProperty.call(P, name);

export function icon(name: string, cls = ''): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `ico ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  const d = P[name] ?? P.info;
  path.setAttribute('d', d.replace('#', ''));
  if (d.startsWith('#')) path.setAttribute('style', 'fill:currentColor;stroke:none;fill-rule:evenodd');
  svg.append(path);
  return svg;
}
