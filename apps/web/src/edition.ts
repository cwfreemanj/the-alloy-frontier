/**
 * Which copy of the game this is (docs/submission.md, "The contest's rules").
 *
 * OpenGame, which hosts the contest entry, lets no game ask a player for an account or a sign-in. The copy on its
 * addresses is therefore for guests only: it never offers an account, and it leaves out what needs one (trading, duels,
 * friends, guilds, world chat, the trading post and the hidden ways). It's told by its address, so any build uploaded
 * there is right, with no setting to forget. `?contest` shows the same copy on this computer.
 */
const THIS_COMPUTER = ['localhost', '127.0.0.1', '[::1]'];

/** Where the shared world runs, for a copy on OpenGame whose build named no other (VITE_WORLD_URL). */
export const LIVE_WORLD = 'https://alloy-frontier.onrender.com';

/**
 * OpenGame's game addresses: each game, preview or experiment at its own address under one of these. Games moved to
 * *.opengamesandbox.com by 19 Dec 2026; seen as an ordinary site there, the entry looked for the world on OpenGame's
 * own address and waited forever ("waking the world"), so players couldn't join each other.
 */
const OPENGAME_HOSTS = ['.opengame.gg', '.opengamesandbox.com'];

/** Served by OpenGame: the published game, a private preview or an experiment. */
export function onOpenGame(hostname: string): boolean {
  return OPENGAME_HOSTS.some((h) => hostname.endsWith(h));
}

/** Is the copy at this address for guests only? */
export function guestsOnly(hostname: string, search = ''): boolean {
  return onOpenGame(hostname) || (THIS_COMPUTER.includes(hostname) && new URLSearchParams(search).has('contest'));
}

const page = (globalThis as { location?: Location }).location;

/** This page is the contest copy: no accounts, and no word about them. */
export const GUESTS_ONLY = !!page && guestsOnly(page.hostname, page.search);

/**
 * A line from the server or the shared rules, as the contest copy may say it: without telling anyone to sign in.
 * "Sign in to trade: a guest's things are kept in their browser." becomes "You can't trade in this version of the game."
 */
export function withoutSignIn(text: string): string {
  const asks = /^Sign in (?:and play in the shared world )?to ([^.:]+)(?::.*|\.\s*(.*))$/s.exec(text);
  if (asks) return `You can’t ${asks[1]} in this version of the game.${asks[2] ? ` ${asks[2]}` : ''}`;
  const shut = /^(.+?) is for signed-in characters\b/s.exec(text);
  if (shut) return `${shut[1]} isn’t open in this version of the game.`;
  return /\bsign(ed|ing)?[ -]?(in|up|out)\b|\baccounts?\b/i.test(text) ? 'That isn’t in this version of the game.' : text;
}
