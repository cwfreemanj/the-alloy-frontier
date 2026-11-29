/**
 * How each kind of item is made at the anvil (the creative director's ask, 29 Nov: "you wouldn't
 * sharpen a chest plate like you would a blade").
 *
 * Every Masterwork piece goes through the same four steps (prepare, heat, work, finish) and the same
 * puzzle, but each family names them for what a smith really does to that piece, and the two choices
 * (the pattern chosen in step 1 and the finish in step 4) change the attribute that matters for it:
 *
 *   - blades and maces change how they hit (damage, stagger, speed, stamina);
 *   - shields, helmets and body armour change how they protect (defense, max health, max stamina).
 *
 * The choices keep the ids the game has always sent (`balanced | keen | heavy | agile` and
 * `oil | water | air`), so the network protocol and the server's checks don't change; only their
 * meaning per family lives here. Client and server read this one table (hard rule 5).
 */
import type { BlueprintDefinition } from './blueprints';
import type { GearBonuses, ItemFamily, Specialization, TemperStrategy } from './types';

/** What a choice does to a protective piece. `defense` multiplies; the bonuses add. */
export interface ArmorModifier {
  defense?: number;
  maxHealth?: number;
  maxStamina?: number;
}

export interface ProcessChoice {
  name: string;
  description: string;
}

export type ProcessId = 'blade' | 'mace' | 'shield' | 'helmet' | 'cuirass' | 'greaves' | 'tool';

export interface ForgeProcess {
  id: ProcessId;
  /** Plain name for the piece ("the blade", "the shield"). */
  piece: string;
  /** The four step labels, in order (step numbers are added by the screen). */
  steps: [prepare: string, heat: string, work: string, finish: string];
  /** The heading over the step-1 choice ("Edge profile", "Plate layout"). */
  patternLabel: string;
  /** What working the metal is, in this family's words (step 3). */
  workVerb: string;
  /** The step-4 button. */
  finishVerb: string;
  /** Orla's words for each step. */
  guide: { quick: string; setup: string; heat: string; work: string; finish: string };
  patterns: Record<Specialization, ProcessChoice>;
  finishes: Record<Exclude<TemperStrategy, 'none'>, ProcessChoice>;
}

/**
 * The step-1 pattern on a protective piece. Same shape for every family: balanced has no tradeoff,
 * keen spreads the gain over defense and health, heavy puts it all into defense, agile gives up a
 * little defense for stamina. Gear bonuses are never negative (characterStats ignores negatives),
 * so the tradeoffs are between kinds of gain, not penalties.
 */
export const ARMOR_PATTERN_MODS: Record<Specialization, ArmorModifier> = {
  balanced: {},
  keen: { defense: 1.05, maxHealth: 6 },
  heavy: { defense: 1.14 },
  agile: { defense: 0.94, maxStamina: 12 },
};

/** The step-4 finish on a protective piece (how the plate is hardened). */
export const ARMOR_FINISH_MODS: Record<TemperStrategy, ArmorModifier> = {
  none: {},
  oil: { defense: 1.03, maxHealth: 4 },
  water: { defense: 1.07 },
  air: { maxStamina: 6 },
};

const pct = (m: number) => `${m >= 1 ? '+' : '−'}${Math.round(Math.abs(m - 1) * 100)}%`;
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;

/** The plain effect line of an armour modifier ("+18% defense, −8 max stamina"). */
export function describeArmorModifier(m: ArmorModifier): string {
  const parts: string[] = [];
  if (m.defense !== undefined && m.defense !== 1) parts.push(`${pct(m.defense)} defense`);
  if (m.maxHealth) parts.push(`${signed(m.maxHealth)} max health`);
  if (m.maxStamina) parts.push(`${signed(m.maxStamina)} max stamina`);
  return parts.length ? parts.join(', ') : 'No tradeoffs';
}

const armorPatterns = (names: Record<Specialization, [string, string]>): Record<Specialization, ProcessChoice> =>
  Object.fromEntries((Object.keys(names) as Specialization[]).map((s) => [s, { name: names[s][0], description: `${describeArmorModifier(ARMOR_PATTERN_MODS[s])}. ${names[s][1]}` }])) as Record<Specialization, ProcessChoice>;

const armorFinishes = (names: Record<'oil' | 'water' | 'air', [string, string]>): ForgeProcess['finishes'] =>
  Object.fromEntries((Object.keys(names) as Array<'oil' | 'water' | 'air'>).map((t) => [t, { name: names[t][0], description: `${describeArmorModifier(ARMOR_FINISH_MODS[t])}. ${names[t][1]}` }])) as ForgeProcess['finishes'];

const HEAT_GUIDE = (what: string) =>
  `How hot do you work ${what}? Hotter metal gives you more hammer strikes, but every wasted strike costs you more. Cherry Red is a good start.`;

export const PROCESSES: Record<ProcessId, ForgeProcess> = {
  blade: {
    id: 'blade',
    piece: 'the blade',
    steps: ['Profile the edge', 'Heat the billet', 'Draw out the blade', 'Quench & hone'],
    patternLabel: 'Edge profile',
    workVerb: 'Draw out the blade',
    finishVerb: 'Quench & hone',
    guide: {
      quick: 'Quick Forge makes a solid blade with no fuss. Pick a blueprint you have the materials for, then press Forge. When you want a better blade, try the Masterwork Forge.',
      setup: 'First, prepare. Choose how much Binding Flux to use (a little more is a little better, each extra batch helps less) and how you will grind the edge: that decides how the blade fights. Nothing is used up until you finish.',
      heat: HEAT_GUIDE('the billet'),
      work: 'Draw the blade out along the anvil. The numbers are stress trapped in the steel: strike to bring them to 0 before your strikes run out. Red outlines mean a wasted strike on metal already at 0. Stuck? Press Hint.',
      finish: 'Quench the blade, then hone the edge. Each quench trades steadiness for bite; read the cards, then finish.',
    },
    patterns: {
      balanced: { name: 'Balanced', description: 'No tradeoffs. The Quick Forge default.' },
      keen: { name: 'Keen Edge', description: '+8% damage, +3% crit, −15% stagger. Rewards precise light combos.' },
      heavy: { name: 'Heavy Fuller', description: '+35% stagger, +3% damage, −8% attack speed. Breaks enemy poise and guards.' },
      agile: { name: 'Agile Balance', description: '+12% attack speed, −10% stamina cost, −6% damage. Sustained pressure.' },
    },
    finishes: {
      oil: { name: 'Oil quench', description: 'Stable and forgiving: +6% stagger.' },
      water: { name: 'Water quench', description: 'Performance: +6% damage, but +4% stamina cost (brittle, harder to control).' },
      air: { name: 'Air cooling', description: 'Endurance: −6% stamina cost, −3% damage.' },
    },
  },
  mace: {
    id: 'mace',
    piece: 'the mace',
    steps: ['Weight the head', 'Heat the head stock', 'Upset & flange', 'Quench & dress'],
    patternLabel: 'Head and haft',
    workVerb: 'Upset the head and raise the flanges',
    finishVerb: 'Quench & dress',
    guide: {
      quick: 'Quick Forge makes a sound mace with no fuss. Pick a blueprint you have the materials for, then press Forge. For a better one, try the Masterwork Forge.',
      setup: 'A mace has no edge to grind: you decide where its weight sits. Flanges bite, a weighted core staggers, a short haft swings fast. Choose your Binding Flux too. Nothing is used up until you finish.',
      heat: HEAT_GUIDE('the head stock'),
      work: 'Upset the head (drive the metal back into itself) and raise the flanges. The numbers are stress: strike them to 0 before your strikes run out. Red outlines mean a wasted strike. Stuck? Press Hint.',
      finish: 'Quench the head, then dress the flanges with a file. Pick how hard you want the striking face.',
    },
    patterns: {
      balanced: { name: 'Round head', description: 'No tradeoffs. The Quick Forge default.' },
      keen: { name: 'Flanged head', description: '+8% damage, +3% crit, −15% stagger. The flanges bite through mail.' },
      heavy: { name: 'Weighted core', description: '+35% stagger, +3% damage, −8% attack speed. Lead-heavy: breaks guards.' },
      agile: { name: 'Short haft', description: '+12% attack speed, −10% stamina cost, −6% damage. Quick, tight swings.' },
    },
    finishes: {
      oil: { name: 'Oil quench', description: 'A tough, forgiving head: +6% stagger.' },
      water: { name: 'Hard-face quench', description: '+6% damage, but +4% stamina cost (a hard, jarring face).' },
      air: { name: 'Air-cooled haft', description: '−6% stamina cost, −3% damage. The haft stays springy.' },
    },
  },
  shield: {
    id: 'shield',
    piece: 'the shield',
    steps: ['Lay out boss & rim', 'Heat the plate', 'Dish the face', 'Harden & rivet'],
    patternLabel: 'Boss and rim',
    workVerb: 'Dish the face',
    finishVerb: 'Harden & rivet',
    guide: {
      quick: 'Quick Forge makes a sturdy shield with no fuss. Pick a blueprint you have the materials for, then press Forge. For a better one, try the Masterwork Forge.',
      setup: 'A shield is built to turn blows: lay out its boss and rim. A banded rim holds, a thick plate stops the most, a light dish keeps you moving. Choose your Binding Flux too. Nothing is used up until you finish.',
      heat: HEAT_GUIDE('the plate'),
      work: 'Dish the face over the swage so blows glance off. The numbers are stress in the plate: strike them to 0 before your strikes run out. Red outlines mean a wasted strike. Stuck? Press Hint.',
      finish: 'Harden the face, then rivet the rim and grip. Each hardening trades stopping power for comfort.',
    },
    patterns: armorPatterns({
      balanced: ['Flat face', 'The Quick Forge default.'],
      keen: ['Banded rim', 'An iron band round the rim takes the knocks.'],
      heavy: ['Thick plate', 'Every gain goes into stopping blows.'],
      agile: ['Light dish', 'A thin, deep dish you can carry all day.'],
    }),
    finishes: armorFinishes({
      oil: ['Oil-harden', 'Even and forgiving: a tough plate.'],
      water: ['Water-harden', 'The hardest face.'],
      air: ['Air-cool & rivet', 'Soft enough to flex; easier to carry.'],
    }),
  },
  helmet: {
    id: 'helmet',
    piece: 'the helmet',
    steps: ['Shape the crown', 'Heat the sheet', 'Raise the bowl', 'Planish & line'],
    patternLabel: 'Crown',
    workVerb: 'Raise the bowl',
    finishVerb: 'Planish & line',
    guide: {
      quick: 'Quick Forge makes a sound helmet with no fuss. Pick a blueprint you have the materials for, then press Forge. For a better one, try the Masterwork Forge.',
      setup: 'Shape the crown first: a ridge stiffens it, a great helm covers more, a vented cap stays cool. Choose your Binding Flux too. Nothing is used up until you finish.',
      heat: HEAT_GUIDE('the sheet'),
      work: 'Raise the bowl over the stake, a ring of blows at a time. The numbers are stress in the sheet: strike them to 0 before your strikes run out. Red outlines mean a wasted strike. Stuck? Press Hint.',
      finish: 'Harden the bowl, planish it smooth and fit the lining. Pick how it is hardened.',
    },
    patterns: armorPatterns({
      balanced: ['Open crown', 'The Quick Forge default.'],
      keen: ['Ridged crown', 'A raised comb stiffens the bowl.'],
      heavy: ['Great helm', 'Covers the whole head: all protection.'],
      agile: ['Vented cap', 'Light and cool to wear.'],
    }),
    finishes: armorFinishes({
      oil: ['Oil-harden', 'Even and forgiving: a tough plate.'],
      water: ['Water-harden', 'The hardest plate.'],
      air: ['Air-cool & pad', 'A thicker lining; easier to wear.'],
    }),
  },
  cuirass: {
    id: 'cuirass',
    piece: 'the cuirass',
    steps: ['Plan the plates', 'Heat the sheets', 'Raise & fit the plates', 'Harden & strap'],
    patternLabel: 'Plate layout',
    workVerb: 'Raise and fit the plates',
    finishVerb: 'Harden & strap',
    guide: {
      quick: 'Quick Forge makes a fitted chest plate with no fuss. Pick a blueprint you have the materials for, then press Forge. For a better one, try the Masterwork Forge.',
      setup: 'Body armour is planned plate by plate: fluted plates are stiff for their weight, doubled plates stop more, articulated lames let you move. Choose your Binding Flux too. Nothing is used up until you finish.',
      heat: HEAT_GUIDE('the sheets'),
      work: 'Raise the breastplate and fit each plate to the next. The numbers are stress in the sheet: strike them to 0 before your strikes run out. Red outlines mean a wasted strike. Stuck? Press Hint.',
      finish: 'Harden the plates, then fit the straps and buckles. Pick how they are hardened.',
    },
    patterns: armorPatterns({
      balanced: ['Fitted plate', 'The Quick Forge default.'],
      keen: ['Fluted plate', 'Raised flutes stiffen the plate without weight.'],
      heavy: ['Doubled plate', 'A second layer over the chest: all protection.'],
      agile: ['Articulated lames', 'Overlapping strips that move with you.'],
    }),
    finishes: armorFinishes({
      oil: ['Oil-harden', 'Even and forgiving: a tough plate.'],
      water: ['Water-harden', 'The hardest plate.'],
      air: ['Air-cool & pad', 'A padded arming coat underneath; easier to wear.'],
    }),
  },
  greaves: {
    id: 'greaves',
    piece: 'the leg plates',
    steps: ['Plan the tassets', 'Heat the sheets', 'Raise the greaves', 'Harden & buckle'],
    patternLabel: 'Plate layout',
    workVerb: 'Raise the greaves and knee cops',
    finishVerb: 'Harden & buckle',
    guide: {
      quick: 'Quick Forge makes fitted leg plates with no fuss. Pick a blueprint you have the materials for, then press Forge. For a better one, try the Masterwork Forge.',
      setup: 'Plan the tassets and greaves: fluted plates are stiff for their weight, doubled plates stop more, articulated lames keep your stride. Choose your Binding Flux too. Nothing is used up until you finish.',
      heat: HEAT_GUIDE('the sheets'),
      work: 'Raise the greaves round the shin and shape the knee cops. The numbers are stress: strike them to 0 before your strikes run out. Red outlines mean a wasted strike. Stuck? Press Hint.',
      finish: 'Harden the plates, then fit the buckles and points. Pick how they are hardened.',
    },
    patterns: armorPatterns({
      balanced: ['Fitted plate', 'The Quick Forge default.'],
      keen: ['Fluted plate', 'Raised flutes stiffen the plate without weight.'],
      heavy: ['Doubled plate', 'A second layer over the thigh: all protection.'],
      agile: ['Articulated lames', 'Overlapping strips at the knee keep your stride.'],
    }),
    finishes: armorFinishes({
      oil: ['Oil-harden', 'Even and forgiving: a tough plate.'],
      water: ['Water-harden', 'The hardest plate.'],
      air: ['Air-cool & pad', 'Padded underneath; easier to wear.'],
    }),
  },
  tool: {
    id: 'tool',
    piece: 'the tool',
    steps: ['Shape the head', 'Heat the head', 'Draw the bit', 'Quench & haft'],
    patternLabel: 'Head',
    workVerb: 'Draw out the bit',
    finishVerb: 'Quench & haft',
    guide: {
      quick: 'Quick Forge makes a working tool with no fuss.',
      setup: 'Shape the head. Nothing is used up until you finish.',
      heat: HEAT_GUIDE('the head'),
      work: 'Draw out the bit. The numbers are stress: strike them to 0 before your strikes run out.',
      finish: 'Quench the bit and fit the haft.',
    },
    patterns: {
      balanced: { name: 'Standard head', description: 'No tradeoffs.' },
      keen: { name: 'Narrow bit', description: 'Bites deep.' },
      heavy: { name: 'Heavy poll', description: 'More weight behind each blow.' },
      agile: { name: 'Light head', description: 'Quick to swing.' },
    },
    finishes: {
      oil: { name: 'Oil quench', description: 'Even and forgiving.' },
      water: { name: 'Water quench', description: 'Hard but brittle.' },
      air: { name: 'Air cooling', description: 'Tough.' },
    },
  },
};

const FAMILY_PROCESS: Partial<Record<ItemFamily, ProcessId>> = {
  longsword: 'blade',
  mace: 'mace',
  shield: 'shield',
  helmet: 'helmet',
  chest: 'cuirass',
  legs: 'greaves',
  tool: 'tool',
};

/** The process for a family (anything unlisted is worked like a blade). */
export function processFor(family: ItemFamily | undefined): ForgeProcess {
  return PROCESSES[(family && FAMILY_PROCESS[family]) || 'blade'];
}

/** Whether pieces of this blueprint protect (their choices change defense, not damage). */
export function isProtective(bp: Pick<BlueprintDefinition, 'baseDefense'>): boolean {
  return bp.baseDefense !== undefined;
}

/** Apply an armour modifier: defense multiplies; the bonuses add (and never go below zero). */
export function applyArmorModifier(defense: number, bonuses: GearBonuses, m: ArmorModifier): { defense: number; bonuses: GearBonuses } {
  const out: GearBonuses = { ...bonuses };
  if (m.maxHealth) out.maxHealth = Math.max(0, (out.maxHealth ?? 0) + m.maxHealth);
  if (m.maxStamina) out.maxStamina = Math.max(0, (out.maxStamina ?? 0) + m.maxStamina);
  if (out.maxHealth === 0) delete out.maxHealth;
  if (out.maxStamina === 0) delete out.maxStamina;
  return { defense: defense * (m.defense ?? 1), bonuses: out };
}
