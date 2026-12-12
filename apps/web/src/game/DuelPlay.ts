/**
 * Fighting a duel (docs/duels.md): this player's swings and shots at their opponent are sent to the server as blows,
 * and the blows the server decided are shown: sparks and numbers on the one struck, the freeze and shake of a hit.
 * Duel health is the server's; nothing here changes the player's real health.
 */
import * as THREE from 'three';
import { AIM_HEIGHT, SHOT_HEIGHT, dist2, inArc, type AttackDefinition } from '@alloy/game-rules';
import type { DuelHit } from '@alloy/protocol';
import type { ColliderWorld } from '@alloy/world';
import type { Player } from '../entities/Player';
import type { RemotePlayer } from '../entities/RemotePlayer';
import type { Effects } from '../fx/Effects';
import { strikeFeel, struckFeel, type Feel } from '../fx/hitFeel';
import type { Hud } from '../ui/Hud';
import type { DuelUi } from '../ui/Duel';
import type { Projectiles } from './Projectiles';
import type { Online } from './Online';

/** A player's body, for reach (m). */
const PLAYER_RADIUS = 0.4;

export interface DuelPlayDeps {
  ui: DuelUi;
  online: Online;
  player: Player;
  camera: THREE.Camera;
  colliders: ColliderWorld;
  effects: Effects;
  projectiles: Projectiles;
  hud: Hud;
  family(): Parameters<typeof strikeFeel>[0]['family'];
  feel(f: Feel): void;
  sfx(name: 'hit' | 'crit' | 'block' | 'hurt' | 'guarded'): void;
}

export class DuelPlay {
  constructor(private d: DuelPlayDeps) {}

  /** The opponent, once blows count and they're in sight. */
  foe(): RemotePlayer | null {
    const id = this.d.ui.foe();
    return id ? (this.d.online.remotes.get(id) ?? null) : null;
  }

  /** A swing's hit window: the opponent inside its arc takes the blow (once per swing). */
  swing(a: AttackDefinition, register: (key: string) => boolean): void {
    const f = this.foe();
    const p = this.d.player;
    if (!f || Math.abs(f.position.y - p.position.y) > 2.5) return;
    if (!inArc(p.pos2, p.yaw, f.pos2, a.range, a.arcDeg, PLAYER_RADIUS) || !register(`duel:${f.id}`)) return;
    this.d.online.client?.send({ t: 'duelHit', to: f.id, attackId: a.id });
    this.d.feel(strikeFeel({ family: this.d.family(), heavy: a.heavy }));
  }

  /**
   * A shot, when the opponent is what the player is aiming at (within a few degrees of the middle of the view) and in
   * reach with nothing in the way. True if it took the shot.
   */
  shoot(a: AttackDefinition, from: THREE.Vector3, colour: string): boolean {
    const f = this.foe();
    const pr = a.projectile;
    const p = this.d.player;
    if (!f || !pr || dist2(f.pos2, p.pos2) > a.range + PLAYER_RADIUS) return false;
    const aim = () => f.position.clone().setY(f.position.y + AIM_HEIGHT);
    const eyes = p.position.clone().setY(p.position.y + SHOT_HEIGHT);
    if (!this.d.colliders.clearLine(eyes, aim())) return false;
    const eye = new THREE.Vector3().setFromMatrixPosition(this.d.camera.matrixWorld);
    const fwd = new THREE.Vector3(0, 0, -1).transformDirection(this.d.camera.matrixWorld);
    const aimed = aim().sub(eye).angleTo(fwd) < THREE.MathUtils.degToRad(10) || inArc(p.pos2, p.yaw, f.pos2, a.range, a.arcDeg, PLAYER_RADIUS);
    if (!aimed) return false;
    this.d.projectiles.launch(pr.kind, from, aim().sub(from), pr.speed, a.range + 4, aim, () => {
      if (dist2(f.pos2, p.pos2) <= a.range + PLAYER_RADIUS + 1) this.d.online.client?.send({ t: 'duelHit', to: f.id, attackId: a.id });
    }, colour, a.id);
    return true;
  }

  /** A blow the server decided: on this player, or on their opponent. */
  shown(m: DuelHit): void {
    const me = this.d.online.myId;
    const at = (pos: THREE.Vector3) => this.d.hud.project(this.d.camera, pos, 2, window.innerWidth, window.innerHeight);
    const word = m.dodged ? 'DODGED' : m.guardBroken ? 'GUARD BROKEN' : m.blocked ? `BLOCKED ${Math.round(m.damage)}` : null;
    if (m.to === me) {
      const p = this.d.player;
      if (!m.dodged) {
        p.hitFlash = 0.15;
        this.d.hud.hurt(m.damage / Math.max(1, p.combat.maxHealth), m.blocked);
        this.d.effects.sparks(p.position.clone().setY(p.position.y + 1.2), m.blocked ? '#7fdcff' : '#ff5a3a', m.blocked ? 10 : 8);
        this.d.sfx(m.blocked ? 'block' : 'hurt');
        // A heavy blow that isn't blocked staggers, as an enemy's does (this player's own body; the server decides the rest).
        if (m.heavy && !m.blocked && !m.guardBroken) p.combat.stagger(0.45);
        if (m.guardBroken) p.combat.stagger(0.8);
      }
      this.d.feel(struckFeel({ heavy: m.heavy, blocked: m.blocked, dodged: m.dodged, guardBroken: m.guardBroken }));
      const sp = at(p.position);
      if (sp.visible) this.d.hud.damageNumber(sp.x, sp.y, word ?? `-${Math.round(m.damage)}`, 'player');
    } else if (m.by === me) {
      const f = this.d.online.remotes.get(m.to);
      if (!f) return;
      this.d.sfx(m.dodged ? 'guarded' : m.blocked ? 'guarded' : m.crit ? 'crit' : 'hit');
      if (!m.dodged) this.d.effects.sparks(f.position.clone().setY(f.position.y + 1.2), m.blocked ? '#7fdcff' : m.crit ? '#ffb03a' : '#ffd8a8', 12);
      const sp = at(f.position);
      if (sp.visible) this.d.hud.damageNumber(sp.x + (Math.random() - 0.5) * 30, sp.y, word ?? `${Math.round(m.damage)}${m.crit ? '!' : ''}`, m.crit ? 'crit' : '');
    }
  }
}
