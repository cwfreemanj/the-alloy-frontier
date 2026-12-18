/**
 * Every design (silhouette) a found blueprint may roll for each item type, and which ones each material family leans
 * to. Copied from the Model Workshop's generator (apps/web/src/world/workshop/equipment.js EQUIPMENT_TYPES and
 * frontierResources.js BLENDS), which draws every one of them; apps/web/test/item-designs.test.ts keeps the copies equal.
 *
 * Until 17 Dec 2026 found weapons, pauldrons and tools always kept their base blueprint's one design (every found long
 * sword was "straight", "falchion", "leaf" or "shard"), so most of the Workshop's designs never appeared in the game.
 */
import { hashHex } from './rng';

const SWORDS = ['straight', 'leaf', 'sabre', 'serpentine', 'cleaver', 'needle', 'forked', 'shard', 'segmented', 'falchion'] as const;

/** The designs a found blueprint may roll, by look type. Types not listed keep their blueprint's design. */
export const DESIGNS: Readonly<Record<string, readonly string[]>> = {
  greatsword: SWORDS,
  long_sword: SWORDS,
  short_sword: SWORDS,
  dagger: SWORDS,
  axe: ['bearded', 'double', 'felling', 'hooked', 'halberd', 'rail', 'knapped'],
  mace: ['flanged', 'spiked', 'cog', 'cage', 'cluster', 'hammer', 'turned'],
  staff: ['cage', 'orrery', 'lantern', 'coil', 'root', 'trident', 'monolith', 'sun'],
  bow: ['longbow', 'recurve', 'compound', 'asymmetric', 'horn', 'lattice'],
  shield: ['round', 'heater', 'kite', 'tower', 'cog', 'crescent', 'petal', 'buckler', 'fan'],
  pickaxe: ['twin', 'mattock', 'drill', 'claw', 'ice', 'hammer'],
  sickle: ['crescent', 'hooked', 'serrated'],
  pauldrons: ['dome', 'lamellar', 'wing', 'geode', 'frame', 'wrap'],
};

/** The material family of each Workshop blend. */
export const BLEND_FAMILY: Readonly<Record<string, string>> = {
  emberhold_smithy: 'bulwark',
  ironwood_ranger: 'sylvan',
  quarry_glass: 'crystalline',
  foundry_core: 'artificer',
  prism_ember: 'crystalline',
  coalward: 'bulwark',
  briarheart: 'sylvan',
  ion_assembly: 'artificer',
  solar_aurorium: 'celestial',
  voidwake: 'void',
  frostglass: 'tempest',
  relic_dynamo: 'relic',
  chronium_lattice: 'relic',
  moonwire: 'duelist',
};

const SWORD_PREFS = { crystalline: ['shard', 'forked', 'leaf'], bulwark: ['cleaver', 'straight'], sylvan: ['leaf', 'sabre'], artificer: ['segmented', 'straight'], celestial: ['straight', 'leaf'], void: ['serpentine', 'forked'], tempest: ['sabre', 'falchion'], duelist: ['needle', 'straight'], relic: ['segmented', 'straight'] };

/** Each family's signature designs per type (the Workshop's prefs). */
export const DESIGN_PREFS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  greatsword: SWORD_PREFS,
  long_sword: SWORD_PREFS,
  short_sword: SWORD_PREFS,
  dagger: SWORD_PREFS,
  axe: { crystalline: ['knapped', 'double'], bulwark: ['bearded', 'felling'], sylvan: ['knapped', 'felling'], artificer: ['rail', 'bearded'], celestial: ['double'], void: ['halberd', 'hooked'], tempest: ['hooked', 'felling'], duelist: ['felling', 'hooked'], relic: ['rail', 'bearded'] },
  mace: { crystalline: ['cluster', 'cage'], bulwark: ['hammer', 'spiked'], sylvan: ['cage', 'turned'], artificer: ['cog', 'hammer'], celestial: ['flanged', 'turned'], void: ['spiked', 'cluster'], tempest: ['cage', 'flanged'], duelist: ['turned', 'cog'], relic: ['cage', 'cog'] },
  staff: { crystalline: ['monolith', 'cage'], bulwark: ['lantern', 'monolith'], sylvan: ['root', 'cage'], artificer: ['coil', 'orrery'], celestial: ['sun', 'orrery'], void: ['lantern', 'cage'], tempest: ['trident', 'root'], duelist: ['orrery', 'cage'], relic: ['coil', 'orrery', 'lantern'] },
  bow: { crystalline: ['horn', 'recurve'], bulwark: ['compound', 'longbow'], sylvan: ['asymmetric', 'longbow'], artificer: ['compound', 'lattice'], celestial: ['longbow', 'recurve'], void: ['horn', 'recurve'], tempest: ['recurve', 'asymmetric'], duelist: ['asymmetric', 'recurve'], relic: ['compound', 'lattice'] },
  shield: { crystalline: ['petal', 'kite'], bulwark: ['tower', 'heater'], sylvan: ['fan', 'round'], artificer: ['cog', 'heater'], celestial: ['round', 'petal'], void: ['crescent', 'kite'], tempest: ['kite', 'fan'], duelist: ['buckler', 'heater'], relic: ['cog', 'round'] },
  pickaxe: { crystalline: ['claw', 'twin'], bulwark: ['mattock', 'hammer'], sylvan: ['mattock', 'ice'], artificer: ['drill', 'hammer'], celestial: ['twin'], void: ['ice', 'claw'], tempest: ['ice', 'twin'], duelist: ['mattock', 'ice'], relic: ['drill', 'hammer'] },
  sickle: { crystalline: ['crescent'], bulwark: ['hooked'], sylvan: ['crescent', 'serrated'], artificer: ['serrated'], celestial: ['crescent'], void: ['serrated', 'hooked'], tempest: ['crescent'], duelist: ['crescent'], relic: ['serrated', 'crescent'] },
  pauldrons: { crystalline: ['geode'], bulwark: ['dome', 'lamellar'], sylvan: ['wrap', 'wing'], artificer: ['frame'], celestial: ['wing', 'lamellar'], void: ['lamellar', 'geode'], tempest: ['lamellar', 'wing'], duelist: ['wrap', 'dome'], relic: ['frame', 'dome'] },
};

/** How often a design is one of its family's signatures (as in the Workshop); otherwise any design of the type. */
export const SIGNATURE_CHANCE = 0.62;

/**
 * The design a found blueprint of this look type takes, from its blend's family and a stable key (the blueprint's
 * id or seed). Pure: the same key always gives the same design. Undefined for types without a design list.
 */
export function pickDesign(type: string, blend: string | undefined, key: string): string | undefined {
  const all = DESIGNS[type];
  if (!all) return undefined;
  const u = (i: number) => parseInt(hashHex(`design|${type}|${key}|${i}`).slice(-8), 16) / 0x100000000;
  const prefs = DESIGN_PREFS[type]?.[BLEND_FAMILY[blend ?? ''] ?? ''] ?? [];
  if (prefs.length && u(0) < SIGNATURE_CHANCE) return prefs[Math.floor(u(1) * prefs.length)];
  return all[Math.floor(u(2) * all.length)];
}
