/**
 * Another player's information box (playtest 3 Dec): look straight at them and press E.
 *
 * - Their figure, wearing and holding what they show, turning in a small 3D view (drag to turn).
 * - What they wear: each piece pictured, with its rarity, rating and damage or defense.
 * - Their stats: health, stamina, defense, damage, attributes and crafting levels.
 * - Everything you can do with them: whisper, add as a friend, invite to your party or guild, trade (the same
 *   buttons as the people list; the server decides).
 *
 * A signed-in player's details come from the world server (the character it owns). A guest's things live in their
 * browser, so for them the box shows what their avatar shows: their weapon, shield, helmet and armour.
 */
import { getBlueprint, RARITY_LABEL, type ItemInstance, type Rarity } from '@alloy/item-gen';
import { ATTRIBUTES, type AttributeId } from '@alloy/game-rules';
import type { AvatarState, InspectView } from '@alloy/protocol';
import { isPlayerCharacter, DEFAULT_PLAYER_CHARACTER } from '../entities/models/Characters';
import { RARITY_COLORS, buildSword, buildWorkshopWeapon } from '../entities/Weapons';
import { lookFromNet, wornFromNet } from '../entities/Gear';
import { CharacterPreview } from './CharacterPreview';
import { clear, h } from './dom';
import { thumb } from './ItemThumbs';
import { personButtons, type Person, type PersonActions } from './People';

const SLOT_LABEL: Record<string, string> = {
  weapon: 'Main hand',
  offhand: 'Off hand',
  head: 'Head',
  shoulders: 'Shoulders',
  chest: 'Chest',
  hands: 'Hands',
  legs: 'Legs',
  feet: 'Feet',
  cape: 'Cape',
  neck: 'Neck',
  ring1: 'Ring',
  ring2: 'Ring',
  belt: 'Belt',
};
const SLOT_ORDER = Object.keys(SLOT_LABEL);

/** A piece as the box shows it, from the server's view or from what an avatar shows. */
interface Piece {
  slot: string;
  bp: string;
  rar: string;
  lk?: string;
  name: string;
  rating?: number;
  dmg?: number;
  def?: number;
  fx?: string[];
  broken?: boolean;
}

/** What an avatar shows: the weapon, shield, helmet and body armour (a guest's, or before the server answers). */
function shownPieces(s: AvatarState): Piece[] {
  const name = (bp: string) => getBlueprint(bp)?.name ?? bp.replace(/_/g, ' ');
  const out: Piece[] = [];
  if (s.wpn) out.push({ slot: 'weapon', bp: s.wpn.bp, rar: s.wpn.rar, lk: s.wpn.lk, name: name(s.wpn.bp) });
  if (s.gr?.o) out.push({ slot: 'offhand', bp: s.gr.o, rar: s.gr.or ?? 'common', lk: s.gr.ol, name: name(s.gr.o) });
  if (s.gr?.h) out.push({ slot: 'head', bp: s.gr.h, rar: s.gr.hr ?? 'common', lk: s.gr.hl, name: name(s.gr.h) });
  for (const a of s.ar ?? []) out.push({ slot: getBlueprint(a.b)?.equip?.slot ?? 'chest', bp: a.b, rar: a.r, lk: a.l, name: name(a.b) });
  return out;
}

export class InspectPanel {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Player', 'data-testid': 'inspect' });
  private preview: CharacterPreview | null = null;
  private view: InspectView | null | undefined = undefined;

  constructor(
    readonly id: string,
    private name: string,
    private state: () => AvatarState | null,
    private dist: () => number | null,
    private inParty: () => boolean,
    private actions: PersonActions,
    private onClose: () => void,
    /** Whether the server will answer (online); offline, only the avatar is known. */
    private asking: boolean,
  ) {
    const s = state();
    if (s) {
      const mdl = isPlayerCharacter(s.mdl) ? s.mdl : DEFAULT_PLAYER_CHARACTER;
      const found = s.wpn?.lk ? lookFromNet(s.wpn.lk) : undefined;
      const weapon = s.wpn
        ? found
          ? buildWorkshopWeapon(s.wpn.bp, s.wpn.rar, found, s.wpn.imb).group
          : buildSword({ blueprintId: s.wpn.bp, forge: { specialization: s.wpn.spec }, result: { imbuements: s.wpn.imb ? ['storm_arc'] : [], rarity: s.wpn.rar } } as unknown as ItemInstance).group
        : undefined;
      this.preview = new CharacterPreview(mdl, null, weapon ?? buildSword(null).group);
      this.preview.canvas.setAttribute('aria-label', `${name}`);
      this.preview.canvas.setAttribute('data-testid', 'inspect-preview');
      this.preview.setGear(wornFromNet(s.gr, s.ar));
      this.preview.faceFront();
    }
    this.render();
  }

  /** The server's answer (null: a guest). */
  setView(view: InspectView | null): void {
    this.view = view;
    this.render();
  }

  dispose(): void {
    this.preview?.dispose();
    this.preview = null;
  }

  render(): void {
    clear(this.el);
    const s = this.state();
    const v = this.view;
    const pieces: Piece[] = (v ? v.gear : s ? shownPieces(s) : []).slice().sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
    const person: Person = { id: this.id, name: this.name, dist: this.dist(), inParty: this.inParty() };
    const hp = s ? h('div', { class: 'bar hp insp-hp' }, h('div', { class: 'fill', style: `width:${Math.max(0, Math.min(100, (s.hp / Math.max(1, s.mhp)) * 100))}%` }), h('span', { class: 'insp-hp-text' }, `${Math.round(s.hp)} / ${Math.round(s.mhp)}`)) : null;
    const stat = (label: string, value: string | number) => h('div', { class: 'insp-stat' }, h('span', { class: 'muted' }, label), h('b', null, String(value)));
    const note =
      v === undefined && this.asking
        ? 'Asking the world for their details…'
        : v === null || !this.asking
          ? 'A guest’s things live in their browser: this is what they show.'
          : null;
    this.el.append(
      h(
        'div',
        { class: 'panel insp', role: 'document' },
        h(
          'div',
          { class: 'insp-head' },
          h('div', null, h('h2', null, this.name), v?.title || s?.ttl ? h('div', { class: 'small ember' }, v?.title ?? s?.ttl) : null, h('div', { class: 'small muted' }, `${v ? `Adventurer rank ${v.rank}` : 'Adventurer'}${person.dist !== null ? ` · ${Math.round(person.dist)} m away` : ''}`)),
          h('span', { class: 'spacer' }),
          h('button', { class: 'close-x', 'aria-label': 'Close', title: 'Close (Esc)', onclick: this.onClose }, '✕'),
        ),
        h(
          'div',
          { class: 'insp-cols' },
          h('div', { class: 'insp-figure' }, h('div', { class: 'insp-model' }, this.preview?.canvas ?? h('div', { class: 'muted small' }, 'No 3D view here.')), hp, h('div', { class: 'small dim insp-hint' }, 'Drag to turn')),
          h(
            'div',
            { class: 'insp-info' },
            note ? h('div', { class: 'small muted', 'data-testid': 'inspect-note' }, note) : null,
            h('div', { class: 'insp-sub' }, 'Equipped'),
            pieces.length
              ? h(
                  'div',
                  { class: 'insp-gear', 'data-testid': 'inspect-gear' },
                  ...pieces.map((p) =>
                    h(
                      'div',
                      { class: 'insp-piece', style: `--rar:${RARITY_COLORS[p.rar as Rarity] ?? '#888'}`, title: p.fx?.length ? p.fx.join(', ') : '' },
                      thumb({ blueprint: p.bp, rarity: p.rar, look: lookFromNet(p.lk) }, 'thumb', p.name),
                      h(
                        'div',
                        { class: 'insp-piece-text' },
                        h('div', { class: 'small muted' }, SLOT_LABEL[p.slot] ?? p.slot),
                        h('div', { style: `color:${RARITY_COLORS[p.rar as Rarity] ?? 'inherit'}` }, p.name, p.broken ? h('span', { class: 'bad small' }, ' (broken)') : null),
                        h('div', { class: 'small muted' }, [RARITY_LABEL[p.rar as Rarity] ?? p.rar, p.rating !== undefined ? `rating ${p.rating}` : '', p.dmg !== undefined ? `${p.dmg} damage` : p.def !== undefined ? `${p.def} defense` : ''].filter(Boolean).join(' · ')),
                      ),
                    ),
                  ),
                )
              : h('div', { class: 'small muted' }, 'Nothing worn that shows.'),
            v
              ? h(
                  'div',
                  { class: 'insp-stats', 'data-testid': 'inspect-stats' },
                  h('div', { class: 'insp-sub' }, 'Stats'),
                  h('div', { class: 'insp-grid' }, stat('Max health', v.maxHealth), stat('Max stamina', v.maxStamina), stat('Defense', v.defense), stat('Weapon damage', v.damage), stat('Gear rating', v.rating)),
                  h('div', { class: 'insp-grid' }, ...Object.entries(v.attrs).map(([k, n]) => stat(ATTRIBUTES[k as AttributeId]?.name ?? k, n))),
                  h('div', { class: 'insp-grid' }, ...v.branches.map((b) => stat(b.name, b.level))),
                )
              : null,
            h('div', { class: 'insp-sub' }, 'Together'),
            h('div', { class: 'insp-actions', 'data-testid': 'inspect-actions' }, ...personButtons(person, this.actions, 'btn', this.onClose)),
          ),
        ),
      ),
    );
  }
}
