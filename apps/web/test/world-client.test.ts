import { describe, expect, it } from 'vitest';
import { olderCopy } from '../src/net/WorldClient';

// Reloading for a newer game (docs/waking.md, "The kept copy").
describe('an older copy of the game reloads for the current one', () => {
  const info = { game: 'alloy-frontier', client: 'index-New123.js' };
  const render = 'https://alloy-frontier.onrender.com';

  it('a page the world server served reloads when that server has a newer game', () => {
    expect(olderCopy(info, 'index-Old456.js', render, render)).toBe(true);
    expect(olderCopy(info, 'index-New123.js', render, render)).toBe(false);
  });

  it('a copy hosted elsewhere never does: its build is its own, and reloading would only load it again', () => {
    expect(olderCopy(info, 'index-Old456.js', 'https://k3v9q2m7x4ab.opengame.gg', render)).toBe(false);
    expect(olderCopy(info, 'index-Old456.js', 'https://alloy-frontier.vercel.app', render)).toBe(false);
  });

  it('with nothing to compare (development, a server that names no file), it stays', () => {
    expect(olderCopy({ game: 'alloy-frontier' }, 'index-Old456.js', 'http://localhost:2568', 'http://localhost:2568')).toBe(false);
    expect(olderCopy(info, null, 'http://localhost:2568', 'http://localhost:2568')).toBe(false);
  });
});
