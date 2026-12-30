/**
 * Enemy entity: presentation for a shared EnemySim. Offline (and for the local training
 * post) the browser runs the sim; online the server runs it and this mirrors its state.
 */
import * as THREE from 'three';
import { CHILL, angleDelta, forwardPoint, type EnemyAttackDef, type Vec2, ENEMIES, ENEMY_RARITY, rarityFromIndex, scaledArchetype, type EnemyRarity } from '@alloy/game-rules';
import { RarityAura } from './RarityAura';
import type { EnemyNetState } from '@alloy/protocol';
import { EnemySim, terrainHeight, type ColliderWorld, type EnemySpawn, type SimTarget } from '@alloy/world';
import { Telegraph } from '../fx/Effects';
import { freeze, thaw } from '../core/still';
import { ENEMY_POSES, POSE_DEAD, POSE_DEAD_FORWARD, POSE_KNEEL, POSE_STAGGER, Rig, easeIn, easeOut, locomotionPose, mixPose, type Pose, type RigStyle } from './Rig';
import { TrainingPost } from './TrainingPost';
import { buildConstructArm, buildHatchet, buildShield } from './Weapons';
import { buildWardenBlade, WARDEN_BLADES } from './WardenBlade';
import { CharacterBody, createBody, phaseClipTime, type AnimRequest } from './models/Characters';
import { ENEMY_ANIMS, type RoleAnims } from './models/animSets';
import { reelTime } from './models/reel';
import { CREATURES, CreatureBody, createCreature, type CreatureRequest } from './models/Creatures';

const STYLES: Record<string, RigStyle> = {
  scavenger: { kind: 'organic', skin: '#a77d62', body: '#5a3b2a', armor: '#4a4038', legs: '#3a2e24', boots: '#2a1e16', accent: '#c06030', scale: 1 },
  sentinel: { kind: 'construct', skin: '#5c646c', body: '#4a525a', armor: '#6c747c', legs: '#3c4249', boots: '#30353b', accent: '#45e0ff', core: '#45e0ff', scale: 1.35, bulk: 1.2 },
  warden: { kind: 'construct', skin: '#4e4a48', body: '#3e3a38', armor: '#6e5a4a', legs: '#33302e', boots: '#2a2726', accent: '#ff7a2e', core: '#ff7a2e', scale: 1.8, bulk: 1.45 },
  raider: { kind: 'organic', skin: '#a77d62', body: '#6a2a1a', armor: '#4a3028', legs: '#3a2420', boots: '#2a1610', accent: '#ff5a1a', scale: 1 },
  raider_captain: { kind: 'organic', skin: '#a77d62', body: '#7a2414', armor: '#5a3a2a', legs: '#3a2420', boots: '#2a1610', accent: '#ff7a2e', scale: 1.3 },
  glass_wisp: { kind: 'construct', skin: '#9fe8ff', body: '#7fcfe8', armor: '#cfefff', legs: '#6aa8c0', boots: '#4a7a90', accent: '#e8fbff', core: '#bff4ff', scale: 0.95, bulk: 0.8 },
  // The Foundry Depths (docs/foundry-depths.md): stand-ins until the creative director's models. The Sow is a hulk of
  // cooling iron with the furnace in it; its pigs are small and still glowing.
  sow: { kind: 'construct', skin: '#3a3634', body: '#2e2a28', armor: '#4a3a30', legs: '#2a2624', boots: '#201c1a', accent: '#ff6a1a', core: '#ff5a10', scale: 2.6, bulk: 1.9 },
  pig: { kind: 'construct', skin: '#5a4a40', body: '#4a3a32', armor: '#6a4a3a', legs: '#3a2e28', boots: '#2a221e', accent: '#ff8a3a', core: '#ff7a2a', scale: 0.6, bulk: 1.3 },
  // The second roster (docs/enemies.md): stand-ins until the creative director's models. The Tuyère is a squat
  // furnace mouth with a hot core; the Clinker a slag hulk behind a slab; the Frazil small needle-ice; the Penitent a
  // tall, narrow hooded figure of packed snow; the Puckfist a pale, swollen puffball. The Woodwose wears the
  // Scavenger's body (animSets.ts).
  tuyere: { kind: 'construct', skin: '#4a3a32', body: '#3a2c26', armor: '#6a4a3a', legs: '#2e2622', boots: '#241e1a', accent: '#ff8a3a', core: '#ff6a1a', scale: 1.05, bulk: 1.3 },
  clinker: { kind: 'construct', skin: '#3a3634', body: '#2e2a28', armor: '#4e4440', legs: '#2a2624', boots: '#201c1a', accent: '#ff5a1a', core: '#ff4a12', scale: 1.25, bulk: 1.45 },
  frazil: { kind: 'construct', skin: '#e0f6ff', body: '#c8ecff', armor: '#f4fcff', legs: '#a8d8ee', boots: '#88c0dc', accent: '#ffffff', core: '#dff8ff', scale: 0.55, bulk: 0.7 },
  penitent: { kind: 'construct', skin: '#eef6fa', body: '#dfeaf2', armor: '#f6fbfe', legs: '#c6d8e4', boots: '#a8c0d0', accent: '#bfeaff', core: '#9fe8ff', scale: 1.5, bulk: 0.65 },
  puckfist: { kind: 'construct', skin: '#e2d6bc', body: '#d8ccb0', armor: '#c8b894', legs: '#a8987a', boots: '#8a7a60', accent: '#b4e884', core: '#cfe8a0', scale: 0.8, bulk: 1.7 },
};

/** Enemies that carry the Scavenger's hatchet. */
const HATCHET = new Set(['scavenger', 'raider', 'raider_captain', 'cinder_scavenger', 'thorn_scavenger']);
/** Elites that carry the Warden's furnace blade. */
// The Merewife (a clawed giant since 14 Dec 2026) carries no blade.
const GREAT_BLADE = new Set(['warden', 'magma_warden', 'frost_colossus']);

// No resting tints (11 Dec 2026): the creative director wants every enemy in its model's own colours, without the red
// or blue wash the borrowed bodies wore (applyTint).

function poseFor(a: EnemyAttackDef): [Pose, Pose] {
  // Thrown or cast (docs/ranged-enemies.md): an arm driven forward, as it lets go.
  if (a.projectile) return ENEMY_POSES.thrust;
  if (a.shape === 'circle') return ENEMY_POSES.overhead;
  if (a.id === 'lunge' || a.id === 'piston' || a.id === 'lance' || a.id === 'blast') return ENEMY_POSES.thrust;
  if ((a.arcDeg ?? 90) >= 100) return ENEMY_POSES.sweep;
  return ENEMY_POSES.overhead;
}

/** An enemy's body, with what it carries. */
function buildEnemyBody(type: string): { body: Rig | CharacterBody | TrainingPost | CreatureBody; anims: RoleAnims | null; shield?: THREE.Group } {
  // The Training Post: a pell of timber, sacking and straw (TrainingPost.ts).
  if (type === 'dummy') return { body: new TrainingPost(), anims: null };
  // A model of its own, with its own clips (Creatures.ts), where one has loaded.
  const creature = createCreature(type);
  if (creature) return { body: creature, anims: null };
  const anims = ENEMY_ANIMS[type] ?? null;
  const model = anims ? createBody(anims.model, anims.heightM, anims.loco) : null;
  if (model) {
    if (HATCHET.has(type)) model.rHand.add(buildHatchet());
    // The Frost Colossus under a rime (14 Dec 2026, the creative director: "a slight white and blue tint ... a more
    // frosty appearance"): its colours washed toward ice-white and blue, with a faint cold glow.
    if (type === 'frost_colossus') {
      for (const m of model.materials) {
        m.color.lerp(new THREE.Color('#e4f2ff'), 0.35).multiply(new THREE.Color('#d6e8ff'));
        m.emissive.set('#16324a');
        m.emissiveIntensity = 0.45;
        m.userData.baseEmissive = '#16324a';
        m.userData.baseIntensity = 0.45;
      }
    }
    // A weapon the model came with (the Sow's Stelae Knight and its greatsword), a little shorter than as modelled so it
    // swings clear of the Pig Bed's walls.
    const own = model.prop();
    if (own) {
      own.scale.multiplyScalar(0.8);
      model.rHand.add(own);
    }
    if (GREAT_BLADE.has(type)) {
      // The Warden's own great blade (WardenBlade.ts), forge-hot; the Frost Colossus's gone cold.
      const blade = buildWardenBlade(type === 'frost_colossus' ? WARDEN_BLADES.frost : WARDEN_BLADES.forge);
      blade.group.scale.setScalar(1.7);
      model.rHand.add(blade.group);
    }
    return { body: model, anims };
  }
  const rig = new Rig(STYLES[type]);
  rig.snapshotEmissive();
  if (HATCHET.has(type)) rig.rHand.add(buildHatchet());
  let shield: THREE.Group | undefined;
  if (type === 'sentinel' || type === 'clinker') {
    rig.rHand.add(buildConstructArm('#6c747c', 1));
    shield = buildShield();
    rig.lHand.add(shield);
  }
  if (type === 'warden') {
    rig.rHand.add(buildConstructArm('#7a6a5a', 1.6));
    rig.lHand.add(buildConstructArm('#7a6a5a', 1.3));
  }
  return { body: rig, anims: null, shield };
}

/**
 * An enemy standing as it does in the world, for its picture in the Codex. Null when there's nothing to draw it from yet.
 * The caller disposes of it.
 */
export function enemyFigure(type: string): { object: THREE.Object3D; height: number; dispose: () => void } | null {
  if (!ENEMY_ANIMS[type] && !STYLES[type] && !CREATURES[type] && type !== 'dummy') return null;
  const { body, anims } = buildEnemyBody(type);
  if (body instanceof TrainingPost) return { object: body.root, height: TrainingPost.HEIGHT, dispose: () => body.root.removeFromParent() };
  if (body instanceof CreatureBody) {
    for (let i = 0; i < 3; i++) body.update(0.2, { state: 'idle', speed: 0, k: 0 });
    return { object: body.root, height: body.height, dispose: () => body.dispose() };
  }
  if (body instanceof CharacterBody) {
    // Long enough for the standing pose to have faded all the way in.
    for (let i = 0; i < 3; i++) body.update(0.2, { kind: 'loco', speed: 0 });
    return { object: body.root, height: anims!.heightM, dispose: () => body.dispose() };
  }
  body.apply({ rShoulder: [-0.4, 0, -0.1], rElbow: [-0.6, 0, 0] }, 1);
  const size = new THREE.Box3().setFromObject(body.root).getSize(new THREE.Vector3());
  return { object: body.root, height: size.y, dispose: () => body.root.removeFromParent() };
}

/** What the combat effects do when an enemy's blow lands, as it winds one up, and when it falls (fx/enemyEffects.ts). */
export interface EnemyFxHooks {
  attack(e: Enemy, a: EnemyAttackDef): void;
  windup(e: Enemy, a: EnemyAttackDef, k: number, dt: number): void;
  died(e: Enemy): void;
  /** What a player's element left on it, each frame it shows (elements.ts): burning, chilled, shocked. */
  status(e: Enemy, dt: number): void;
  /** A rarer one's motes rising in its colour, each frame it shows (RarityAura.ts). */
  aura?(e: Enemy, colour: THREE.Color, tier: number, dt: number): void;
}

export class Enemy {
  /** Set once by the game: every enemy's blows are drawn through it, offline or mirrored from the server alike. */
  static fx: EnemyFxHooks | null = null;
  readonly id: string;
  readonly sim: EnemySim;
  readonly body: Rig | CharacterBody | TrainingPost | CreatureBody;
  private readonly anims: RoleAnims | null;
  readonly object = new THREE.Group();
  position = new THREE.Vector3();
  readonly telegraphs = new Map<string, Telegraph>();
  private walkPhase = Math.random() * 6;
  private speedNow = 0;
  deadTime = 0;
  hitFlash = 0;
  private alertMarker: THREE.Mesh;
  private shield?: THREE.Group;

  constructor(
    readonly spawn: EnemySpawn,
    colliders: ColliderWorld,
    scene: THREE.Scene,
  ) {
    this.sim = new EnemySim(spawn, colliders);
    this.id = spawn.id;
    const def = this.sim.def;
    const built = buildEnemyBody(spawn.type);
    this.body = built.body;
    this.anims = built.anims;
    this.shield = built.shield;
    this.object.add(this.body.root);
    // Its death burst (the Puckfist's spores) is marked like an attack, around where it fell.
    // A thrown or cast attack's are lanes, one for each shot, as wide as what flies (docs/ranged-enemies.md).
    for (const a of def.deathBurst ? [...def.attacks, def.deathBurst] : def.attacks) {
      const p = a.projectile;
      const t = p
        ? new Telegraph('lanes', a.range, p.spreadDeg ?? 0, a.heavy, { count: p.count ?? 1, width: Math.max(0.35, p.radius * 2) })
        : a.shape === 'circle'
          ? new Telegraph('circle', a.circleRadius ?? 3, 360, a.heavy)
          : new Telegraph('arc', a.range, a.arcDeg ?? 90, a.heavy);
      this.telegraphs.set(a.id, t);
      scene.add(t.group);
    }
    this.alertMarker = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshBasicMaterial({ color: '#ffb03a' }));
    this.alertMarker.scale.y = 2;
    this.alertMarker.visible = false;
    this.object.add(this.alertMarker);
    this.alertMarker.position.y = this.body instanceof CreatureBody ? this.body.height + 0.35 : 2.3 * def.scale;
    this.baseBodyScale = this.body.root.scale.x;
    this.respawn();
    scene.add(this.object);
  }

  /** How rare it is (enemyRarity.ts). */
  get rarity(): EnemyRarity {
    return this.sim.rarity;
  }
  private aura: RarityAura | null = null;
  private baseBodyScale = 1;

  /** Make it this rare: its stats (the rules), its body a little bigger, and its aura. */
  setRarity(r: EnemyRarity): void {
    if (r === this.sim.rarity && (r === 'common') === !this.aura) return;
    this.sim.setRarity(r);
    const t = ENEMY_RARITY[r];
    this.body.root.scale.setScalar(this.baseBodyScale * t.size);
    this.aura?.dispose();
    this.aura = null;
    if (r === 'common') return;
    const height = (this.body instanceof CreatureBody ? this.body.height : 2.1 * ENEMIES[this.spawn.type].scale) * t.size;
    this.aura = new RarityAura(r, this.def.radius, height);
    this.object.add(this.aura.group);
    // Shown only with its body. And if the enemy is frozen (far, or out of sight: online its rarity arrives after
    // that), freeze it again so the aura gets its place: never worked out, it was drawn at the world's origin, by
    // Emberhold's spawn (18 Dec 2026, the creative director: "this glowing ring found in the center of emberhold").
    this.aura.group.visible = this.brain.alive && this.seen && !this.far;
    this.rest();
  }

  get brain() {
    return this.sim.brain;
  }

  /** Far from the player (stage 2: the new paths add over 70 enemies): hidden, and not animated. */
  private far = false;
  setFar(far: boolean): void {
    if (far === this.far) return;
    this.far = far;
    if (far) this.object.visible = false;
    else this.object.visible = this.brain.alive || this.deadTime < 4.5;
    this.rest();
  }

  /** In the picture, or could be (Sight.ts). Out of it, its rules run on but its body isn't posed or drawn. */
  private seen = true;
  setSeen(seen: boolean): void {
    if (seen === this.seen) return;
    this.seen = seen;
    this.body.root.visible = seen;
    if (this.aura) this.aura.group.visible = seen && !this.far && this.brain.alive;
    this.rest();
    // Back in view: standing as it should by now, not as it was when it was last seen.
    if (seen && !this.far) this.animate(0);
  }

  /** Out of sight, its seventy-odd parts aren't worked out every frame either. */
  private rest(): void {
    if (this.far || !this.seen) freeze(this.object);
    else thaw(this.object);
  }

  /** How tall it stands (m), about. */
  get height(): number {
    if (this.body instanceof CreatureBody) return this.body.height;
    if (this.body instanceof CharacterBody) return this.body.heightM;
    return 1.8 * Math.max(1, this.def.scale);
  }

  /** Take this enemy out of the scene (raiders the server removed). */
  dispose(scene: THREE.Scene): void {
    scene.remove(this.object);
    for (const t of this.telegraphs.values()) {
      scene.remove(t.group);
      t.dispose();
    }
    this.telegraphs.clear();
  }
  get def() {
    return this.sim.brain.def;
  }
  get home(): Vec2 {
    return this.sim.home;
  }
  get yaw(): number {
    return this.sim.yaw;
  }
  set yaw(v: number) {
    this.sim.yaw = v;
  }
  get attackCenter(): Vec2 | null {
    return this.sim.attackCenter;
  }
  get pos2(): Vec2 {
    return { x: this.position.x, z: this.position.z };
  }

  /** Its head (a bone, or a part named for it), found once: null when its body has none. */
  private head: THREE.Object3D | null | undefined;
  /** Where its name and bar were last put, across the ground: they follow the head, eased so a bob doesn't shake them. */
  private labelAt: { x: number; z: number } | null = null;
  /**
   * Where its name and health bar go: just over the top of its head (30 Dec 2026, the creative director: some sat off to
   * one side). They stood over its feet, at a height from its type's scale alone: a creature whose head is forward of its
   * feet (the hounds, the Minotaur) or taller or shorter than that (a creature's own height, a rarer one's size) had its
   * name off its head.
   */
  labelPoint(out = new THREE.Vector3()): THREE.Vector3 {
    const size = ENEMY_RARITY[this.rarity].size;
    let top = (this.body instanceof CreatureBody ? this.body.height : 2.1 * this.def.scale) * size;
    let x = this.position.x;
    let z = this.position.z;
    if (this.head === undefined) this.head = findHead(this.body.root);
    // A body that isn't posed (far, or out of sight) has a stale matrix: its head could be anywhere.
    if (this.head && this.seen && !this.far) {
      const at = this.head.getWorldPosition(out);
      if (Math.hypot(at.x - x, at.z - z) < Math.max(1.5, top)) {
        x = at.x;
        z = at.z;
        top = Math.max(top, at.y - this.position.y + 0.18 * size);
      }
    }
    const last = this.labelAt;
    this.labelAt = last && Math.hypot(last.x - x, last.z - z) < 1 ? { x: last.x + (x - last.x) * 0.35, z: last.z + (z - last.z) * 0.35 } : { x, z };
    return out.set(this.labelAt.x, this.position.y + top + 0.2, this.labelAt.z);
  }

  respawn(): void {
    this.sim.reset();
    this.position.set(this.sim.x, this.sim.y, this.sim.z);
    // Stand the body where it spawns now, not at the map's middle (0, 0) until the first update: behind the title screen
    // nothing updates enemies, and every one of them stood in a pile in front of the player (11 Dec 2026).
    this.object.position.copy(this.position);
    this.object.rotation.y = this.yaw;
    this.deadTime = 0;
    this.speedNow = 0;
    this.object.visible = !this.far; // (far away it isn't posed, so it would still lie there: setFar shows it)
    this.body.root.rotation.set(0, 0, 0);
    this.body.root.position.y = 0;
  }

  /** Local simulation (offline play and the training post). */
  update(dt: number, target: SimTarget): void {
    this.striker.x = target.pos.x;
    this.striker.z = target.pos.z;
    this.sim.step(dt, target);
    this.position.set(this.sim.x, this.sim.y, this.sim.z);
    this.speedNow = this.sim.speedNow;
    this.object.position.copy(this.position);
    this.object.rotation.y = this.yaw;
    this.updateTelegraphs();
    this.animate(dt);
    this.watch(dt);
    this.glowRare(dt);
  }

  /** A rarer one's aura pulses, and its motes rise (not when it's far, or dead). */
  private glowRare(dt: number): void {
    if (!this.aura) return;
    this.aura.update(dt, this.brain.alive && this.seen && !this.far);
    if (this.brain.alive && !this.far) Enemy.fx?.aura?.(this, this.aura.colour, this.aura.tier, dt);
  }

  private lastState = '';
  private lastBurst = false;
  /** Tell the effects when a blow lands (or a death burst goes off), while a blow winds up, and when it falls. */
  private watch(dt: number): void {
    const b = this.brain;
    const fx = Enemy.fx;
    const burst = b.burstActive();
    if (fx && !this.far && this.lastState) {
      if (b.attack && ((b.state === 'attack' && this.lastState !== 'attack') || (burst && !this.lastBurst))) fx.attack(this, b.attack);
      if (b.attack && b.state === 'telegraph') fx.windup(this, b.attack, b.telegraphProgress(), dt);
      if (b.state === 'dead' && this.lastState !== 'dead') fx.died(this);
      if (b.alive && (b.burn > 0 || b.shock > 0)) fx.status(this, dt);
    }
    this.lastState = b.state;
    this.lastBurst = burst;
  }

  // ---------------- Online (the server streams state; this mirrors it) ----------------
  private net: EnemyNetState | null = null;

  /** Receive the server's latest state for this enemy. */
  applyNet(s: EnemyNetState): void {
    // How rare the server made it (enemyRarity.ts), then its area's level (adaptive world): same scaled stats here.
    const rr = rarityFromIndex(s.rr);
    if (rr !== this.sim.rarity) this.setRarity(rr);
    if (s.lv !== undefined && s.lv !== this.sim.areaLevel) this.sim.setLevel(s.lv);
    // A boss scaled to the party (the Sow, the Foundry Warden): its full health as the server has it, and the plain one
    // once it's back to that (then none is sent).
    const full = s.mh ?? (this.def.growsWithParty ? scaledArchetype(ENEMIES[this.spawn.type], this.sim.areaLevel).maxHealth : this.def.maxHealth);
    if (full !== this.def.maxHealth) this.brain.setDef({ ...this.def, maxHealth: full });
    const b = this.brain;
    const wasDead = !b.alive;
    if (s.s !== b.state || s.a !== (b.attack?.id ?? null)) {
      b.state = s.s as typeof b.state;
      b.stateTime = s.st;
      b.attack = s.a ? b.attackById(s.a) : null;
    } else if (Math.abs(b.stateTime - s.st) > 0.25) b.stateTime = s.st;
    b.health = s.hp;
    b.phase2 = s.p2;
    // Chilled on the server: the same slower clock here (puppetUpdate), and the rime.
    b.chilledFor = s.cd?.ch ?? 0;
    // Its other elements, as the server has them: on or off is all the looks need.
    const fx = s.fx ?? '';
    b.burn = fx.includes('b') ? 1 : 0;
    b.shock = fx.includes('s') ? 1 : 0;
    this.sim.attackCenter = s.cx !== undefined && s.cz !== undefined ? { x: s.cx, z: s.cz } : null;
    if (wasDead && b.alive) {
      // Respawned on the server.
      this.deadTime = 0;
      this.object.visible = !this.far;
      this.body.root.position.y = 0;
      this.position.set(s.x, terrainHeight(s.x, s.z), s.z);
    }
    if (wasDead === false && !b.alive) this.deadTime = 0;
    if (!this.net || Math.hypot(this.net.x - s.x, this.net.z - s.z) > 10) this.position.set(s.x, terrainHeight(s.x, s.z), s.z);
    this.net = s;
  }

  /** Mirror mode: smooth toward the server's state and animate; no AI runs here. */
  puppetUpdate(dt: number): void {
    const s = this.net;
    if (s) {
      const f = Math.min(1, dt * 12);
      const prevX = this.position.x,
        prevZ = this.position.z;
      this.position.x += (s.x - this.position.x) * f;
      this.position.z += (s.z - this.position.z) * f;
      this.position.y = terrainHeight(this.position.x, this.position.z);
      this.yaw += angleDelta(this.yaw, s.yaw) * f;
      this.speedNow = Math.hypot(this.position.x - prevX, this.position.z - prevZ) / Math.max(dt, 1e-3);
    }
    // A chill slows its wind-up, strike and recovery here as on the server; it counts down until the server's next word.
    this.brain.stateTime += this.brain.clockStep(dt);
    this.brain.chilledFor = Math.max(0, this.brain.chilledFor - dt);
    this.object.position.copy(this.position);
    this.object.rotation.y = this.yaw;
    this.updateTelegraphs();
    this.animate(dt);
    this.watch(dt);
    this.glowRare(dt);
  }

  private updateTelegraphs(): void {
    const b = this.brain;
    for (const [id, t] of this.telegraphs) {
      const a = b.attack;
      const burst = b.bursting();
      if (a && a.id === id && (b.state === 'telegraph' || b.state === 'attack' || burst)) {
        if (a.shape === 'circle') {
          const c = this.attackCenter ?? forwardPoint(this.pos2, this.yaw, a.circleOffset ?? 0);
          t.group.position.set(c.x, terrainHeight(c.x, c.z) + 0.06, c.z);
        } else {
          t.group.position.set(this.position.x, this.position.y + 0.06, this.position.z);
          t.group.rotation.y = this.yaw;
        }
        const active = b.state === 'attack' || (burst && b.burstActive());
        t.show(active ? 1 : b.telegraphProgress(), active);
      } else t.hide();
    }
  }

  /** Idle presentation while the game isn't simulating (title screen). */
  presentIdle(dt: number): void {
    if (this.brain.alive) this.pose(dt);
  }

  /** Time its body hasn't been posed for while it was out of sight (s). */
  private owed = 0;
  /** Pose a model's body `dt` further on. Out of sight it isn't: the time is kept for when it's seen again. */
  private pose(dt: number): void {
    this.owed = Math.min(1, this.owed + dt);
    if (!this.seen) return;
    const t = this.owed;
    this.owed = 0;
    if (this.body instanceof CreatureBody) this.body.update(t, this.creatureRequest());
    else if (this.body instanceof CharacterBody && this.anims) this.body.update(t, this.animRequest(this.anims));
  }

  /** Brain state -> what a creature body shows. */
  private creatureRequest(): CreatureRequest {
    const b = this.brain;
    if (b.state === 'dead') return { state: 'dead', speed: 0, k: this.deadTime };
    if (b.state === 'stagger') return { state: 'stagger', speed: 0, k: b.stateTime };
    if (b.state === 'guard') return { state: 'guard', speed: 0, k: b.stateTime };
    if ((b.state === 'telegraph' || b.state === 'attack' || b.state === 'recover') && b.attack) {
      const attack = b.attack.id;
      if (b.state === 'telegraph') return { state: 'windup', speed: 0, k: b.telegraphProgress(), attack };
      if (b.state === 'attack') return { state: 'strike', speed: 0, k: Math.min(1, b.stateTime / b.attack.active), attack };
      return { state: 'recover', speed: 0, k: Math.min(1, b.stateTime / b.attack.recovery), attack };
    }
    return this.speedNow > 0.15 ? { state: 'move', speed: this.speedNow, k: 0 } : { state: 'idle', speed: 0, k: 0 };
  }

  /** Brain state -> animation request for a skinned model. */
  private animRequest(A: RoleAnims): AnimRequest {
    const b = this.brain;
    if (b.state === 'dead') return { kind: 'clip', clip: A.death!, time: this.deadTime, fade: 0.1 };
    if (b.state === 'stagger') return { kind: 'clip', clip: A.stagger!, time: A.reel ? reelTime(b.stateTime, A.reel) : b.stateTime, fade: 0.06 };
    if (b.state === 'guard' && A.guard) return { kind: 'loop', clip: A.guard, fade: 0.12 };
    if ((b.state === 'telegraph' || b.state === 'attack' || b.state === 'recover') && b.attack) {
      const a = A.attacks[b.attack.id] ?? Object.values(A.attacks)[0];
      const phase = b.state === 'telegraph' ? 'windup' : b.state === 'attack' ? 'active' : 'recovery';
      const k = b.state === 'telegraph' ? b.telegraphProgress() : b.state === 'attack' ? b.stateTime / b.attack.active : b.stateTime / b.attack.recovery;
      return { kind: 'clip', clip: a.clip, time: phaseClipTime(a.clip, phase, k, a.shape), fade: phase === 'windup' ? 0.12 : 0.05 };
    }
    return { kind: 'loco', speed: this.speedNow };
  }

  /** The mark over its head as it wakes, or winds up something heavy. Not out of sight, where it would hang behind it. */
  private markAlert(dt: number): void {
    const b = this.brain;
    this.alertMarker.visible = this.seen && (b.state === 'alert' || (b.state === 'telegraph' && (b.attack?.heavy ?? false)));
    if (this.alertMarker.visible) this.alertMarker.rotation.y += dt * 6;
  }

  /** Where the one it's watching stood at the last step: the Training Post rocks away from them when struck. */
  private readonly striker = { x: 0, z: 0 };
  private lastFlash = 0;

  private animate(dt: number): void {
    if (this.far) return;
    const b = this.brain;
    if (b.state === 'dead') this.deadTime += dt;
    if (this.body instanceof TrainingPost) {
      // A blow sets hitFlash (Game.landHit), and one that breaks its poise staggers it: either rocks it.
      const staggered = b.state === 'stagger' && this.lastState !== 'stagger';
      if (this.hitFlash > this.lastFlash || staggered) {
        this.body.struck(this.position.x - this.striker.x, this.position.z - this.striker.z, this.yaw, staggered);
      }
      this.body.update(dt);
      this.applyTint(dt);
      // After the flash has faded this frame: only a fresh blow raises it again.
      this.lastFlash = this.hitFlash;
      return;
    }
    if (this.body instanceof CreatureBody) {
      this.markAlert(dt);
      if (b.state === 'dead' && this.deadTime > 3) {
        this.body.root.position.y = -Math.min(2, (this.deadTime - 3) * 0.8);
        if (this.deadTime > 5.5) this.object.visible = false;
      }
      this.pose(b.chilled ? dt / CHILL.timeMult : dt);
      this.applyTint(dt);
      return;
    }
    if (this.body instanceof CharacterBody && this.anims) {
      this.markAlert(dt);
      if (b.state === 'dead' && this.deadTime > 3) {
        this.body.root.position.y = -Math.min(2, (this.deadTime - 3) * 0.8);
        if (this.deadTime > 5.5) this.object.visible = false;
      }
      // Chilled (CHILL), its animation slows with its clock.
      this.pose(b.chilled ? dt / CHILL.timeMult : dt);
      this.applyTint(dt);
      return;
    }
    const rig = this.body as Rig;
    let pose: Pose;
    let blend = Math.min(1, dt * 14);
    this.markAlert(dt);
    if (b.state === 'dead') {
      // Staged, not one pose eased in (12 Dec 2026): its legs give and it drops to its knees, then it topples, faster
      // as it goes, onto its back or its front (each enemy its own way down).
      const forward = hashString(this.spawn.id) % 2 === 0;
      const down = Math.min(1, Math.max(0, (this.deadTime - 0.3) / 0.55));
      pose = mixPose(POSE_KNEEL, forward ? POSE_DEAD_FORWARD : POSE_DEAD, down * down);
      blend = Math.min(1, dt * (this.deadTime < 0.3 ? 9 : 14));
      if (this.deadTime > 2.5) {
        rig.root.position.y = -Math.min(1.5, (this.deadTime - 2.5) * 0.8);
        if (this.deadTime > 4.5) this.object.visible = false;
      }
    } else if (b.state === 'stagger') {
      pose = { ...POSE_STAGGER, spine: [-0.5, 0, Math.sin(b.stateTime * 20) * 0.08] };
      blend = Math.min(1, dt * 20);
    } else if (b.state === 'guard') {
      pose = ENEMY_POSES.guard;
    } else if ((b.state === 'telegraph' || b.state === 'attack' || b.state === 'recover') && b.attack) {
      const [w, s] = poseFor(b.attack);
      if (b.state === 'telegraph') {
        // Slow, readable wind-up with a slight tremble near the end.
        const k = b.telegraphProgress();
        pose = mixPose({}, w, easeOut(k));
        if (k > 0.8) pose.chest = [(pose.chest?.[0] ?? 0) + Math.sin(b.stateTime * 40) * 0.03, pose.chest?.[1] ?? 0, 0];
      } else if (b.state === 'attack') {
        pose = mixPose(w, s, easeOut(Math.min(1, b.stateTime / b.attack.active)));
        blend = 1;
      } else {
        pose = mixPose(s, {}, easeIn(Math.min(1, b.stateTime / b.attack.recovery)));
      }
    } else {
      this.walkPhase += dt * 7 * Math.min(1.4, this.speedNow / 2.5 + 0.2);
      pose = locomotionPose(this.walkPhase, Math.min(1, this.speedNow / 2.5), this.speedNow > 3);
      pose.rShoulder = [-0.4, 0, -0.1];
      pose.rElbow = [-0.6, 0, 0];
    }
    // Out of sight it isn't posed; seen again, it takes its pose at once.
    if (!this.seen) this.owed = 1;
    else {
      rig.apply(pose, this.owed > 0 ? 1 : blend);
      this.owed = 0;
    }
    this.applyTint(dt);
    if (this.shield) this.shield.visible = true;
  }

  private applyTint(dt: number): void {
    const b = this.brain;
    // Telegraph glow: weapon arms and core heat up as the attack approaches.
    const glow = b.state === 'telegraph' ? b.telegraphProgress() : b.state === 'attack' ? 1 : 0;
    // The model's own colours, always: a hit's brief white flash is the only wash (11 Dec 2026, the creative director:
    // no red or blue over the models). The wind-up still shows in its ground ring and the core's heat, a chill in its
    // status marker.
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt);
      this.body.setTint(new THREE.Color('#ffffff'), this.hitFlash * 3);
    } else {
      this.body.setTint(null, 0);
    }
    if (this.body.coreMaterial) this.body.coreMaterial.emissiveIntensity = 1.2 + glow * 2.5 + (b.phase2 ? 0.8 : 0);
  }
}

/** A small stable hash of a string (an enemy's id: which way it falls). */
function hashString(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * A body's head: a bone (or part) named Head, as rigs name it ("Head", "mixamorig:Head", "mixamorigHead", "head_01", "Bip01 Head"), not
 * its end ("HeadTop_End") or a neck. Bones first.
 */
export function findHead(root: THREE.Object3D): THREE.Object3D | null {
  let bone: THREE.Object3D | null = null;
  let other: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (!/(^|[^A-Za-z])[Hh]ead(?![a-z])|[a-z]Head(?![a-z])/.test(o.name) || /top|end|nub|neck|band|gear|helm/i.test(o.name)) return;
    if ((o as THREE.Bone).isBone) bone ??= o;
    else other ??= o;
  });
  return bone ?? other;
}
