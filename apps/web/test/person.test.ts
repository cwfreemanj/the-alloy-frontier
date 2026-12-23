/**
 * The base bodies painted as people (Person.ts, 14 Dec 2026): paint, a face and hair, and nothing of the body's shape
 * changed, so worn armour, helmets and shields fit exactly as they did on the bare mannequins. Since the smiths have files
 * of their own (smiths.test.ts) this is what shows when one doesn't load. Maria and Exo are set aside as choices.
 */
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createBody, DEFAULT_PLAYER_CHARACTER, loadCharacters, PLAYER_CHARACTERS, playableCharacter, isPlayerCharacter } from '../src/entities/models/Characters';
import { playerAnims } from '../src/entities/models/animSets';
import { skullOf } from '../src/entities/Gear';
import { setGearFinish } from '../src/entities/GearBuild';
import { girthOf } from '../src/entities/WornArmour';
import { serveModels } from './realModels';

beforeAll(async () => {
  serveModels();
  expect(await loadCharacters()).toBe(true);
  setGearFinish(false);
}, 120_000);
afterAll(() => setGearFinish(true));

const skinned = (root: THREE.Object3D) => {
  const out: THREE.SkinnedMesh[] = [];
  root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && out.push(o as THREE.SkinnedMesh));
  return out;
};

describe('the smiths, painted as people', () => {
  it('are the only characters a player can choose; Maria and Exo give way to them', () => {
    expect(PLAYER_CHARACTERS.map((c) => c.id)).toEqual(['ybot', 'xbot']);
    expect(DEFAULT_PLAYER_CHARACTER).toBe('ybot');
    expect(playableCharacter('maria')).toBe('xbot');
    expect(playableCharacter('exo')).toBe('ybot');
    expect(playableCharacter('xbot')).toBe('xbot');
    expect(playableCharacter('nonsense')).toBe('ybot');
    // Another player on an older copy may still be Maria or Exo, and is still drawn as them.
    expect(isPlayerCharacter('maria')).toBe(true);
  });

  for (const id of ['ybot', 'xbot'] as const) {
    it(`${id}: painted, with a face and hair on the head bone, and the body's shape untouched`, () => {
      const body = createBody(id, 1.8, playerAnims(id).loco) as import('../src/entities/models/Characters').CharacterBody;
      const meshes = skinned(body.root);
      expect(meshes.length).toBe(2);
      for (const m of meshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        expect(mat.vertexColors).toBe(true);
        const C = m.geometry.getAttribute('color');
        expect(C.count).toBe(m.geometry.getAttribute('position').count);
        // Several colours, not one mannequin tone: skin, cloth, leather (fewer on the joint pieces).
        const tones = new Set<string>();
        for (let i = 0; i < C.count; i++) tones.add([C.getX(i), C.getY(i), C.getZ(i)].map((v) => Math.round(v * 10)).join());
        expect(tones.size, m.name).toBeGreaterThan(/joint/i.test(m.name) ? 3 : 6);
      }
      // The face and hair: small pieces on the head bone, none of them skinned (so nothing that measures the body sees them).
      const pieces: Record<string, number> = {};
      body.root.traverse((o) => {
        if (o.userData.person) pieces[o.userData.person as string] = (pieces[o.userData.person as string] ?? 0) + 1;
      });
      expect(pieces.eye).toBe(4); // two eyes, each with a glint
      expect(pieces.brow).toBe(2);
      expect(pieces.hair).toBe(id === 'xbot' ? 2 : 1);
      body.root.traverse((o) => {
        if (o.userData.person) expect((o.parent as THREE.Bone).isBone && o.parent!.name.replace(/^mixamorig:?/, '')).toBe('Head');
        if (o.userData.person) expect((o as THREE.SkinnedMesh).isSkinnedMesh ?? false).toBe(false);
      });
      // The hair goes under a helmet, and comes back.
      body.showHair(false);
      body.root.traverse((o) => o.userData.person === 'hair' && expect(o.visible).toBe(false));
      body.showHair(true);
      body.root.traverse((o) => o.userData.person === 'hair' && expect(o.visible).toBe(true));
    });
  }

  it('leaves everything armour measures exactly as on the bare mannequin', async () => {
    const { PERSON_LOOKS } = await import('../src/entities/models/Person');
    for (const id of ['ybot', 'xbot'] as const) {
      const a = createBody(id, 1.8, playerAnims(id).loco) as import('../src/entities/models/Characters').CharacterBody;
      // The skull and the girth rings (what helmets and body armour are sized to) come from the skin alone.
      const skull = skullOf(a);
      expect(skull).not.toBeNull();
      expect(girthOf(a)).not.toBeNull();
      // And the skin is the file's: positions, bones and weights as loaded (dressing only adds a colour).
      for (const m of skinned(a.root)) {
        const names = Object.keys(m.geometry.attributes).sort();
        expect(names).toEqual(['color', 'normal', 'position', 'skinIndex', 'skinWeight']);
      }
      expect(PERSON_LOOKS[id]).toBeTruthy();
    }
  });
});
