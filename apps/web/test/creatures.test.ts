/**
 * Enemies with models of their own (11 Dec 2026, Creatures.ts): each is a real enemy type, its file ships and is small,
 * its clips are in the file, its source and licence are written down, and a clip's part keeps the enemy in place.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { ENEMIES } from '@alloy/game-rules';
import { AMBIENT, CREATURES, partOf } from '../src/entities/models/Creatures';

const DIR = resolve(__dirname, '../public/models/creatures');
const ROOT = resolve(__dirname, '../../..');

/** A GLB's JSON chunk. */
function gltfJson(file: string): { animations?: Array<{ name: string }>; meshes: unknown[] } {
  const b = readFileSync(resolve(DIR, file));
  const n = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + n).toString('utf8'));
}

describe('creature models', () => {
  it('belong to real enemies, ship small, and have the clips they name', () => {
    const defs = ENEMIES as Record<string, unknown>;
    for (const [type, spec] of Object.entries(CREATURES)) {
      // (Ambient creatures, the riverbank crabs, aren't enemies.)
      if (!AMBIENT.has(type)) expect(defs[type], type).toBeTruthy();
      // Memory: each model well under a megabyte on disk (they were 3 to 37 MB as downloaded).
      expect(statSync(resolve(DIR, spec.file)).size, spec.file).toBeLessThan(700 * 1024);
      const names = new Set((gltfJson(spec.file).animations ?? []).map((a) => a.name));
      for (const part of [spec.idle, spec.move, spec.attack, spec.guard, spec.stagger, spec.death, ...Object.values(spec.attacks ?? {})]) if (part) expect(names.has(part.clip), `${type}: ${part.clip}`).toBe(true);
    }
  });

  it("give the Quarry Sentinel a clip for each of its attacks (its model came without any)", () => {
    const names = new Set((gltfJson(CREATURES.sentinel.file).animations ?? []).map((a) => a.name));
    for (const n of ['Idle', 'Walk', 'Jab', 'Quake', 'Guard', 'Stagger', 'Death']) expect(names.has(n), n).toBe(true);
    const sentinel = (ENEMIES as Record<string, { attacks: Array<{ id: string }> }>).sentinel;
    for (const a of sentinel.attacks) expect(CREATURES.sentinel.attacks?.[a.id], a.id).toBeTruthy();
  });

  it('are written down with their source and licence, and credited', () => {
    const provenance = readFileSync(resolve(ROOT, 'ASSET_PROVENANCE.md'), 'utf8');
    const credits = readFileSync(resolve(ROOT, 'CREDITS.md'), 'utf8');
    for (const spec of Object.values(CREATURES)) expect(provenance, spec.file).toContain(`models/creatures/${spec.file}`);
    for (const author of ['Toni García Vilche', 'DJMaesen', 'LasquetiSpice', 'BlakkMato', 'DM-913']) expect(credits).toContain(author);
  });

  it("cuts a part of a clip, and keeps the travelling bone's place across the ground", () => {
    const pos = new THREE.VectorKeyframeTrack('Position_01.position', [0, 1, 2, 3], [0, 0, 0, 0, 0.1, 1, 0, 0, 2, 0, 0, 3]);
    const rot = new THREE.NumberKeyframeTrack('Hips.foo', [0, 1, 2, 3], [0, 1, 2, 3]);
    const clip = partOf(new THREE.AnimationClip('walk', 3, [pos, rot]), { clip: 'walk', from: 1, to: 3 }, 'Position_01');
    expect(clip.duration).toBe(2);
    const p = clip.tracks.find((t) => t.name === 'Position_01.position')!;
    expect(Array.from(p.times)).toEqual([0, 1, 2]);
    // x and z held where the part starts; its height (bob) still moves.
    expect(Array.from(p.values).map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0.1, 1, 0, 0, 1, 0, 0, 1]);
    expect(Array.from(clip.tracks.find((t) => t.name === 'Hips.foo')!.values)).toEqual([1, 2, 3]);
  });

  it('keeps a Z-up rig in place too: its travel is along its own y, and z is its height', () => {
    // The Ember Minotaur's root walks along y (18 Dec 2026: held only in x and z, it flew across the ground).
    const pos = new THREE.VectorKeyframeTrack('Position_01.position', [0, 1, 2], [0, 3, 2.5, 0, 1.5, 2.6, 0, 0, 2.5]);
    const clip = partOf(new THREE.AnimationClip('walk', 2, [pos]), { clip: 'walk' }, 'Position_01', [0, 1]);
    expect(Array.from(clip.tracks[0].values).map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 3, 2.5, 0, 3, 2.6, 0, 3, 2.5]);
    expect(CREATURES.clinker.travelAxes).toEqual([0, 1]);
  });

  it("cuts the Ember Minotaur's walk on one whole stride, and each blow where it lands", () => {
    const m = CREATURES.clinker;
    expect([m.move?.from, m.move?.to]).toEqual([0, 1.3]);
    // Each attack's blow lands 45% in (where the strike begins): the swipe crosses ~3.24 s, the slam lands ~4.66 s.
    const at45 = (p?: { from?: number; to?: number }) => (p?.from ?? 0) + 0.45 * ((p?.to ?? 0) - (p?.from ?? 0));
    expect(at45(m.attacks?.bash)).toBeCloseTo(3.24, 1);
    expect(at45(m.attacks?.slagfall)).toBeCloseTo(4.66, 1);
    expect(m.guard).toBeTruthy();
  });
});
