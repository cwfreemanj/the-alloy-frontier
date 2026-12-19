/**
 * The contest copy (edition.ts): OpenGame lets no game ask for an account, so the copy on its addresses has none and never
 * mentions them. And the credits, which some of the models' licences require (Credits.ts).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIVE_WORLD, framedByOpenGame, guestsOnly, onOpenGame, withoutSignIn } from '../src/edition';
import { worldCandidates } from '../src/net/WorldClient';
import { NEEDS_ACCOUNT, chatHelp } from '../src/ui/Chat';
import { CREDITS, parseCredits } from '../src/ui/Credits';
import { BACKUP_KEY, SAVE_KEY, SaveSystem, browserStore, type KeyValueStore } from '../src/state/Save';
import { newSessionData } from '../src/state/Session';

const ROOT = resolve(__dirname, '../../..');
/** Words that ask for an account, or say one exists. */
const ASKS = /\bsign(ed|ing)?[ -]?(in|up|out)\b|\baccounts?\b|\bpassword|\busername/i;

describe('which copy this is', () => {
  it('is the contest copy on every OpenGame address, the private previews included', () => {
    for (const h of ['tux8vjgan87t.opengame.gg', 'p-abc123.opengame.gg', 'v-0f0f.opengame.gg', 'tux8vjgan87t.opengamesandbox.com']) {
      expect(onOpenGame(h), h).toBe(true);
      expect(guestsOnly(h), h).toBe(true);
    }
  });

  it('is the full game everywhere else, and ?contest only works on this computer', () => {
    for (const h of ['alloy-frontier.onrender.com', 'alloy-frontier.vercel.app', 'localhost', 'evilopengame.gg', 'opengame.gg.example.com', 'opengamesandbox.com.example.com', 'evilopengamesandbox.com']) expect(guestsOnly(h), h).toBe(false);
    expect(guestsOnly('localhost', '?debug&contest')).toBe(true);
    expect(guestsOnly('127.0.0.1', '?contest')).toBe(true);
    expect(guestsOnly('alloy-frontier.onrender.com', '?contest')).toBe(false);
  });
});

describe('where each copy looks for the world', () => {
  const at = (url: string) => {
    const u = new URL(url);
    return { hostname: u.hostname, protocol: u.protocol, origin: u.origin, search: u.search };
  };

  it('on OpenGame: the live world, and never OpenGame itself (it only serves files)', () => {
    expect(worldCandidates(at('https://tux8vjgan87t.opengame.gg/'))).toEqual([LIVE_WORLD]);
    // Where OpenGame serves games now (19 Dec 2026): the live world, never its own address.
    expect(worldCandidates(at('https://tux8vjgan87t.opengamesandbox.com/'))).toEqual([LIVE_WORLD]);
    expect(worldCandidates(at('https://tux8vjgan87t.opengame.gg/'), 'https://other.example')).toEqual(['https://other.example']);
  });

  it('elsewhere as before: the address given, the one baked in, the page’s own server, then the local one', () => {
    expect(worldCandidates(at('https://alloy-frontier.onrender.com/'))).toEqual(['https://alloy-frontier.onrender.com']);
    expect(worldCandidates(at('https://alloy-frontier.vercel.app/'), LIVE_WORLD)).toEqual([LIVE_WORLD, 'https://alloy-frontier.vercel.app']);
    expect(worldCandidates(at('http://localhost:5178/?world=http://127.0.0.1:9'))).toEqual(['http://127.0.0.1:9', 'http://localhost:5178', 'http://localhost:2568']);
  });
});

describe('words about accounts', () => {
  it('turns the server’s “Sign in to…” into what this version doesn’t have', () => {
    expect(withoutSignIn('Sign in to trade: a guest’s things are kept in their browser.')).toBe('You can’t trade in this version of the game.');
    expect(withoutSignIn('Sign in to use world chat and whispers. Guests can talk to players nearby.')).toBe('You can’t use world chat and whispers in this version of the game. Guests can talk to players nearby.');
    expect(withoutSignIn('Wheal Orla: the 30-Fathom Level is for signed-in characters: the server keeps their tools and skills.')).toBe('Wheal Orla: the 30-Fathom Level isn’t open in this version of the game.');
    expect(withoutSignIn('You have no party invite.')).toBe('You have no party invite.');
  });

  it('leaves none in anything the server or the shared rules can say to a player', () => {
    const files = ['apps/server/src', 'packages/session/src'].flatMap((d) => readdirSync(resolve(ROOT, d)).filter((f) => f.endsWith('.ts')).map((f) => `${d}/${f}`));
    const said: string[] = [];
    for (const f of files) {
      if (f.endsWith('worldMain.ts')) continue; // the server's own log
      const src = readFileSync(resolve(ROOT, f), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
      for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) {
        const text = (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, 'Bea');
        if (/ /.test(text) && /\b[Ss]ign(ed)?[ -]?in\b/.test(text)) said.push(text);
      }
    }
    expect(said.length).toBeGreaterThan(8);
    for (const s of said) expect(withoutSignIn(s), s).not.toMatch(ASKS);
  });

  it('keeps them out of the chat’s help, with every command that needs an account', () => {
    const commands = (lines: string[]) => new Set(lines.flatMap((l) => [...l.matchAll(/(?:^|\s)\/([a-z]+)/g)].map((m) => m[1])));
    const [full, contest] = [chatHelp(true), chatHelp(false)];
    expect(contest.join('\n')).not.toMatch(ASKS);
    for (const c of commands(full)) expect(NEEDS_ACCOUNT.test(c), `/${c}`).toBe(!commands(contest).has(c));
    for (const c of ['world', 'w', 'trade', 'duel', 'guild', 'glead', 'friends', 'unfriend']) expect(NEEDS_ACCOUNT.test(c), c).toBe(true);
    for (const c of ['s', 'p', 'invite', 'lfg', 'ignore', 'records', 'wave', 'help']) expect(NEEDS_ACCOUNT.test(c), c).toBe(false);
  });
});

describe('the credits', () => {
  it('are CREDITS.md as players read it: our notes left out, its links as words', () => {
    expect(parseCredits('# Credits\n\n<!-- a note\nto us -->\nMade by\nsomeone.\n\n## Models\n\n- "A" by B:\n  https://a.example/x (the ogre)\n- See [the list](LIST.md), [a site](https://b.example)\n')).toEqual([
      { kind: 'text', text: 'Made by someone.' },
      { kind: 'heading', text: 'Models' },
      { kind: 'item', text: '"A" by B: https://a.example/x (the ogre)' },
      { kind: 'item', text: 'See the list, a site (https://b.example)' },
    ]);
    expect(CREDITS.length).toBeGreaterThan(8);
  });

  it('name every model that has to be credited, its maker and the licence', () => {
    const shown = CREDITS.map((b) => b.text).join('\n');
    const rows = readFileSync(resolve(ROOT, 'ASSET_PROVENANCE.md'), 'utf8').split('\n').filter((l) => /CC BY/.test(l));
    expect(rows.length).toBeGreaterThanOrEqual(5);
    for (const row of rows) {
      const credit = /credit "([^"]+)" by ([^(|]+?) \(/.exec(row);
      expect(credit, row.slice(0, 80)).not.toBeNull();
      expect(shown).toContain(`"${credit![1]}" by ${credit![2]}`);
    }
    expect(shown).toContain('https://creativecommons.org/licenses/by/4.0/');
  });
});

describe('a browser that blocks storage', () => {
  it('keeps the save until the page closes, instead of stopping the game', () => {
    const kept = browserStore(() => {
      throw new DOMException('Access is denied for this document.', 'SecurityError');
    });
    expect(kept.lasting).toBe(false);
    const saves = new SaveSystem(kept.store);
    expect(saves.hasSave()).toBe(false);
    expect(saves.save(newSessionData(1)).ok).toBe(true);
    expect(saves.load().ok).toBe(true);
  });

  it('uses the browser’s own storage when it can', () => {
    const m = new Map<string, string>();
    const real: KeyValueStore = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
    const kept = browserStore(() => real);
    expect(kept).toEqual({ store: real, lasting: true });
    new SaveSystem(kept.store).save(newSessionData(1));
    expect([...m.keys()].every((k) => k === SAVE_KEY || k === BACKUP_KEY)).toBe(true);
  });

  it("knows OpenGame's frame at any address: its pass, its page around it, or the page that opened it (19 Dec 2026)", () => {
    const at = (search = '', hash = '', ancestorOrigins: string[] = []) => ({ search, hash, ancestorOrigins });
    expect(framedByOpenGame(at('?og_pass=ogp1.abc'))).toBe(true);
    expect(framedByOpenGame(at('', '#og-hold'))).toBe(true);
    expect(framedByOpenGame(at('', '', ['https://opengame.io']))).toBe(true);
    expect(framedByOpenGame(at(), 'https://opengame.io/g/qzs8j7vdpx')).toBe(true);
    // Not OpenGame: an ordinary page, or a look-alike around it.
    expect(framedByOpenGame(at())).toBe(false);
    expect(framedByOpenGame(at('?pass=1', '#hold', ['https://evilopengame.io', 'https://opengame.io.example.com']), 'https://example.com/')).toBe(false);
  });
});
