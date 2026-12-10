/**
 * The Skills screen's words and look (Neal's notes, 10 Dec 2026): plain facts and descriptions, passives that just say
 * "Passive", and the weapon being looked at kept in its ring instead of jumping out of it.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SKILLS } from '@alloy/game-rules';
import { skillFacts } from '../src/ui/SkillsScreen';

const UI = resolve(__dirname, '../src/ui');

describe('the Skills screen', () => {
  it('says what a finisher and a counter do in plain words', () => {
    expect(skillFacts(SKILLS.pestle)).toContain('Double damage to a staggered enemy, or one under 20% health');
    expect(skillFacts(SKILLS.final_slash)).toContain('×1.7 damage to a staggered enemy, or one under 30% health');
    expect(skillFacts(SKILLS.riposte)).toContain('×1.8 damage to an enemy that’s attacking');
  });

  it('describes every skill in one plain sentence or two', () => {
    for (const sk of Object.values(SKILLS)) {
      expect(sk.description.length, sk.id).toBeLessThanOrEqual(110);
      expect(sk.description, sk.id).toMatch(/\.$/);
    }
  });

  it('has no bare .held rule: that class marks the weapon being looked at, and a global one pulled its picture out of its ring', () => {
    for (const f of readdirSync(UI).filter((n) => n.endsWith('.css'))) {
      const css = readFileSync(resolve(UI, f), 'utf8');
      expect(css, f).not.toMatch(/(^|[},]\s*)\.held\b/m);
    }
  });
});
