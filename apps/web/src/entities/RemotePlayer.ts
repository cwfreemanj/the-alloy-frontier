/**
 * Another player in a co-op session: same procedural rig as the local player, a different
 * colour scheme, driven by interpolated network state (~100 ms behind real time).
 */
import * as THREE from 'three';
import type { AvatarState } from '@alloy/protocol';
import { GAME_NODES, toolFor } from '@alloy/session';
import type { ItemInstance, ToolKind } from '@alloy/item-gen';
import { ATTACK_POSES, POSE_BLOCK, POSE_DEAD, POSE_DODGE, POSE_GATHER, POSE_GUARD, POSE_STAGGER, Rig, easeIn, easeOut, locomotionPose, mixPose, type Pose } from './Rig';
import { buildTool, buildWorkshopWeapon, weaponInHand, type SwordVisual } from './Weapons';
import { GearRack, lookFromNet, wornFromNet } from './Gear';
import { Grip } from './Holds';
import { makePlayerBody, playerAnimRequest, type PlayerAnimInput } from './Player';
import { rollBody } from './DodgeRoll';
import { CharacterBody, DEFAULT_PLAYER_CHARACTER, isPlayerCharacter, type PlayerCharacterId } from './models/Characters';

const PALETTES = [
  { body: '#5a3a52', armor: '#7a6a5a', accent: '#ffb03a' },
  { body: '#2f5a3a', armor: '#6a7068', accent: '#9aff6a' },
  { body: '#5a4a2a', armor: '#7a7672', accent: '#ff6aa8' },
  { body: '#2a4a6a', armor: '#7a7e86', accent: '#ffe06a' },
];

interface Sample {
  t: number;
  s: AvatarState;
}

const INTERP_DELAY = 110; // ms

export class RemotePlayer {
  /**
   * Which tool a player gathering at a spot is using (set by the game: the nearest node's kind). Avatar states only
   * say "gather", so the tool shown is worked out from where they stand.
   */
  static toolNear: ((x: number, z: number) => ToolKind | null) | null = (x, z) => {
    let best: (typeof GAME_NODES)[number] | null = null;
    let bd = 16; // within 4 m
    for (const n of GAME_NODES) {
      const d = (n.pos.x - x) ** 2 + (n.pos.z - z) ** 2;
      if (d < bd) ((bd = d), (best = n));
    }
    return best ? toolFor(best.material) : null;
  };
  private heldTool: { kind: ToolKind; group: THREE.Group } | null = null;

  /** Show a tool in the hand (the weapon hidden) while gathering, as the local player does. */
  private holdTool(kind: ToolKind | null): void {
    if ((this.heldTool?.kind ?? null) === kind) return;
    if (this.heldTool) this.body.rHand.remove(this.heldTool.group);
    this.heldTool = kind ? { kind, group: buildTool(kind) } : null;
    if (this.heldTool) this.body.rHand.add(this.heldTool.group);
    this.sword.group.visible = !this.heldTool;
  }

  body: Rig | CharacterBody;
  private character: PlayerCharacterId = DEFAULT_PLAYER_CHARACTER;
  private readonly palette: { body: string; armor: string; accent: string };
  readonly object = new THREE.Group();
  private deadTime = 0;
  /** Their health last frame, and seconds since it last fell (their flinch). */
  private lastHp = -1;
  private hurtT: number | null = null;
  private gatherTime = 0;
  private airTime = 0;
  private moveLocal = { x: 0, z: 1 };
  private lastPos = new THREE.Vector3();
  readonly position = new THREE.Vector3();
  yaw = 0;
  state: AvatarState | null = null;
  /** The emote being played, if any (set by the game from the chat). */
  emote: string | null = null;
  private buffer: Sample[] = [];
  private sword: SwordVisual;
  private swordKey = '';
  /** What they hold, for the effects that follow a blade (fx/combatFx.ts). */
  get blade(): SwordVisual {
    return this.sword;
  }
  private walkPhase = 0;
  private lastPhase = '';
  private lastAtk: string | null = null;
  /** Set when the remote starts an attack's active window (for slash effects). */
  onActive: ((atk: string) => void) | null = null;

  constructor(
    readonly id: string,
    public name: string,
    index: number,
  ) {
    this.palette = PALETTES[index % PALETTES.length];
    this.body = makePlayerBody(this.character, this.palette);
    this.object.add(this.body.root);
    this.sword = weaponInHand(null);
    this.grip.put(this.body, this.sword);
    this.object.visible = false;
  }

  /** Their weapon in its hand, held the way its kind is held (Holds.ts). */
  private readonly grip = new Grip();

  /** Where their shot leaves from: the arrow that was on their string, or null. */
  shotFrom(): THREE.Vector3 | null {
    const at = new THREE.Vector3();
    return this.grip.arrowFrom(at) ? at : null;
  }

  /** Other players appear as the character they picked. */
  private setCharacter(id: PlayerCharacterId): void {
    if (id === this.character) return;
    this.character = id;
    this.holdTool(null);
    this.grip.drop();
    if (this.body instanceof CharacterBody) this.body.dispose();
    else this.object.remove(this.body.root);
    this.body = makePlayerBody(id, this.palette);
    this.object.add(this.body.root);
    this.grip.put(this.body, this.sword);
    this.gearRack.refresh();
  }

  /** Their shield and helmet (forge expansion). */
  private readonly gearRack = new GearRack(() => this.body);

  get pos2() {
    return { x: this.position.x, z: this.position.z };
  }

  get alive(): boolean {
    return !!this.state && this.state.ph !== 'dead' && this.state.hp > 0;
  }

  push(s: AvatarState, now: number): void {
    // Snap on big jumps (respawn, fast travel) instead of sliding across the map.
    const last = this.buffer[this.buffer.length - 1];
    if (last && Math.hypot(last.s.x - s.x, last.s.z - s.z) > 12) this.buffer = [];
    this.buffer.push({ t: now, s });
    if (this.buffer.length > 30) this.buffer.shift();
    if (!this.state) {
      this.position.set(s.x, s.y, s.z);
      this.yaw = s.yaw;
    }
    this.state = s;
    this.object.visible = true;
    const want = isPlayerCharacter(s.mdl) ? s.mdl : DEFAULT_PLAYER_CHARACTER;
    if (want !== this.character) this.setCharacter(want);
  }

  /** Out of sight (too far away, or somewhere else): kept by name, not drawn, until they come back. */
  hide(): void {
    this.state = null;
    this.buffer = [];
    this.object.visible = false;
  }

  update(dt: number, now: number): void {
    if (!this.state) return;
    const rt = now - INTERP_DELAY;
    const b = this.buffer;
    let target = b[b.length - 1].s;
    let tx = target.x,
      ty = target.y,
      tz = target.z,
      tyaw = target.yaw;
    for (let i = b.length - 1; i > 0; i--) {
      if (b[i - 1].t <= rt && b[i].t >= rt) {
        const a = b[i - 1],
          c = b[i];
        const k = (rt - a.t) / Math.max(1, c.t - a.t);
        tx = a.s.x + (c.s.x - a.s.x) * k;
        ty = a.s.y + (c.s.y - a.s.y) * k;
        tz = a.s.z + (c.s.z - a.s.z) * k;
        const dy = Math.atan2(Math.sin(c.s.yaw - a.s.yaw), Math.cos(c.s.yaw - a.s.yaw));
        tyaw = a.s.yaw + dy * k;
        target = k < 0.5 ? a.s : c.s;
        break;
      }
    }
    const f = Math.min(1, dt * 18);
    this.position.x += (tx - this.position.x) * f;
    this.position.y += (ty - this.position.y) * f;
    this.position.z += (tz - this.position.z) * f;
    this.yaw += Math.atan2(Math.sin(tyaw - this.yaw), Math.cos(tyaw - this.yaw)) * f;
    this.object.position.copy(this.position);
    this.object.rotation.y = this.yaw;

    const s = this.state;
    if (s.ph === 'active' && (this.lastPhase !== 'active' || this.lastAtk !== s.atk) && s.atk) this.onActive?.(s.atk);
    this.lastPhase = s.ph;
    this.lastAtk = s.atk;
    this.updateSword(s);
    this.gearRack.set(wornFromNet(s.gr, s.ar));
    this.animate(dt, s, target.spd);
  }

  private updateSword(s: AvatarState): void {
    const key = s.wpn ? `${s.wpn.bp}|${s.wpn.spec}|${s.wpn.imb}|${s.wpn.rar}|${s.wpn.lk ?? ''}` : '';
    if (key === this.swordKey) return;
    this.swordKey = key;
    this.grip.drop();
    const look = s.wpn
      ? ({ blueprintId: s.wpn.bp, forge: { specialization: s.wpn.spec }, result: { imbuements: s.wpn.imb ? ['storm_arc'] : [], rarity: s.wpn.rar } } as unknown as ItemInstance)
      : null;
    // A found weapon, or one made of other materials: its look comes with it (this browser can’t work it out).
    const found = s.wpn?.lk ? lookFromNet(s.wpn.lk) : undefined;
    this.sword = found && s.wpn ? buildWorkshopWeapon(s.wpn.bp, s.wpn.rar, found, s.wpn.imb) : weaponInHand(look);
    this.sword.group.visible = !this.heldTool;
    this.grip.put(this.body, this.sword);
  }

  private animate(dt: number, s: AvatarState, spd: number): void {
    // Pick the tool once, when a gather starts (the nearest node to where they stand).
    if (s.ph !== 'gather') this.holdTool(null);
    else if (!this.heldTool) this.holdTool(RemotePlayer.toolNear?.(this.position.x, this.position.z) ?? null);
    this.deadTime = s.ph === 'dead' ? this.deadTime + dt : 0;
    this.gatherTime = s.ph === 'gather' ? this.gatherTime + dt : 0;
    this.airTime = s.ph === 'air' ? this.airTime + dt : 0;
    // Movement direction in the avatar's frame (for strafing / walking backwards while locked on).
    const dx = this.position.x - this.lastPos.x;
    const dz = this.position.z - this.lastPos.z;
    this.lastPos.copy(this.position);
    if (dx * dx + dz * dz > 1e-6) {
      const sy = Math.sin(this.yaw);
      const cy = Math.cos(this.yaw);
      const L = Math.hypot(dx, dz);
      this.moveLocal = { x: (dx * cy - dz * sy) / L, z: (dx * sy + dz * cy) / L };
    }
    if (this.lastHp >= 0 && s.hp > 0 && s.hp < this.lastHp - 0.01) this.hurtT = 0;
    else if (this.hurtT !== null) this.hurtT = this.hurtT + dt > 1 ? null : this.hurtT + dt;
    this.lastHp = s.hp;
    if (this.body instanceof CharacterBody) {
      const phase = s.ph === 'block' || s.ph === 'air' || s.ph === 'gather' ? 'idle' : s.ph;
      const input: PlayerAnimInput = {
        alive: s.ph !== 'dead' && s.hp > 0,
        deadTime: this.deadTime,
        gather: s.ph === 'gather' ? { t: this.gatherTime, total: Infinity } : null,
        phase,
        attackId: s.atk,
        k: Math.max(0, Math.min(1, s.pr)),
        t: s.pr * (s.ph === 'stagger' ? 0.6 : 1),
        blocking: s.ph === 'block',
        airTime: s.ph === 'air' ? this.airTime : null,
        speed: spd,
        dirX: this.moveLocal.x,
        dirZ: this.moveLocal.z,
        emote: this.emote,
        hold: this.sword.hold,
        hurt: this.hurtT,
      };
      this.grip.input = input;
      this.body.update(dt, playerAnimRequest(input));
      // The dodge roll: backward when they move against the way they face.
      rollBody(this.body.root, s.ph === 'dodge' ? Math.max(0, Math.min(0.999, s.pr)) : -1, this.moveLocal.z < -0.3);
      if (this.sword.glow) this.sword.glow.emissiveIntensity = 1.2 + Math.sin(performance.now() / 160) * 0.4;
      return;
    }
    const rig = this.body;
    let pose: Pose;
    let blend = Math.min(1, dt * 16);
    const k = Math.max(0, Math.min(1, s.pr));
    if (s.ph === 'dead') {
      pose = POSE_DEAD;
      blend = Math.min(1, dt * 6);
    } else if (s.ph === 'gather') {
      pose = { ...POSE_GATHER, rShoulder: [-1.6 + Math.sin(performance.now() / 70) * 0.5, 0, -0.2] };
    } else if (s.ph === 'dodge') {
      pose = POSE_DODGE;
      blend = Math.min(1, dt * 22);
    } else if (s.ph === 'stagger') {
      pose = POSE_STAGGER;
    } else if ((s.ph === 'windup' || s.ph === 'active' || s.ph === 'recovery') && s.atk) {
      const [w, sw] = ATTACK_POSES[s.atk] ?? ATTACK_POSES.light1;
      pose = s.ph === 'windup' ? mixPose(POSE_GUARD, w, easeOut(k)) : s.ph === 'active' ? mixPose(w, sw, easeOut(k)) : mixPose(sw, POSE_GUARD, easeIn(k));
      blend = s.ph === 'active' ? 1 : Math.min(1, dt * 30);
    } else if (s.ph === 'block') {
      pose = POSE_BLOCK;
    } else {
      const running = spd > 6;
      this.walkPhase += dt * (running ? 11 : 8.5) * Math.min(1, spd / 4.6 + 0.2);
      pose = { ...POSE_GUARD, ...locomotionPose(this.walkPhase, spd > 0.3 ? Math.min(1.2, spd / 4.6) : 0, running) };
      if (running) pose.rShoulder = [0.35, 0, -0.2];
      if (s.ph === 'air') pose = { ...pose, lKnee: [0.9, 0, 0], rKnee: [0.4, 0, 0], lHip: [-0.6, 0, 0] };
    }
    rig.apply(pose, blend);
    if (this.sword.glow) this.sword.glow.emissiveIntensity = 1.2 + Math.sin(performance.now() / 160) * 0.4;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.object);
  }
}
