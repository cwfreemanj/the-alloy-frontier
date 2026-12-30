/**
 * The emote wheel (14 Dec 2026, the creative director): hold E and a wheel of emotes comes up; point at one and let go
 * to play it. Let go in the middle and the wheel stays open, to click one or to customise which emotes it holds (eight
 * slots, from every emote there is; kept in this browser). The emotes are the chat's (docs/chat.md): played to people
 * nearby when online, and on your own character either way.
 */
import { EMOTES, emoteDef } from '@alloy/protocol';
import { EMOTE_CLIPS } from '../entities/models/animSets';
import { h } from './dom';
import { rem, uiScale } from './textSize';

const KEY = 'alloy-frontier.emote-wheel.v1';
export const WHEEL_SLOTS = 8;
/** The wheel before it's customised: the emotes with an animation first. */
export const DEFAULT_WHEEL = ['wave', 'dance', 'cheer', 'sit', 'talk', 'kneel', 'shadowbox', 'conjure'];

/** The wheel's emotes, as saved (unknown or repeated ids dropped, and filled up from the default). */
export function loadWheel(raw: string | null = readSaved()): string[] {
  let saved: unknown = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    saved = null;
  }
  const out: string[] = [];
  for (const id of Array.isArray(saved) ? saved : []) if (emoteDef(id) && !out.includes(id as string) && out.length < WHEEL_SLOTS) out.push(id as string);
  for (const id of DEFAULT_WHEEL) if (out.length < WHEEL_SLOTS && !out.includes(id) && emoteDef(id)) out.push(id);
  for (const e of EMOTES) if (out.length < WHEEL_SLOTS && !out.includes(e.id)) out.push(e.id);
  return out;
}

function readSaved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Which slot the pointer is over, from where it is relative to the wheel's middle (null in the middle). */
export function slotAt(dx: number, dy: number, deadZone = 40): number | null {
  if (Math.hypot(dx, dy) < deadZone) return null;
  // Slot 0 at the top, going round clockwise.
  const a = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
  return Math.round(a / ((Math.PI * 2) / WHEEL_SLOTS)) % WHEEL_SLOTS;
}

export class EmoteWheel {
  readonly el: HTMLElement;
  private slots: string[] = loadWheel();
  private hovered: number | null = null;
  private editing: number | null = null;
  private centre = { x: 0, y: 0 };
  private moved = { x: 0, y: 0 };
  isOpen = false;

  /** play: an emote chosen; opened/closed: so the game can free and take back the pointer. */
  constructor(private readonly hooks: { play(id: string): void; opened(): void; closed(): void }) {
    this.el = h('div', { class: 'emote-wheel', 'data-testid': 'emote-wheel', hidden: true });
    // Pointing: by where the cursor is, or, while the mouse is still captured (the wheel's first moment, before the
    // browser frees the cursor), by how far it has been moved since the wheel opened. (14 Dec 2026, the creative
    // director: the first time, the wheel stayed up: the cursor was still captured at the middle, so no slot was ever
    // pointed at and letting go of E kept it open.)
    window.addEventListener('mousemove', (ev) => {
      if (!this.isOpen) return;
      if (document.pointerLockElement) {
        this.moved.x += ev.movementX;
        this.moved.y += ev.movementY;
        this.point(this.centre.x + this.moved.x, this.centre.y + this.moved.y);
      } else this.point(ev.clientX, ev.clientY);
    });
    this.el.addEventListener('mousedown', (ev) => {
      if (ev.target === this.el) this.close();
    });
    window.addEventListener('keydown', (ev) => {
      if (this.isOpen && ev.code === 'Escape') {
        ev.stopPropagation();
        this.close();
      }
    });
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.slots = loadWheel();
    this.hovered = null;
    this.editing = null;
    this.moved = { x: 0, y: 0 };
    this.el.hidden = false;
    this.render();
    this.hooks.opened();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.hovered = null;
    this.editing = null;
    this.el.hidden = true;
    this.hooks.closed();
  }

  /** E let go: play what's pointed at, or stay open to click or customise. */
  release(): void {
    if (!this.isOpen || this.editing !== null) return;
    if (this.hovered !== null) this.choose(this.hovered);
  }

  private choose(i: number): void {
    const id = this.slots[i];
    this.close();
    if (id) this.hooks.play(id);
  }

  private point(x: number, y: number): void {
    if (this.editing !== null) return;
    const i = slotAt((x - this.centre.x) / uiScale(), (y - this.centre.y) / uiScale());
    if (i === this.hovered) return;
    this.hovered = i;
    this.el.querySelectorAll('.ew-slot').forEach((s, k) => s.classList.toggle('on', k === i));
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.slots));
    } catch {
      /* private mode: kept for this visit only */
    }
  }

  private render(): void {
    const R = 150;
    const ring = h('div', { class: 'ew-ring' });
    this.slots.forEach((id, i) => {
      const def = emoteDef(id);
      const a = (i / WHEEL_SLOTS) * Math.PI * 2;
      const slot = h(
        'button',
        {
          type: 'button',
          class: `ew-slot${EMOTE_CLIPS[id] ? '' : ' still'}${this.editing === i ? ' editing' : ''}`,
          'data-testid': `emote-slot-${i}`,
          style: `left:${rem(Math.sin(a) * R)}; top:${rem(-Math.cos(a) * R)}`,
          title: EMOTE_CLIPS[id] ? def?.label ?? id : `${def?.label ?? id} (shown in chat; no animation yet)`,
          onclick: () => (this.editing !== null ? ((this.editing = i), this.render()) : this.choose(i)),
        },
        def?.label ?? id,
      );
      ring.append(slot);
    });
    const middle = h(
      'div',
      { class: 'ew-middle' },
      ...(this.editing === null
        ? [h('div', { class: 'ew-hint' }, 'Point and let go of E'), h('button', { type: 'button', class: 'btn ew-edit', 'data-testid': 'emote-customise', onclick: () => ((this.editing = 0), this.render()) }, 'Customise')]
        : [h('div', { class: 'ew-hint' }, `Slot ${this.editing + 1}: pick an emote`), h('button', { type: 'button', class: 'btn ew-edit', 'data-testid': 'emote-done', onclick: () => ((this.editing = null), this.render()) }, 'Done')]),
    );
    const picker =
      this.editing === null
        ? null
        : h(
            'div',
            { class: 'ew-picker', 'data-testid': 'emote-picker' },
            ...EMOTES.map((e) =>
              h(
                'button',
                {
                  type: 'button',
                  class: `btn${this.slots.includes(e.id) ? ' used' : ''}`,
                  'data-testid': `emote-pick-${e.id}`,
                  onclick: () => {
                    const i = this.editing!;
                    const was = this.slots.indexOf(e.id);
                    // Already on the wheel: the two swap places.
                    if (was >= 0) this.slots[was] = this.slots[i];
                    this.slots[i] = e.id;
                    this.save();
                    this.editing = (i + 1) % WHEEL_SLOTS;
                    this.render();
                  },
                },
                e.label,
                EMOTE_CLIPS[e.id] ? h('span', { class: 'ew-anim', title: 'Animated' }, '●') : null,
              ),
            ),
          );
    this.el.replaceChildren(h('div', { class: 'ew-wheel' }, ring, middle), picker ?? '');
    requestAnimationFrame(() => {
      const r = ring.getBoundingClientRect();
      this.centre = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  }
}
