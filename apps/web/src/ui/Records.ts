/**
 * Records (docs/leaderboard.md): the leaderboard window (/records), for the prototype and testing. The world server keeps
 * the boards, read from signed-in characters as it saves them; this shows what it sends. Kept apart so it can be removed
 * or replaced: docs/leaderboard.md lists every line that wires it in.
 */
import { ENEMIES } from '@alloy/game-rules';
import { BOSS_TYPES, RECORDS, RECORD_IDS, isRecordId, ordinal, recordText, type RecordId, type RecordsBoardView, type RecordsRow, type RecordsView } from '@alloy/session';
import { clear, h } from './dom';
import { personDisc } from './Friends';
import { icon } from './icons';
import { heading, overWindow } from './Station';
import { Well } from './Tiles';
import { hideTip, tip, tipBox } from './Tip';

export interface RecordsHooks {
  /** Ask the world server for the boards. False when playing offline. */
  ask(): boolean;
  /** Show the window (a menu: the mouse is freed). */
  show(el: HTMLElement): void;
  hide(): void;
  isOpen(): boolean;
  /** Is this character signed in (only they are on the boards)? */
  signedIn(): boolean;
  /** This copy of the game has accounts (the contest copy hasn't: edition.ts). */
  accounts?: boolean;
}

/** Each board's picture, as the menus use them (the disciplines', the Codex's crown for bosses). */
const RECORD_ICON: Record<RecordId, string> = { rank: 'rank', mastery: 'weapon', smithing: 'smithing', crafting: 'gear', alchemy: 'flask', kills: 'enemies', bosses: 'crown', made: 'forge', masterwork: 'hammer', mine: 'pick' };

/** While the window is open, the boards are asked for again this often (ms). */
const REFRESH_MS = 30_000;

export class RecordsUI {
  readonly el = h('div', { class: 'cs cs-over station', role: 'dialog', 'aria-label': 'Records', 'data-testid': 'records' });
  /** The boards as last sent (null: none yet). */
  view: RecordsView | null = null;
  private chosen: RecordId = 'rank';
  /** Asked, and no answer yet. */
  private asking = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly well = new Well();

  constructor(private hooks: RecordsHooks) {}

  receive(v: RecordsView): void {
    this.view = { boards: v.boards.filter((b) => isRecordId(b.id)) };
    this.asking = false;
    if (this.hooks.isOpen()) this.render();
  }

  open(): void {
    this.asking = this.hooks.ask();
    this.render();
    this.hooks.show(this.el);
    this.timer ??= setInterval(() => {
      if (this.hooks.isOpen()) return void this.hooks.ask();
      clearInterval(this.timer!);
      this.timer = null;
    }, REFRESH_MS);
  }

  /** The records command. Returns false if the command isn't it. */
  command(cmd: string): boolean {
    if (cmd !== 'records' && cmd !== 'leaderboard') return false;
    this.open();
    return true;
  }

  private board(id: RecordId): RecordsBoardView | null {
    return this.view?.boards.find((b) => b.id === id) ?? null;
  }

  private render(): void {
    clear(this.el);
    hideTip();
    const b = this.board(this.chosen);
    this.el.append(
      overWindow(
        {
          icon: 'laurel',
          name: 'Records',
          how: () => tipBox(this.hooks.accounts === false ? 'The best of every character' : 'The best of every signed-in character', this.hooks.accounts === false ? 'The world server reads them from each character it keeps.' : 'The world server reads them from each character as it saves it. Guests aren’t on the boards.', h('div', { class: 'muted' }, 'A record counts once it’s more than a new character starts with.')),
          onClose: () => this.hooks.hide(),
          cls: 'records-win',
        },
        h(
          'div',
          { class: 'records-cols' },
          h('nav', { class: 'cs-panel records-kinds', 'aria-label': 'Records' }, ...RECORD_IDS.map((id) => this.kind(id))),
          h('section', { class: 'cs-panel records-board', 'data-testid': 'records-board', 'data-record': this.chosen }, heading(RECORDS[this.chosen].name), this.rows(b), this.you(b)),
        ),
      ),
    );
  }

  /** A board's button: its picture and name, and this character's place on it. */
  private kind(id: RecordId): HTMLElement {
    const mine = this.board(id)?.you;
    const button = h(
      'button',
      {
        class: 'bag-tab',
        'aria-pressed': String(id === this.chosen),
        'aria-label': mine ? `${RECORDS[id].name}, you are ${ordinal(mine.place)}` : RECORDS[id].name,
        'data-testid': `records-kind-${id}`,
        onclick: () => ((this.chosen = id), this.render()),
      },
      icon(RECORD_ICON[id]),
      h('span', { class: 'records-kind-name' }, RECORDS[id].name),
      mine ? h('span', { class: 'bag-tab-n' }, ordinal(mine.place)) : null,
    );
    const bosses = id === 'bosses' ? h('div', { class: 'muted' }, BOSS_TYPES.map((t) => ENEMIES[t].name).join(', ')) : null;
    return tip(button, () => tipBox(RECORDS[id].name, RECORDS[id].counts, bosses));
  }

  private rows(b: RecordsBoardView | null): HTMLElement {
    if (!this.view) return h('div', { class: 'cs-note', 'data-testid': 'records-waiting' }, this.asking ? 'Asking the world server…' : 'The world server keeps the records: join the world to see them.');
    if (!b?.top.length) return h('div', { class: 'cs-note', 'data-testid': 'records-empty' }, 'Nobody holds this record yet.');
    return this.well.el({ 'data-testid': 'records-rows' }, h('div', { class: 'people' }, ...b.top.map((r, i) => this.row(b, r, i + 1))));
  }

  private row(b: RecordsBoardView, r: RecordsRow, place: number): HTMLElement {
    const you = b.you?.place === place;
    return h(
      'div',
      { class: `person record-row ${you ? 'selected' : ''}`, 'data-testid': `records-row-${place}` },
      h('span', { class: 'record-place' }, String(place)),
      personDisc(r.name, you),
      h('b', null, r.name, you ? h('span', { class: 'sr-only' }, ', you') : null),
      r.note ? h('small', null, r.note) : null,
      h('span', { class: 'record-value' }, recordText(b.id, r.v)),
    );
  }

  /** This character's own place on the board, wherever it is. */
  private you(b: RecordsBoardView | null): HTMLElement | null {
    if (!this.view) return null;
    if (this.hooks.accounts === false) return null;
    if (!this.hooks.signedIn()) return h('footer', { class: 'records-you muted' }, 'Guests aren’t on the boards: sign in to be counted.');
    if (!b?.you) return h('footer', { class: 'records-you muted', 'data-testid': 'records-you' }, 'You aren’t on this board yet.');
    return h(
      'footer',
      { class: 'records-you', 'data-testid': 'records-you' },
      icon(RECORD_ICON[b.id]),
      h('span', null, 'You are ', h('b', null, ordinal(b.you.place))),
      b.you.note ? h('small', null, b.you.note) : null,
      h('span', { class: 'record-value' }, recordText(b.id, b.you.v)),
    );
  }
}
