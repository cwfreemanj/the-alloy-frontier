/**
 * The combat effects' sounds (docs/combat-effects.md, part 4): what each is made of, how they fade with distance, and
 * that every effect that should be heard is. Nothing is played: a recorder stands in for the synth, and the effects'
 * sounds are written down instead of going to the speakers.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ENEMIES, PIG, SKILLS, SKILL_ATTACKS, SOW, type AttackDefinition, type EnemyArchetype } from '@alloy/game-rules';
import { terrainHeight } from '@alloy/world';
import { FX_SOUNDS } from '../src/audio/fxSounds';
import { SOUND_RECIPES, type Sfx } from '../src/audio/GameAudio';
import type { SoundRecipe } from '../src/audio/synth';
import { Effects, HEARING } from '../src/fx/Effects';
import { CombatFx, type Swinger } from '../src/fx/combatFx';
import { EdgeCrackle, stormDischarge, stormStruck, windupStart } from '../src/fx/stormArc';
import { skillEffect, skillHit, skillLook } from '../src/fx/skillEffects';
import { ENEMY_ELEMENT, PALETTES, attackLook, enemyAttackFx, enemyDeathFx, type Foe } from '../src/fx/enemyEffects';
import { Projectiles } from '../src/game/Projectiles';
import type { SwordVisual } from '../src/entities/Weapons';

interface Layer {
  at: number;
  peak: number;
  attack: number;
  decay: number;
  freqs: number[];
}

/** What a recipe is made of, as a recorder standing in for the synth sees it. */
function layersOf(recipe: SoundRecipe): Layer[] {
  const layers: Layer[] = [];
  recipe({
    tone: (_type, f0, f1, at, peak, attack, decay) => void layers.push({ at, peak, attack, decay, freqs: [f0, f1] }),
    noise: (_filter, f0, f1, _q, at, peak, attack, decay) => void layers.push({ at, peak, attack, decay, freqs: [f0, f1] }),
  });
  return layers;
}

const lengthOf = (ls: Layer[]): number => Math.max(...ls.map((l) => l.at + l.attack + l.decay));

/** A sound's loudest moment, roughly: its layers' envelopes added up (attacks taken as straight, which overstates them). */
function loudest(ls: Layer[]): number {
  let max = 0;
  const end = lengthOf(ls);
  for (let t = 0; t <= end; t += 0.002) {
    let sum = 0;
    for (const l of ls) {
      const u = t - l.at;
      if (u < 0) continue;
      sum += u < l.attack ? l.peak * (u / l.attack) : l.peak * Math.pow(0.0001 / l.peak, Math.min(1, (u - l.attack) / l.decay));
    }
    max = Math.max(max, sum);
  }
  return max;
}

/** Effects watched from a camera above `at`, with every sound they make written down. */
function rig(at = new THREE.Vector3(0, terrainHeight(0, -4), -4)) {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(at.x, at.y + 4, at.z - 5);
  const fx = new Effects(new THREE.Scene(), { camera });
  const heard: Array<{ name: Sfx; volume: number }> = [];
  fx.sounds = (name, volume) => void heard.push({ name, volume });
  return { fx, at, heard, names: (): Sfx[] => heard.map((h) => h.name) };
}

const run = (fx: Effects, seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 60) fx.update(1 / 60);
};

describe('the sounds themselves', () => {
  const core = Object.entries(SOUND_RECIPES).filter(([name]) => !(name in FX_SOUNDS));
  const loudestCore = Math.max(...core.map(([, r]) => loudest(layersOf(r))));

  it('every one is a few tones and some noise, within hearing, short, and no louder than the loudest of the game’s own', () => {
    expect(Object.keys(FX_SOUNDS).length).toBeGreaterThanOrEqual(30);
    for (const [name, recipe] of Object.entries(FX_SOUNDS)) {
      // Some have a little chance in them (crackle, shards): try each a few times.
      for (let n = 0; n < 6; n++) {
        const ls = layersOf(recipe);
        expect(ls.length, name).toBeGreaterThan(0);
        expect(ls.length, name).toBeLessThanOrEqual(20);
        for (const l of ls) {
          for (const f of l.freqs) {
            expect(f, name).toBeGreaterThanOrEqual(20);
            expect(f, name).toBeLessThanOrEqual(16000);
          }
          expect(l.peak, name).toBeGreaterThan(0);
          expect(l.peak, name).toBeLessThanOrEqual(0.6);
          expect(l.attack, name).toBeGreaterThan(0);
          expect(l.decay, name).toBeGreaterThan(0);
          expect(l.at, name).toBeGreaterThanOrEqual(0);
        }
        expect(lengthOf(ls), name).toBeLessThanOrEqual(2.6);
        expect(loudest(ls), name).toBeLessThanOrEqual(loudestCore * 1.1);
      }
    }
  });

  it('the game plays them all by name, beside its own', () => {
    for (const name of Object.keys(FX_SOUNDS)) expect(SOUND_RECIPES[name as Sfx]).toBe(FX_SOUNDS[name as keyof typeof FX_SOUNDS]);
    for (const own of ['swing', 'hit', 'kill', 'anvil'] as const) expect(SOUND_RECIPES[own]).toBeTypeOf('function');
  });
});

describe('hearing', () => {
  it('a sound is full near the camera, fades farther off, and is gone past hearing', () => {
    const camera = new THREE.PerspectiveCamera();
    const fx = new Effects(new THREE.Scene(), { camera });
    const heard: number[] = [];
    fx.sounds = (_name, volume) => void heard.push(volume);
    fx.sound('stormZap', new THREE.Vector3(0, 0, HEARING.near - 1));
    fx.sound('stormZap', new THREE.Vector3(0, 0, (HEARING.near + HEARING.far) / 2));
    fx.sound('stormZap', new THREE.Vector3(0, 0, HEARING.far + 1));
    fx.sound('stormZap', null, 0.5);
    expect(heard).toHaveLength(3);
    expect(heard[0]).toBe(1);
    expect(heard[1]).toBeGreaterThan(0.05);
    expect(heard[1]).toBeLessThan(0.5);
    expect(heard[2]).toBe(0.5);
    // Not connected (tests, tools): silent, no harm.
    fx.sounds = null;
    expect(() => fx.sound('stormZap', null)).not.toThrow();
  });
});

describe('the Storm Arc', () => {
  it('whines as it winds up, thunders as it goes off, zaps as its bolts strike again, and what it hit crackles', () => {
    const { fx, at, names } = rig();
    windupStart(fx, at, 0.25);
    expect(names()).toEqual(['stormCharge']);
    stormDischarge(fx, at, at.clone().setY(at.y + 1.2), 4.5);
    expect(names()).toContain('stormCrack');
    run(fx, 0.3);
    const zaps = (): number => names().filter((n) => n === 'stormZap').length;
    expect(zaps()).toBeGreaterThan(0);
    const before = zaps();
    const struck = at.clone().setZ(at.z + 2);
    stormStruck(fx, () => struck, 1.6, 0.4);
    run(fx, 0.6);
    expect(zaps() - before).toBeGreaterThanOrEqual(2);
  });

  it('an imbued edge ticks now and then at rest, barely heard', () => {
    const { fx, at, heard } = rig();
    const crackle = new EdgeCrackle();
    const base = at.clone().setY(at.y + 1);
    const tip = at.clone().setY(at.y + 1.8);
    for (let f = 0; f < 60 * 5; f++) crackle.update(fx, 1 / 60, base, tip);
    const ticks = heard.filter((h) => h.name === 'edgeTick');
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    expect(ticks.length).toBeLessThanOrEqual(10);
    for (const t of ticks) expect(t.volume).toBeLessThanOrEqual(0.15);
  });
});

describe('weapon skills', () => {
  const swung = Object.values(SKILL_ATTACKS).filter((a) => !a.projectile);
  const soundsOf = (a: AttackDefinition): Sfx[] => {
    const { fx, at, names } = rig();
    skillEffect(fx, a, at, 0.3);
    run(fx, a.active + 0.05);
    return names();
  };

  it('every swung skill is heard as it lands', () => {
    expect(swung.length).toBeGreaterThan(20);
    for (const a of swung) expect(soundsOf(a).length, a.id).toBeGreaterThan(0);
  });

  it('Knell rings like a bell, Felling Cut shakes the ground, a counter clangs', () => {
    expect(soundsOf(SKILL_ATTACKS.knell)).toContain('skillBell');
    expect(soundsOf(SKILL_ATTACKS.felling_cut)).toContain('skillQuake');
    const counter = Object.keys(SKILLS).find((id) => skillLook(id)?.traits.includes('counter'));
    expect(counter).toBeDefined();
    expect(soundsOf(SKILL_ATTACKS[counter as keyof typeof SKILL_ATTACKS])).toContain('skillParry');
  });

  it('a guard broken cracks loudly, and a finisher’s kill shines', () => {
    const { fx, at, heard } = rig();
    const plain = swung.find((a) => !skillLook(a.id)!.traits.includes('armour'))!;
    skillHit(fx, plain, at, { guardBroken: true });
    expect(heard.at(-1)).toEqual({ name: 'skillBreak', volume: 1 });
    const finisher = swung.find((a) => skillLook(a.id)!.traits.includes('finisher'))!;
    skillHit(fx, finisher, at, { killed: true });
    expect(heard.map((h) => h.name)).toContain('skillShine');
  });
});

describe('bows and staffs', () => {
  it('an arrow twangs away and thunks home; the Fireball roars away and explodes', () => {
    const { fx, at, names } = rig();
    const shots = new Projectiles(new THREE.Scene(), fx);
    const target = new THREE.Vector3(at.x, at.y + 1.2, at.z + 6);
    let arrived = 0;
    const fly = (): void => {
      for (let f = 0; f < 180 && !arrived; f++) {
        shots.update(1 / 60);
        fx.update(1 / 60);
      }
    };
    shots.launch('arrow', new THREE.Vector3(at.x, at.y + 1.3, at.z), new THREE.Vector3(0, 0, 1), 30, 18, () => target, () => arrived++, '#ffffff');
    // The arrow's own loose: the twang and its whistle (14 Dec 2026).
    expect(names()).toEqual(['arrowLoose']);
    fly();
    expect(arrived).toBe(1);
    expect(names()).toContain('arrowHit');
    arrived = 0;
    shots.launch('bolt', new THREE.Vector3(at.x, at.y + 1.3, at.z), new THREE.Vector3(0, 0, 1), 14, 18, () => target, () => arrived++, '#c9a2ff', 'fireball');
    expect(names().at(-1)).toBe('fireWhoosh');
    fly();
    expect(arrived).toBe(1);
    expect(names()).toContain('explosion');
  });
});

describe('enemies', () => {
  const types = { ...ENEMIES, sow: SOW, pig: PIG } as Record<string, EnemyArchetype>;
  const foe = (type: string, at: THREE.Vector3): Foe => ({ id: `t-${type}`, type, position: at, yaw: 0.4, scale: types[type].scale, center: null, elite: types[type].kind === 'elite' });

  it('every blow of every enemy is heard; one on the ground lands in its element, and a heavy one rumbles', () => {
    for (const [type, d] of Object.entries(types))
      for (const a of d.deathBurst ? [...d.attacks, d.deathBurst] : d.attacks) {
        const { fx, at, names } = rig();
        enemyAttackFx(fx, foe(type, at), a);
        run(fx, a.active + 0.3);
        const heard = names();
        expect(heard.length, `${type} ${a.id}`).toBeGreaterThan(0);
        if (attackLook(a, type) === 'ground') {
          expect(heard, `${type} ${a.id}`).toContain(PALETTES[ENEMY_ELEMENT[type]].burst);
          if (a.heavy) expect(heard, `${type} ${a.id}`).toContain('skillQuake');
        }
      }
  });

  it('a thrown or cast attack is heard as it is let go: a spell as a staff’s bolt (fire as a whoosh), a thrown thing as a swing', () => {
    const kinds = new Set<string>();
    for (const [type, d] of Object.entries(types))
      for (const a of d.attacks) {
        if (!a.projectile) continue;
        const { fx, at, names } = rig();
        enemyAttackFx(fx, foe(type, at), a);
        const spell = a.projectile.kind === 'spell';
        const want: Sfx = spell ? (ENEMY_ELEMENT[type] === 'fire' ? 'fireWhoosh' : 'castRelease') : a.heavy ? 'swingHeavy' : 'swing';
        expect(names(), `${type} ${a.id}`).toEqual([want]);
        kinds.add(a.projectile.kind);
      }
    // Both kinds are among the enemies (docs/ranged-enemies.md), so both were heard.
    expect([...kinds].sort()).toEqual(['shot', 'spell']);
  });

  it('each falls with a last sound of its element', () => {
    for (const type of Object.keys(types)) {
      const { fx, at, names } = rig();
      enemyDeathFx(fx, foe(type, at));
      expect(names(), type).toEqual([PALETTES[ENEMY_ELEMENT[type]].burst]);
    }
  });
});

describe('long wind-ups', () => {
  it('a fire skill’s gathering flames and a long skill’s charge are heard once, as they start', () => {
    const { fx, at, names } = rig();
    const cfx = new CombatFx(fx);
    const group = new THREE.Group();
    group.position.copy(at);
    const tip = new THREE.Object3D();
    tip.position.set(0, 1, 0);
    group.add(tip);
    const sword = { group, tip } as unknown as SwordVisual;
    const swinger = (attack: AttackDefinition, phase: string, k: number): Swinger => ({ key: 'me', sword, attack, phase, k, imbued: false, at, windup: 0.25 });
    for (let i = 0; i < 30; i++) cfx.step(1 / 60, swinger(SKILL_ATTACKS.fireball, 'windup', i / 30));
    cfx.step(1 / 60, swinger(SKILL_ATTACKS.fireball, 'active', 0));
    expect(names().filter((n) => n === 'fireGather')).toHaveLength(1);
    const felling = SKILL_ATTACKS.felling_cut;
    expect(felling.windup).toBeGreaterThanOrEqual(0.5);
    for (let i = 0; i < 30; i++) cfx.step(1 / 60, swinger(felling, 'windup', i / 30));
    expect(names().filter((n) => n === 'skillCharge')).toHaveLength(1);
  });
});
