/**
 * The map of the area (M) and what it's drawn from (docs/map.md).
 *
 * `AreaMaps` draws the world's map once, in spare moments from the title screen on (a few milliseconds at a go, so
 * nothing stutters), and each place's small map when it's first wanted; the small map in the corner and the map panel
 * both draw from what it keeps. `AreaMapPanel` is the panel M opens: the whole area with you on it, zoomed with the wheel
 * and moved by dragging.
 */
import type { Vec2 } from '@alloy/game-rules';
import { placeAt } from '@alloy/world';
import { MAP_CELL, WORLD_SAMPLER, buildWorldMapData, fitView, mapAt, panBy, placeMapData, runAll, sampleGround, toScreen, zoomAbout, type AreaMapData, type MapView } from '../world/MapData';
import { bakeMap, drawMap, type MapImage } from './mapPaint';
import { h } from './dom';
import { icon } from './icons';
import { uiScale } from './textSize';
import './map.css';

/** Map a generator's progress (0..1) into [a, b] of a longer job. */
function* within<T>(gen: Generator<number, T, void>, a: number, b: number): Generator<number, T, void> {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    yield a + (b - a) * r.value;
  }
}

type Idle = (cb: (d: { timeRemaining(): number; didTimeout: boolean }) => void, o?: { timeout: number }) => number;

export class AreaMaps {
  private world: MapImage | null = null;
  private readonly places = new Map<string, MapImage>();
  private job: Generator<number, MapImage, void> | null = null;
  private scheduled = false;
  /** How much of the world's map is drawn (0..1). */
  progress = 0;

  /** Start drawing the world's map in spare moments. */
  start(): void {
    if (this.world || this.job) return;
    this.job = this.drawWorld();
    this.schedule();
  }

  private *drawWorld(): Generator<number, MapImage, void> {
    const data = yield* within(buildWorldMapData(), 0, 0.03);
    yield 0.03;
    const grid = yield* within(sampleGround(data.bounds, MAP_CELL, WORLD_SAMPLER), 0.03, 0.85);
    return yield* within(bakeMap(data, grid), 0.85, 1);
  }

  /** Spend up to `ms` drawing the world's map. True once it's done. */
  work(ms: number): boolean {
    if (!this.job) return !!this.world;
    const end = performance.now() + ms;
    do {
      const r = this.job.next();
      if (r.done) {
        this.world = r.value;
        this.job = null;
        this.progress = 1;
        return true;
      }
      this.progress = r.value;
    } while (performance.now() < end);
    return false;
  }

  private schedule(): void {
    if (this.scheduled || !this.job) return;
    this.scheduled = true;
    const idle = (window as unknown as { requestIdleCallback?: Idle }).requestIdleCallback;
    const go = (ms: number) => {
      this.scheduled = false;
      if (!this.work(ms)) this.schedule();
    };
    // In the browser's spare time; and when it has none (a slow machine, a busy scene), a little at least every 120 ms.
    if (idle) idle((d) => go(d.didTimeout ? 4 : Math.max(2, Math.min(10, d.timeRemaining()))), { timeout: 120 });
    else window.setTimeout(() => go(5), 30);
  }

  get ready(): boolean {
    return !!this.world;
  }

  /** The map for where someone stands (what it shows). */
  dataAt(p: Vec2): AreaMapData {
    return mapAt(p);
  }

  /** The drawn map for where someone stands: their place's (drawn at once, it's small), or the world's (null until drawn). */
  imageAt(p: Vec2): MapImage | null {
    const pl = placeAt(p);
    if (!pl) return this.world;
    let img = this.places.get(pl.id);
    if (!img) this.places.set(pl.id, (img = runAll(bakeMap(placeMapData(pl), null))));
    return img;
  }
}

/** What the panel shows that changes: where the player is and faces, the way to go, the party, the Depths' doors. */
export interface MapState {
  x: number;
  z: number;
  yaw: number;
  objective: Vec2 | null;
  party: ReadonlyArray<{ name: string; x: number; z: number }>;
  doors: ReadonlySet<string> | null;
  /** Where the player is, in words (the area they're in, or the place). */
  where: string;
}

/** The legend: what the marks mean. */
function legend(): HTMLElement {
  const item = (cls: string, text: string) => h('span', { class: 'amap-key' }, h('i', { class: `amap-sw ${cls}` }), text);
  return h(
    'footer',
    { class: 'amap-legend' },
    item('you', 'You'),
    item('goal', 'Where to go next'),
    item('party', 'Your party'),
    item('npc', 'People'),
    item('way', 'Way in'),
    item('road', 'Road'),
    item('water', 'Water'),
    item('deep', 'Too deep to wade'),
    item('house', 'Building'),
    item('wall', 'Wall'),
    item('edge', 'Edge of the walkable ground'),
    h('span', { class: 'spacer' }),
    h('span', { class: 'amap-hint' }, 'Wheel: zoom · Drag: move'),
  );
}

/** The map M opens (docs/map.md): the area you're in, with you on it. */
export class AreaMapPanel {
  readonly el: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly where: HTMLElement;
  private readonly note: HTMLElement;
  /** In design pixels (textSize.ts), as the map is drawn, so its words and marks are as big as the rest of the screen's. */
  private view: MapView | null = null;
  private area = '';
  private drag: { x: number; y: number } | null = null;
  private lastDraw = 0;
  private readonly started = performance.now();

  constructor(
    private readonly maps: AreaMaps,
    private readonly state: () => MapState,
    private readonly onClose: () => void,
  ) {
    this.canvas = h('canvas', { class: 'amap-canvas', 'data-testid': 'map-canvas', 'aria-label': 'Map of the area' }) as HTMLCanvasElement;
    this.where = h('span', { class: 'amap-where', 'data-testid': 'map-where' });
    this.note = h('div', { class: 'amap-note', role: 'status' });
    const btn = (label: string, testid: string, ic: string, fn: () => void) => h('button', { class: 'amap-btn', 'data-testid': testid, onclick: fn }, icon(ic), label);
    this.el = h(
      'div',
      { class: 'amap-wrap', role: 'dialog', 'aria-label': 'Map', 'data-testid': 'area-map' },
      h(
        'div',
        { class: 'amap' },
        h(
          'header',
          { class: 'amap-head' },
          icon('target'),
          h('h2', null, 'Map'),
          this.where,
          h('span', { class: 'spacer' }),
          btn('Find me', 'map-find-me', 'eye', () => this.findMe()),
          btn('Whole map', 'map-whole', 'grid', () => this.fit()),
          h('span', { class: 'amap-keys' }, h('kbd', null, 'M'), ' or ', h('kbd', null, 'Esc'), ' to close'),
          h('button', { class: 'amap-close', 'aria-label': 'Close', 'data-testid': 'map-close', onclick: () => this.onClose() }, icon('close')),
        ),
        h('div', { class: 'amap-view' }, this.canvas, this.note),
        legend(),
      ),
    );
    this.el.addEventListener('mousedown', (e) => {
      if (e.target === this.el) this.onClose();
    });
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.view) return;
      const [u, v] = this.under(e);
      this.view = zoomAbout(this.view, u, v, Math.pow(1.0018, -e.deltaY), this.minScale(), this.maxScale());
      this.lastDraw = 0;
    }, { passive: false });
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.drag = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.drag || !this.view) return;
      const img = this.image();
      const k = uiScale();
      this.view = panBy(this.view, (e.clientX - this.drag.x) / k, (e.clientY - this.drag.y) / k, img?.bounds ?? this.data().bounds);
      this.drag = { x: e.clientX, y: e.clientY };
      this.lastDraw = 0;
    });
    const stop = () => (this.drag = null);
    this.canvas.addEventListener('pointerup', stop);
    this.canvas.addEventListener('pointercancel', stop);
    this.canvas.addEventListener('dblclick', (e) => {
      if (!this.view) return;
      const [u, v] = this.under(e);
      this.view = zoomAbout(this.view, u, v, 2, this.minScale(), this.maxScale());
      this.lastDraw = 0;
    });
    requestAnimationFrame(() => this.tick());
  }

  /** Where on the map the mouse is, in design pixels. */
  private under(e: MouseEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / uiScale(), (e.clientY - r.top) / uiScale()];
  }

  /** The canvas's size in design pixels. */
  private size(): [number, number] {
    return [(this.canvas.clientWidth || 800) / uiScale(), (this.canvas.clientHeight || 600) / uiScale()];
  }

  private data(): AreaMapData {
    const s = this.state();
    return this.maps.dataAt(s);
  }

  private image(): MapImage | null {
    return this.maps.imageAt(this.state());
  }

  private fitScale(): number {
    const img = this.image();
    const b = img?.focus ?? this.data().bounds;
    return fitView(b, ...this.size()).scale;
  }

  private minScale(): number {
    return this.fitScale() * 0.8;
  }

  private maxScale(): number {
    return this.data().id === 'world' ? 9 : 14;
  }

  /** The whole area in view. */
  fit(): void {
    const b = this.image()?.focus ?? this.data().bounds;
    this.view = fitView(b, ...this.size());
    this.lastDraw = 0;
  }

  /** Close in on the player. */
  findMe(): void {
    const s = this.state();
    if (!this.view) this.fit();
    const v = this.view!;
    this.view = { ...v, cx: s.x, cz: s.z, scale: Math.min(this.maxScale(), Math.max(v.scale, this.fitScale() * 2.6, 3.4)) };
    this.lastDraw = 0;
  }

  private tick(): void {
    if (!this.el.isConnected) {
      // Not shown yet (the game appends it straight after): wait a moment; once closed, stop.
      if (performance.now() - this.started > 1000) return;
      requestAnimationFrame(() => this.tick());
      return;
    }
    // Drawing the world's map isn't finished: give it more time while the map is open.
    if (!this.maps.ready) this.maps.work(12);
    const now = performance.now();
    if (now - this.lastDraw > 33) {
      this.lastDraw = now;
      this.draw(now);
    }
    requestAnimationFrame(() => this.tick());
  }

  private draw(now: number): void {
    const s = this.state();
    const data = this.maps.dataAt(s);
    const img = this.maps.imageAt(s);
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    const k = uiScale();
    const [w, hgt] = this.size();
    const dpr = Math.min(2, window.devicePixelRatio || 1) * k;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(hgt * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(hgt * dpr);
    }
    if (this.view && (this.view.w !== w || this.view.h !== hgt)) this.view = { ...this.view, w, h: hgt };
    // A new area (walked into a place, or out of one), or a first look: the whole of it.
    if (data.id !== this.area || !this.view) {
      this.area = data.id;
      this.fit();
    }
    // The world's map arrived since: fit it, as it was meant to open.
    if (img && this.el.dataset.ready !== '1') {
      this.el.dataset.ready = '1';
      this.fit();
    }
    const v = this.view!;
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const me = drawMap(ctx, img, data, v, { player: { x: s.x, z: s.z, yaw: s.yaw }, objective: s.objective, party: s.party, doors: s.doors, time: (now - this.started) / 1000 });
    if (this.where.textContent !== s.where) this.where.textContent = s.where;
    this.note.textContent = img ? '' : `Drawing the map… ${Math.round(this.maps.progress * 100)}%`;
    this.note.style.display = img ? 'none' : '';
    // For the browser tests and anyone reading the page: where the player's mark is, in the page's pixels.
    this.el.dataset.area = data.id;
    this.el.dataset.playerU = (me.u * k).toFixed(1);
    this.el.dataset.playerV = (me.v * k).toFixed(1);
    this.el.dataset.scale = v.scale.toFixed(3);
    const c = toScreen(v, s.x, s.z);
    this.el.dataset.playerInView = c.u >= 0 && c.v >= 0 && c.u <= w && c.v <= hgt ? '1' : '0';
  }
}
