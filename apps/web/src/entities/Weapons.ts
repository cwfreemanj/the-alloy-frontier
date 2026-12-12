/**
 * Parameterised weapon meshes (GDD 6.12: modular meshes + material parameters
 * rather than a unique heavyweight mesh per item).
 */
import * as THREE from 'three';
import { gearLook, holdable } from './Gear';
import { holdOf, type Hold } from './Holds';
import { blueprintOf, getBlueprint, lookOfPiece, type BlueprintDefinition, type ItemInstance, type PieceLook, type Rarity, type ToolKind } from '@alloy/item-gen';

export const RARITY_COLORS: Record<Rarity, string> = {
  common: '#b9b4aa',
  uncommon: '#6fd17a',
  rare: '#4fa8ff',
  epic: '#b57bff',
  legendary: '#ffb03a',
  mythic: '#ff5a7a',
};

export interface SwordVisual {
  group: THREE.Group;
  bladeMaterial: THREE.MeshStandardMaterial;
  /** Local-space point at the blade tip (for effects). */
  tip: THREE.Object3D;
  glow?: THREE.MeshStandardMaterial;
  /** How it's held, and so which hand it's in (Holds.ts). */
  hold: Hold;
}

/** Nothing in hand: a new player before Orla gives them a sword, or one who put their weapon away. */
export function emptyHand(): SwordVisual {
  const tip = new THREE.Object3D();
  tip.position.y = -0.2;
  const group = new THREE.Group();
  group.add(tip);
  return { group, bladeMaterial: new THREE.MeshStandardMaterial(), tip, hold: 'one_hand' };
}

/** The weapon someone holds, or an empty hand. (`buildSword(null)` is Orla's sword, for the title screen and the forge.) */
export const weaponInHand = (item: ItemInstance | null): SwordVisual => (item ? buildSword(item) : emptyHand());

/** Sword attaches to a hand; the blade extends along local -Y. */
export function buildSword(item: ItemInstance | null): SwordVisual {
  // The item's own blueprint (found ones travel with it); an unknown one (another player's found sword) is
  // drawn as the standard pattern.
  const bp = (item ? blueprintOf(item) : undefined) ?? getBlueprint(item?.blueprintId ?? 'worn_longsword') ?? getBlueprint('iron_longsword')!;
  // Every weapon with a forge look is held as that look (longswords too since playtest 3 Dec: the same as in the
  // forge); it loads on demand. The drawn sword below is for anything without one.
  const look = item ? (lookOfPiece(item) ?? bp.look) : bp.look;
  if (look) return buildWorkshopWeapon(bp.id, item?.result.rarity ?? 'common', look, !!item?.result.imbuements.includes('storm_arc'), () => drawnSword(item, bp));
  return drawnSword(item, bp);
}

/** A sword drawn from simple shapes: for anything without a forge look, and when a look can't be loaded. */
function drawnSword(item: ItemInstance | null, bp: BlueprintDefinition): SwordVisual {
  const v = bp.visual;
  const spec = item?.forge.specialization ?? 'balanced';
  const width = spec === 'heavy' ? 0.085 : spec === 'agile' ? 0.05 : spec === 'keen' ? 0.06 : 0.065;
  const len = 0.95 * v.length;
  const g = new THREE.Group();
  const bladeMaterial = new THREE.MeshStandardMaterial({ color: v.blade, metalness: 0.85, roughness: 0.3 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: v.edge, metalness: 0.9, roughness: 0.2 });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(width, len, 0.018), bladeMaterial);
  blade.position.y = -0.13 - len / 2;
  const edge = new THREE.Mesh(new THREE.BoxGeometry(width * 0.35, len * 0.98, 0.022), edgeMat);
  edge.position.copy(blade.position);
  const tipMesh = new THREE.Mesh(new THREE.ConeGeometry(width * 0.72, 0.14, 4), bladeMaterial);
  tipMesh.rotation.z = Math.PI;
  tipMesh.rotation.y = Math.PI / 4;
  tipMesh.scale.z = 0.25;
  tipMesh.position.y = -0.13 - len - 0.07;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(spec === 'heavy' ? 0.32 : 0.26, 0.04, 0.06), new THREE.MeshStandardMaterial({ color: v.guard, metalness: 0.6, roughness: 0.4 }));
  guard.position.y = -0.11;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.2, 6), new THREE.MeshStandardMaterial({ color: v.grip, roughness: 0.9 }));
  grip.position.y = 0;
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), guard.material);
  pommel.position.y = 0.11;
  g.add(blade, edge, tipMesh, guard, grip, pommel);
  const tip = new THREE.Object3D();
  tip.position.y = -0.13 - len - 0.12;
  g.add(tip);

  let glow: THREE.MeshStandardMaterial | undefined;
  const hasArc = item?.result.imbuements.includes('storm_arc');
  if (v.glow || hasArc) {
    glow = new THREE.MeshStandardMaterial({ color: v.glow ?? '#45e0ff', emissive: v.glow ?? '#45e0ff', emissiveIntensity: hasArc ? 1.8 : 0.7 });
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(width * 0.18, len * 0.8, 0.024), glow);
    fuller.position.y = blade.position.y + 0.04;
    g.add(fuller);
  }
  // Rarity gem on the guard (readable without relying on colour alone: the inventory also names rarity).
  if (item && item.result.rarity !== 'common') {
    const c = RARITY_COLORS[item.result.rarity];
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.025), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 }));
    gem.position.set(0, -0.11, 0.035);
    g.add(gem);
  }
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { group: g, bladeMaterial, tip, glow, hold: 'one_hand' };
}

export function buildHatchet(): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.62, 6), new THREE.MeshStandardMaterial({ color: '#4a3626' }));
  handle.position.y = -0.25;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.03), new THREE.MeshStandardMaterial({ color: '#6c6660', metalness: 0.7, roughness: 0.4 }));
  head.position.set(0.08, -0.5, 0);
  g.add(handle, head);
  g.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : null));
  return g;
}

/**
 * The tool shown in the hand while gathering (playtest 2026-11-29): a pickaxe, a wood axe or a sickle, held like the
 * hatchet (grip at the origin, the haft down the hand's -Y). Simple shapes until the workshop's tool looks (stage 8).
 */
export function buildTool(kind: ToolKind): THREE.Group {
  // The side that leads in the gather swing is the hand's -X (measured on the swing: the head travels that way as it
  // comes down), the same side a forge look's blade is held on (Gear.holdable). The blade and points go there.
  if (kind === 'woodcutting') {
    const h = buildHatchet();
    h.children[1].position.x = -0.08; // the head: the enemies' hatchet keeps its own side
    return h;
  }
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#4a3626' });
  const iron = new THREE.MeshStandardMaterial({ color: '#6c6660', metalness: 0.7, roughness: 0.4 });
  if (kind === 'mining') {
    // The haft runs from the hand to the head; the head crosses its far end, its two points curving back towards
    // the hand. (It used to sit part-way down with the haft sticking out past it and the points curving away: held
    // from the wrong side, playtest 3 Dec.)
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.62, 6), wood);
    handle.position.y = -0.27;
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.022, 5, 12, Math.PI * 0.75), iron);
    // The arc's middle points down (-Y) from its centre, so its apex sits on the end of the haft.
    head.rotation.z = (Math.PI * 3) / 2 - (Math.PI * 0.75) / 2;
    head.position.set(0, -0.58 + 0.2, 0);
    g.add(handle, head);
  } else {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.3, 6), wood);
    handle.position.y = -0.1;
    // A thin crescent blade from the end of the short grip.
    const blade = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 4, 14, Math.PI * 1.1), iron);
    blade.scale.set(-1, 1, 0.5); // mirrored onto the leading side
    blade.position.set(-0.1, -0.26, 0);
    blade.rotation.z = -Math.PI * 0.55;
    g.add(handle, blade);
  }
  g.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : null));
  return g;
}

/**
 * The tool in the hand while gathering: the tool item's own forge look (held like a weapon, by its grip), or the
 * simple shape when it has none (another player's tool, which isn't sent).
 */
export function toolVisual(kind: ToolKind, item: ItemInstance | null): THREE.Group {
  const bp = item ? blueprintOf(item) : undefined;
  if (item && bp?.look) return buildWorkshopWeapon(bp.id, item.result.rarity, bp.look, false, () => ({ group: buildTool(kind) })).group;
  return buildTool(kind);
}

export function buildConstructArm(color: string, size = 1): THREE.Group {
  const g = new THREE.Group();
  const ram = new THREE.Mesh(new THREE.BoxGeometry(0.24 * size, 0.5 * size, 0.24 * size), new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.35 }));
  ram.position.y = -0.25 * size;
  g.add(ram);
  g.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : null));
  return g;
}

export function buildShield(): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.07), new THREE.MeshStandardMaterial({ color: '#4c545c', metalness: 0.7, roughness: 0.35 }));
  s.position.set(0, -0.1, 0.12);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.06, 0.09), new THREE.MeshStandardMaterial({ color: '#45e0ff', emissive: '#45e0ff', emissiveIntensity: 0.6 }));
  rim.position.set(0, 0.28, 0.12);
  g.add(s, rim);
  g.traverse((o) => ((o as THREE.Mesh).isMesh ? (o.castShadow = true) : null));
  return g;
}

/**
 * A weapon with a Model Workshop look (entities/Gear.ts): an empty hand frame at once, filled when
 * the look has been built. The tip starts at a typical one-handed reach and moves to the real one. If the look can't
 * be had (its code is gone from the server after a redeploy, say), `fallback` is held instead: never an empty hand.
 */
export function buildWorkshopWeapon(blueprintId: string, rarity: string, look?: PieceLook, stormArc = false, fallback: () => { group: THREE.Group; tip?: THREE.Object3D } = () => drawnSword(null, getBlueprint(blueprintId) ?? getBlueprint('iron_longsword')!)): SwordVisual {
  const g = new THREE.Group();
  const tip = new THREE.Object3D();
  tip.position.y = -0.7;
  g.add(tip);
  // Known now, from the look's type, so it goes in the hand that holds it before the look has loaded.
  const hold = holdOf((look ?? getBlueprint(blueprintId)?.look)?.type);
  const bladeMaterial = new THREE.MeshStandardMaterial({ color: '#8f969c', metalness: 0.85, roughness: 0.3 });
  // A Storm Arc imbuement crackles along the blade, as on the drawn sword.
  const glow = stormArc ? new THREE.MeshStandardMaterial({ color: '#45e0ff', emissive: '#45e0ff', emissiveIntensity: 1.8, transparent: true, opacity: 0.85 }) : undefined;
  void gearLook(blueprintId, rarity, look).then((built) => {
    if (!built) {
      const drawn = fallback();
      g.add(drawn.group);
      if (drawn.tip) tip.position.copy(drawn.tip.position);
      return;
    }
    const held = holdable(built, hold);
    g.add(held.group);
    tip.position.y = -held.reach;
    if (glow) {
      const arc = new THREE.Mesh(new THREE.BoxGeometry(0.012, held.reach * 0.7, 0.03), glow);
      arc.position.y = -held.reach * 0.6;
      g.add(arc);
    }
  });
  return { group: g, bladeMaterial, tip, glow, hold };
}
