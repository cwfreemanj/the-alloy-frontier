/**
 * Ignoring a player (docs/chat.md): /ignore Name, /unignore Name, /ignored, and the list the people list and the player
 * menu use for their Ignore buttons. The server keeps the list and enforces it.
 */
import type { IgnoreOp, IgnoreView } from '@alloy/protocol';

export interface IgnoreHooks {
  send(op: IgnoreOp): boolean;
  system(text: string): void;
}

const GUEST = / \(guest\)$/;
const exact = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** As typed: a guest can be named without "(guest)", as in whispers. */
const loose = (a: string, b: string) => a.toLowerCase().replace(GUEST, '') === b.toLowerCase().replace(GUEST, '');

export class IgnoreList {
  list: IgnoreView['list'] = [];

  constructor(private hooks: IgnoreHooks) {}

  receive(v: IgnoreView): void {
    this.list = v.list;
  }

  has(name: string): boolean {
    return this.list.some((x) => exact(x.name, name));
  }

  private send(op: IgnoreOp): void {
    if (!this.hooks.send(op)) this.hooks.system('Ignoring a player needs the world server, and you are playing offline.');
  }

  ignore(name: string): void {
    this.send({ op: 'add', name });
  }

  unignore(name: string): void {
    const x = this.list.find((y) => exact(y.name, name)) ?? this.list.find((y) => loose(y.name, name));
    if (x) this.send({ op: 'remove', key: x.key });
    else this.hooks.system(`You aren’t ignoring ${name}.`);
  }

  /** /ignore Name, /unignore Name, /ignored. False if the text isn't one. */
  command(cmd: string, arg: string): boolean {
    const name = arg.trim();
    if (cmd === 'ignore' || cmd === 'block') {
      if (!name) this.hooks.system('Ignore whom? Type /ignore Name.');
      else this.ignore(name);
      return true;
    }
    if (cmd === 'unignore' || cmd === 'unblock') {
      if (!name) this.hooks.system('Stop ignoring whom? Type /unignore Name.');
      else this.unignore(name);
      return true;
    }
    if (cmd === 'ignored') {
      this.hooks.system(this.list.length ? `You’re ignoring: ${this.list.map((x) => x.name).join(', ')}.` : 'You aren’t ignoring anyone.');
      return true;
    }
    return false;
  }
}
