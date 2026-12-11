/**
 * Skills: what each kind of weapon teaches, and the attacks of the one in hand (docs/weapon-skills.md).
 * - the eight weapons, to look at any of them whatever is in hand;
 * - the chosen one's skill bar (keys 1-4), and its lessons in the order they're learned: three skills and two habits, the
 *   last four each a choice of two (section 2 of the doc), with the one in effect marked and the other to take instead;
 * - on the right, the attacks every weapon has.
 * The numbers come from the rules and, for the weapon in hand, the character's own stats.
 */
import {
  ATTACKS,
  CHOICE_FEE,
  DAMAGE_TYPE_NAMES,
  ELEMENT_WORDS,
  SKILLS,
  SKILL_BAR_SIZE,
  WEAPON_FAMILIES,
  WEAPON_MASTERY_MAX,
  choiceAt,
  chosenOption,
  isKeyAwakening,
  isSkill,
  lessonsOf,
  rangedOf,
  weaponXpToNext,
  type Lesson,
  type LessonOption,
  type SkillDef,
} from '@alloy/game-rules';
import type { WeaponFamily } from '@alloy/item-gen';
import { holdsShield } from '@alloy/session';
import { skillIcon } from '../entities/models/skillMoves';
import { characterStats, weaponDamageType, type Session } from '../state/Session';
import { h } from './dom';
import { icon } from './icons';
import { WEAPON_PICTURE, titled } from './ProficiencyScreen';
import { ring } from './ProficiencyTree';
import { thumb } from './ItemThumbs';
import { tip, tipBox } from './Tip';

export interface SkillsDeps {
  session: Session;
  redraw: () => void;
  /** Put a skill on a key of its weapon's bar, or empty the key. */
  setKey: (slot: number, skill: string | null, family: WeaponFamily) => Promise<unknown>;
  /** Take one of the two a weapon offers at a mastery level (the authority checks it and takes any fee). */
  choose: (family: WeaponFamily, level: number, pick: string) => Promise<unknown>;
}

const ATTACK_KEYS: Record<string, string> = { light1: 'LMB / J', light2: 'LMB / J', light3: 'LMB / J', heavy: 'F / K', guardbreaker: 'R', storm_arc: 'G', hildegicel: 'G', debacle: 'G', shield_throw: 'V', shot: 'LMB / J', bolt: 'LMB / J', power_shot: 'F / K', blast: 'F / K' };
const ATTACK_INFO: Record<string, { icon: string; text: string }> = {
  light1: { icon: 'slash', text: 'A quick opening cut. Chains into Light II.' },
  light2: { icon: 'slash', text: 'A second cut, a little stronger. Chains into Light III.' },
  light3: { icon: 'slash', text: 'The finishing swing of the combo: more damage and stagger, a longer lunge.' },
  heavy: { icon: 'heavy', text: 'A slow, committed blow that staggers hard.' },
  shot: { icon: 'shoot', text: 'An arrow at what you aim at, up to 24 m away. Walls stop it.' },
  power_shot: { icon: 'heavy', text: 'Draw longer for a harder, farther shot (28 m).' },
  bolt: { icon: 'cast', text: 'A bolt from the staff at what you aim at, up to 18 m away. Walls stop it.' },
  blast: { icon: 'heavy', text: 'A slow, heavy bolt that staggers hard.' },
  guardbreaker: { icon: 'guard', text: "Breaks an enemy's guard and staggers them badly." },
  storm_arc: { icon: 'storm', text: 'Discharge the ironglass edge in a ring of lightning around you. Needs a weapon imbued with Storm Arc.' },
  shield_throw: { icon: 'guard', text: 'Throw the shield on your arm. It strikes, bounces to one more within 8 m, and comes back. No blocking until it does. Needs a shield.' },
};

const pct = (v: number): string => `${Math.round(v * 100)}%`;
/** A damage bonus in words: "Double damage", or "×1.8 damage". */
const bonus = (m: number): string => (m === 2 ? 'Double damage' : `×${m} damage`);
/** A lesson's option on the screen: learned, not reached yet, or the other of a choice already made. */
const STANDING_CLASS = { has: 'taken', later: 'locked', other: 'other' } as const;

/** What sets a skill apart, a few words each. */
export function skillFacts(sk: SkillDef): string[] {
  const a = sk.attack;
  const out: string[] = [];
  if (a.guardBreak) out.push('Breaks a guard');
  if (sk.opening) out.push(`${bonus(sk.opening)} to an enemy that’s attacking`);
  if (sk.finisher) out.push(`${bonus(sk.finisher.multiplier)} to a staggered enemy, or one under ${pct(sk.finisher.belowHealth)} health`);
  if (sk.ignoreDefense) out.push(`Ignores ${pct(sk.ignoreDefense)} of defense`);
  if (a.arcDeg >= 360) out.push('Hits all around you');
  else if (a.arcDeg >= 180) out.push('Hits everyone in front of you');
  if (a.lunge < 0) out.push('Leaps back');
  else if (a.lunge >= 2.5) out.push(`Dashes ${a.lunge} m`);
  if (a.projectile) out.push(`Reaches ${a.range} m`);
  // What a skill that hits several does (Neal's combat pass, 10 Dec 2026).
  if (a.spread?.kind === 'volley') out.push(`${a.spread.targets} arrows at once`);
  else if (a.spread?.kind === 'burst') out.push(`Hits everyone within ${a.spread.reach} m of where it lands`);
  else if (a.spread?.kind === 'chain') out.push(`Jumps to ${a.spread.targets - 1} more within ${a.spread.reach} m`);
  if (sk.damageType && sk.damageType !== WEAPON_FAMILIES[sk.family].damageType) out.push(`${DAMAGE_TYPE_NAMES[sk.damageType]} damage`);
  if (a.staggerMult >= 3.5) out.push('Staggers hard');
  if (a.element) out.push(ELEMENT_WORDS[a.element]);
  return out;
}

/** When a lesson comes: "Learned at Mace mastery 12", or "One of two at Mace mastery 12" for a choice. */
const learnedAt = (weapon: string, l: Lesson): string => `${l.options.length > 1 ? 'One of two' : 'Learned'} at ${weapon} mastery ${l.level}`;

/** Why a skill key does nothing. */
export function noSkillText(s: Session, key: number): string {
  const f = s.weaponFamily;
  if (!f) return 'Skills belong to weapons: take one in hand.';
  const next = lessonsOf(f).find((l) => l.kind === 'skill' && l.level > s.masteryOf(f));
  const name = titled(WEAPON_FAMILIES[f].name);
  return next ? `Nothing on key ${key + 1} yet. ${name} mastery ${next.level} teaches ${next.options.map((o) => o.name).join(' or ')}.` : `Nothing on key ${key + 1}. Put a skill on it on the Skills screen (I → Skills).`;
}

export class SkillsScreen {
  /** The weapon looked at; until one is chosen, the one in hand. */
  private chosen: WeaponFamily | null = null;

  constructor(private d: SkillsDeps) {}

  render(): HTMLElement {
    const inHand = this.d.session.weaponFamily;
    const family = this.chosen ?? inHand ?? 'longsword';
    return h(
      'div',
      { class: 'cs-cols cs-cols-two' },
      h('section', { class: 'cs-panel' }, h('div', { class: 'cs-panel-body' }, this.weapons(family), this.bar(family), this.lessons(family))),
      h('section', { class: 'cs-panel' }, h('div', { class: 'cs-panel-body' }, h('h3', { class: 'prof-h' }, 'Attacks ', h('span', { class: 'cx-of' }, inHand ? `with your ${WEAPON_FAMILIES[inHand].name.toLowerCase()}` : 'bare-handed')), this.attacks())),
    );
  }

  private weapons(family: WeaponFamily): HTMLElement {
    const s = this.d.session;
    const p = s.data.progression;
    return h(
      'div',
      { class: 'skill-weapons', role: 'group', 'aria-label': 'Weapons' },
      ...(Object.keys(WEAPON_FAMILIES) as WeaponFamily[]).map((f) => {
        const m = p.weaponMastery[f] ?? { level: 1, xp: 0 };
        const max = m.level >= WEAPON_MASTERY_MAX;
        const held = s.weaponFamily === f;
        const name = titled(WEAPON_FAMILIES[f].name);
        return tip(
          h(
            'button',
            {
              class: `prof-weapon skill-weapon ${f === family ? 'held' : ''} ${m.level > 1 || m.xp > 0 || held ? '' : 'new'}`,
              'data-testid': `skills-of-${f}`,
              'aria-pressed': String(f === family),
              'aria-label': `${name}, mastery ${m.level}${held ? ', in hand' : ''}`,
              onclick: () => {
                this.chosen = f;
                this.d.redraw();
              },
            },
            ring(max ? 1 : m.xp / weaponXpToNext(m.level), '#ffb866'),
            h('span', { class: 'pt-pic' }, thumb({ blueprint: WEAPON_PICTURE[f] }, 'prof-weapon-pic', name)),
            m.level > 1 ? h('span', { class: 'pt-level' }, String(m.level)) : null,
            h('span', { class: 'pt-name' }, name),
          ),
          () => tipBox(`${name} mastery ${m.level}${held ? ' (in hand)' : ''}`, max ? 'At its highest' : `${Math.floor(m.xp)} / ${weaponXpToNext(m.level)} XP`, `+${m.level - 1}% damage`, h('div', { class: 'muted' }, 'Grows from hits on real enemies')),
        );
      }),
    );
  }

  private bar(family: WeaponFamily): HTMLElement {
    const bar = this.d.session.skillBarOf(family);
    const name = titled(WEAPON_FAMILIES[family].name);
    return h(
      'div',
      { class: 'skill-keys', role: 'group', 'aria-label': `${name} skill bar` },
      ...bar.map((id, i) => {
        const sk = id ? SKILLS[id] : null;
        return tip(
          h('div', { class: `skill-key ${sk ? 'set' : ''}`, 'data-testid': `skill-key-${i + 1}`, tabindex: '0' }, h('kbd', null, String(i + 1)), sk ? icon(skillIcon(sk.id)) : null, h('span', null, sk?.name ?? 'Empty')),
          sk ? `${sk.name}: key ${i + 1} with a ${name.toLowerCase()} in hand` : `Key ${i + 1} is free. Put a learned skill on it below.`,
        );
      }),
    );
  }

  /** The weapon's lessons, in the order its mastery teaches them: a choice shows both of its two. */
  private lessons(family: WeaponFamily): HTMLElement {
    return h('div', { class: 'skill-cards', 'data-testid': 'lessons', 'data-family': family }, ...lessonsOf(family).map((l) => (l.options.length > 1 ? this.choice(l) : this.option(l, l.options[0]))));
  }

  /** A lesson that is one of two: both, the one in effect marked, and what taking the other would cost. */
  private choice(l: Lesson): HTMLElement {
    const s = this.d.session;
    const name = titled(WEAPON_FAMILIES[l.family].name);
    const reached = s.masteryOf(l.family) >= l.level;
    const chosen = choiceAt(l, s.data.progression.weaponChoices);
    const what = l.kind === 'skill' ? 'skills' : 'passives';
    const note = !reached ? `One of two ${what}, at mastery ${l.level}` : chosen ? `Chosen. Changing it costs ${CHOICE_FEE} coins.` : 'You have the first until you choose. The first choice is free.';
    return h(
      'div',
      { class: `skill-choice ${reached ? '' : 'locked'}`, 'data-choice': String(l.level), role: 'group', 'aria-label': `${name} ${l.level}: one of two ${what}` },
      h('div', { class: 'skill-choice-head' }, h('b', null, `${name} ${l.level}`), h('small', { class: 'muted', 'data-testid': `choice-note-${l.level}` }, note)),
      h('div', { class: 'skill-choice-pair' }, ...l.options.map((o) => this.option(l, o))),
    );
  }

  private option(l: Lesson, o: LessonOption): HTMLElement {
    return o.skill ? this.skill(o.skill, l) : this.habit(l, o);
  }

  /** Where a lesson's option stands: learned (reached and in effect), not reached, or reached but the other was taken. */
  private standing(l: Lesson, o: LessonOption): 'has' | 'later' | 'other' {
    const s = this.d.session;
    if (s.masteryOf(l.family) < l.level) return 'later';
    return chosenOption(l, s.data.progression.weaponChoices).id === o.id ? 'has' : 'other';
  }

  /** The button that takes the other of a choice: free the first time at a level, CHOICE_FEE coins after. */
  private take(l: Lesson, o: LessonOption): HTMLElement {
    const s = this.d.session;
    const fee = choiceAt(l, s.data.progression.weaponChoices) ? CHOICE_FEE : 0;
    const coins = s.data.inventory.coins;
    return tip(
      h('button', { class: 'cs-btn small skill-take', 'data-testid': `choose-${o.id}`, disabled: coins < fee, onclick: () => void this.d.choose(l.family, l.level, o.id) }, fee ? `Take it instead · ${fee} coins` : 'Take it instead · free'),
      fee ? `Changing a choice costs ${fee} coins${coins < fee ? ` (you have ${coins})` : ''}.` : `Your first choice here is free. Changing it after that costs ${CHOICE_FEE} coins.`,
    );
  }

  /** A passive (a "habit" in the rules): always on while a weapon of its kind is in hand, so it just says "Passive". */
  private habit(l: Lesson, o: LessonOption): HTMLElement {
    const where = this.standing(l, o);
    const name = titled(WEAPON_FAMILIES[l.family].name);
    const status = where === 'has' ? 'Passive' : where === 'later' ? `Passive · ${name} ${l.level}` : 'Not taken';
    return h(
      'div',
      { class: `skill-card skill-habit ${STANDING_CLASS[where]}`, 'data-habit': o.id },
      tip(
        h(
          'div',
          { class: 'skill-habit-top', tabindex: '0' },
          // A lock only for what mastery hasn't reached: the other half of a choice made can still be taken.
          h('span', { class: 'skill-pic' }, icon(where === 'has' ? 'check' : where === 'other' ? 'repick' : 'lock')),
          h('span', { class: 'skill-card-name' }, h('b', null, o.name), h('small', { class: where === 'has' ? 'good' : 'muted', 'data-testid': `habit-status-${o.id}` }, status)),
        ),
        () => tipBox('Passive', `${o.name}.`, where === 'later' ? h('div', { class: 'ember' }, learnedAt(name, l)) : null),
      ),
      where === 'other' ? this.take(l, o) : null,
    );
  }

  private skill(sk: SkillDef, l: Lesson): HTMLElement {
    const s = this.d.session;
    const st = characterStats(s);
    const held = s.weaponFamily === sk.family;
    const level = s.masteryOf(sk.family);
    const where = this.standing(l, { id: sk.id, name: sk.name, skill: sk });
    const has = where === 'has';
    const name = titled(WEAPON_FAMILIES[sk.family].name);
    const bar = s.skillBarOf(sk.family);
    const onKey = bar.indexOf(sk.id);
    // With the weapon in hand, what it would hit for; otherwise against a plain blow.
    const damage = held ? String(Math.round(st.weapon.damage * sk.attack.damageMult * (1 + st.damageBonus))) : `×${sk.attack.damageMult}`;
    const stamina = held ? sk.cost * st.weapon.staminaCostMultiplier : sk.cost;
    const cooldown = held ? s.cooldownOf(sk.id) : sk.attack.cooldown;
    return h(
      'div',
      { class: `skill-card ${STANDING_CLASS[where]}`, 'data-skill': sk.id },
      tip(
        h(
          'div',
          { class: 'skill-card-top', tabindex: '0' },
          h('span', { class: 'skill-pic' }, icon(where === 'later' ? 'lock' : skillIcon(sk.id))),
          h(
            'span',
            { class: 'skill-card-name' },
            h('b', null, sk.name),
            h('small', { class: 'skill-facts' }, skillFacts(sk).join(' · ') || sk.description),
            h('small', { 'data-testid': `skill-status-${sk.id}`, class: has ? 'good' : 'muted' }, has ? 'Learned' : where === 'later' ? `${name} ${sk.unlockLevel}` : 'Not taken'),
          ),
          h('span', { class: 'skill-nums' }, h('span', { class: 'skill-num' }, icon('damage'), damage), h('span', { class: 'skill-num' }, icon('stamina'), stamina.toFixed(1)), h('span', { class: 'skill-num' }, icon('time'), `${cooldown}s`)),
        ),
        () =>
          tipBox(
            sk.name,
            sk.description,
            ...skillFacts(sk).map((f) => h('div', null, f)),
            h('div', { class: 'muted' }, `${DAMAGE_TYPE_NAMES[sk.damageType ?? WEAPON_FAMILIES[sk.family].damageType]} damage${held ? ', before defense and critical hits' : ''}`),
            where === 'later' ? h('div', { class: 'ember' }, `${learnedAt(name, l)} (yours: ${level})`) : null,
            where === 'other' ? h('div', { class: 'ember' }, 'You took the other one. The button switches to this one.') : null,
          ),
      ),
      where === 'other' ? this.take(l, { id: sk.id, name: sk.name, skill: sk }) : null,
      has
        ? h(
            'div',
            { class: 'cs-assign', role: 'group', 'aria-label': `Put ${sk.name} on a key` },
            ...Array.from({ length: SKILL_BAR_SIZE }, (_, i) => {
              const there = bar[i] ? SKILLS[bar[i]!] : null;
              return tip(
                h('button', { class: `cs-key ${onKey === i ? 'active' : ''}`, 'data-testid': `assign-${sk.id}-${i + 1}`, 'aria-label': `Key ${i + 1}`, 'aria-pressed': String(onKey === i), onclick: () => void this.d.setKey(i, onKey === i ? null : sk.id, sk.family) }, String(i + 1)),
                onKey === i ? `Take it off key ${i + 1}` : `Put it on key ${i + 1}${there ? ` (in place of ${there.name})` : ''}`,
              );
            }),
          )
        : null,
    );
  }

  /** The attacks every weapon has, as the one in hand makes them. */
  private attacks(): HTMLElement {
    const s = this.d.session;
    const st = characterStats(s);
    const imbued = s.equipped()?.result.imbuements ?? [];
    const type = DAMAGE_TYPE_NAMES[weaponDamageType(s)];
    const ranged = rangedOf(s.weaponFamily);
    const list = h('div', { class: 'skill-attacks' });
    for (const a of Object.values(ATTACKS)) {
      if (isSkill(a.id)) continue;
      // Light and heavy are the weapon's in hand: a bow or staff shoots, anything else swings.
      if (a.projectile ? a.projectile.weapon !== ranged : ranged && ['light1', 'light2', 'light3', 'heavy'].includes(a.id)) continue;
      // An awakened ability only with a weapon that has woken it; the Shield Throw only with a shield on the arm.
    const known = isKeyAwakening(a.id) ? imbued.includes(a.id) : a.id === 'shield_throw' ? holdsShield(s) : true;
      const info = ATTACK_INFO[a.id] ?? { icon: 'slash', text: '' };
      list.append(
        tip(
          h(
            'div',
            { class: `skill-row ${known ? '' : 'locked'}`, 'data-attack': a.id, tabindex: '0' },
            h('span', { class: 'skill-pic' }, icon(known ? info.icon : 'lock')),
            h('b', null, a.name),
            h('kbd', null, ATTACK_KEYS[a.id] ?? ''),
            h('span', { class: 'skill-num' }, icon('damage'), known ? String(Math.round(st.weapon.damage * a.damageMult * (1 + st.damageBonus))) : '—'),
            h('span', { class: 'skill-num' }, ...(a.cooldown ? [icon('time'), `${a.cooldown}s`] : [])),
          ),
          () => tipBox(a.name, info.text, h('div', { class: 'muted' }, `${a.heavy ? 'Heavy' : 'Light'} · ${type.toLowerCase()} damage, before defense and critical hits`)),
        ),
      );
    }
    return list;
  }
}
