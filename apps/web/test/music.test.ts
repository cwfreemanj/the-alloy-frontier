/** Which music plays (apps/web/src/audio/music.ts): each area's own, battle music in a fight, boss music, and the fades between. */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ZONES } from '@alloy/world';
import {
  AREA_MUSIC,
  AREA_SETTLE,
  BATTLE_START,
  BOSS_LINGER,
  BOSS_RANGE,
  CALM_AFTER,
  FIGHT_FOLLOW,
  FADES,
  FIGHT_RANGE,
  HURT_RECENT,
  MUSIC_TRACKS,
  MusicDirector,
  fightAround,
  type AreaMusic,
  type MusicArea,
  type MusicChoice,
  type MusicEnemy,
  type MusicSituation,
} from '../src/audio/music';
import { GameAudio } from '../src/audio/GameAudio';

const FRAME = 1 / 30;
const calm = (area: MusicArea = 'village'): MusicSituation => ({ area, fighting: false, boss: false, sinceHurt: 99 });

/** Runs the director for `seconds` in one situation (sinceHurt counts up from the given value); returns the last choice. */
function run(d: MusicDirector, seconds: number, s: MusicSituation): MusicChoice {
  let out = d.update(FRAME, s);
  let hurt = s.sinceHurt;
  for (let t = FRAME; t < seconds - 1e-9; t += FRAME) {
    hurt += FRAME;
    out = d.update(FRAME, { ...s, sinceHurt: hurt });
  }
  return out;
}

/** Areas with tracks of their own, so a test can tell whose music is playing (a fight here uses another area's battle music). */
const DISTINCT: Record<MusicArea, AreaMusic> = {
  ...AREA_MUSIC,
  village: { calm: 'town', battle: 'combat', boss: 'boss' },
  trail: { calm: 'wilds', battle: 'boss', boss: 'combat' },
};

describe('music for each area', () => {
  it('every area of the world, and the Depths, has calm, battle and boss music, each a file the game ships', () => {
    for (const area of [...ZONES.map((z) => z.id), 'depths' as const]) {
      const m = AREA_MUSIC[area];
      expect(m, area).toBeDefined();
      for (const t of [m.calm, m.battle, m.boss]) expect(MUSIC_TRACKS[t], `${area}: ${t}`).toBeDefined();
    }
    for (const [id, t] of Object.entries(MUSIC_TRACKS)) {
      expect(existsSync(new URL(`../public/audio/music/${t.file}`, import.meta.url)), `${id}: ${t.file}`).toBe(true);
      expect(t.file, id).toMatch(/^[a-z0-9-]+\.mp3$/);
    }
    // The village keeps its own tune (the browser test checks for 'town' there).
    expect(AREA_MUSIC.village.calm).toBe('town');
    // Battle and boss music start from the top; calm music carries on where it left off.
    for (const m of Object.values(AREA_MUSIC)) {
      expect(MUSIC_TRACKS[m.battle].restart).toBe(true);
      expect(MUSIC_TRACKS[m.boss].restart).toBe(true);
      expect(MUSIC_TRACKS[m.calm].restart).toBe(false);
    }
  });

  it('each new path, and the Depths, sounds like itself: its own calm, battle and boss music, shared by its zones', () => {
    const paths: MusicArea[][] = [
      ['cinder_steps', 'slagfall_gorge', 'ember_caldera'],
      ['frostbit_pass', 'rimeglass_hollow', 'glacier_heart'],
      ['briar_gate', 'thornveil_deep', 'sunken_grove'],
      ['depths'],
    ];
    const firstSlice = (['village', 'trail', 'quarry', 'foundry'] as const).map((a) => AREA_MUSIC[a]);
    const used = new Set<string>(firstSlice.flatMap((m) => [m.calm, m.battle, m.boss]));
    for (const zones of paths) {
      const m = AREA_MUSIC[zones[0]];
      for (const z of zones) expect(AREA_MUSIC[z], z).toEqual(m);
      for (const t of [m.calm, m.battle, m.boss]) {
        expect(used.has(t), `${zones[0]}: ${t} is another area's`).toBe(false);
        used.add(t);
      }
    }
    // The first slice's areas each have calm music of their own.
    expect(new Set(firstSlice.map((m) => m.calm)).size).toBe(4);
    // Every track is used somewhere.
    for (const t of Object.keys(MUSIC_TRACKS)) expect(Object.values(AREA_MUSIC).some((m) => [m.calm, m.battle, m.boss].includes(t as never)), t).toBe(true);
  });

  it("starts with the area's calm music, and follows the player into a new area once they settle there", () => {
    const d = new MusicDirector();
    expect(d.update(FRAME, calm('village'))).toMatchObject({ track: 'town', mood: 'calm' });
    expect(run(d, AREA_SETTLE * 0.8, calm('trail')).track).toBe('town');
    const moved = run(d, AREA_SETTLE * 0.4, calm('trail'));
    expect(moved).toEqual({ track: 'wilds', mood: 'calm', fade: FADES.areaToArea });
    expect(d.state().area).toBe('trail');
  });

  it('a step over a border and back changes nothing', () => {
    const d = new MusicDirector();
    run(d, 2, calm('village'));
    for (let i = 0; i < 6; i++) {
      run(d, AREA_SETTLE * 0.6, calm('trail'));
      expect(run(d, 0.3, calm('village')).track).toBe('town');
    }
    expect(d.state().area).toBe('village');
  });

  it('the Foundry Depths are an area of their own', () => {
    const d = new MusicDirector({ ...DISTINCT, depths: { calm: 'boss', battle: 'combat', boss: 'boss' } });
    run(d, 2, calm('foundry'));
    expect(run(d, AREA_SETTLE + 0.1, calm('depths'))).toMatchObject({ track: 'boss', mood: 'calm' });
  });
});

describe('battle music', () => {
  it('takes over once an enemy has stayed engaged a moment, with a quick fade', () => {
    const d = new MusicDirector();
    run(d, 3, calm());
    // Skirting a patrol that turns for a moment doesn't flick the music.
    expect(run(d, BATTLE_START * 0.5, { ...calm(), fighting: true })).toMatchObject({ track: 'town', mood: 'calm' });
    expect(run(d, 0.5, calm()).mood).toBe('calm');
    expect(run(d, BATTLE_START + 0.1, { ...calm(), fighting: true })).toEqual({ track: 'combat', mood: 'battle', fade: FADES.intoFight });
  });

  it('a hit on the player starts it at once', () => {
    const d = new MusicDirector();
    run(d, 3, calm());
    expect(d.update(FRAME, { ...calm(), sinceHurt: 0.05 })).toMatchObject({ track: 'combat', mood: 'battle' });
  });

  it("eases back to the area's music after a calm spell, slowly", () => {
    const d = new MusicDirector();
    run(d, 3, calm());
    run(d, 5, { ...calm(), fighting: true });
    // The last enemy falls: battle music holds through the calm spell, then the area's music returns.
    expect(run(d, CALM_AFTER - 0.2, calm()).mood).toBe('battle');
    expect(run(d, 0.4, calm())).toEqual({ track: 'town', mood: 'calm', fade: FADES.backToCalm });
    expect(FADES.backToCalm).toBeGreaterThan(FADES.intoFight);
  });

  it('a fight that flares up again inside the calm spell keeps the battle music going', () => {
    const d = new MusicDirector();
    run(d, 3, calm());
    run(d, 2, { ...calm(), fighting: true });
    run(d, CALM_AFTER - 1, calm());
    // Already in battle: a new enemy joining needs no warm-up.
    expect(d.update(FRAME, { ...calm(), fighting: true }).mood).toBe('battle');
    expect(run(d, CALM_AFTER - 1, calm()).mood).toBe('battle');
  });

  it("being hit keeps it going a little after the hit, then the calm spell starts", () => {
    const d = new MusicDirector();
    run(d, 3, calm());
    run(d, HURT_RECENT, { ...calm(), sinceHurt: 0 });
    expect(run(d, CALM_AFTER - 0.2, calm()).mood).toBe('battle');
    expect(run(d, 0.4, calm()).mood).toBe('calm');
  });

  it('keeps the battle music of the area the fight began in, then settles into the new area', () => {
    const d = new MusicDirector(DISTINCT);
    run(d, 3, calm('village'));
    expect(run(d, 1, { ...calm('village'), fighting: true }).track).toBe('combat');
    // Running over the border mid-fight: same battle music.
    expect(run(d, 4, { ...calm('trail'), fighting: true }).track).toBe('combat');
    // The fight ends on the trail: the trail's calm music, not the village's.
    expect(run(d, CALM_AFTER + 0.2, calm('trail'))).toEqual({ track: 'wilds', mood: 'calm', fade: FADES.backToCalm });
    // The next fight there uses the trail's battle music.
    expect(run(d, 1, { ...calm('trail'), fighting: true }).track).toBe('boss');
  });

  it('a fight that carries on into another region takes on its battle music after a while, with a smooth crossfade', () => {
    const d = new MusicDirector(DISTINCT);
    run(d, 3, calm('village'));
    run(d, 1, { ...calm('village'), fighting: true });
    // Settled on the trail, the fight goes on: the village's battle music for a while...
    expect(run(d, AREA_SETTLE + FIGHT_FOLLOW - 1, { ...calm('trail'), fighting: true }).track).toBe('combat');
    // ...then the trail's.
    expect(run(d, 1.2, { ...calm('trail'), fighting: true })).toEqual({ track: 'boss', mood: 'battle', fade: FADES.areaToArea });
    // A boss's music stays its own wherever the fight goes.
    const b = new MusicDirector(DISTINCT);
    run(b, 3, calm('village'));
    run(b, 1, { ...calm('village'), boss: true });
    expect(run(b, AREA_SETTLE + FIGHT_FOLLOW + 2, { ...calm('trail'), boss: true }).track).toBe('boss');
  });

  it("doesn't trip over a bad frame time", () => {
    const d = new MusicDirector();
    run(d, 1, calm());
    for (const dt of [NaN, -1, Infinity]) expect(d.update(dt, calm()).track).toBe('town');
  });
});

describe('boss music', () => {
  it('cuts in as soon as a boss engages, even mid-battle', () => {
    const d = new MusicDirector();
    run(d, 3, calm('foundry'));
    expect(d.update(FRAME, { ...calm('foundry'), boss: true })).toEqual({ track: 'boss', mood: 'boss', fade: FADES.intoFight });
    const d2 = new MusicDirector();
    run(d2, 3, calm('foundry'));
    run(d2, 2, { ...calm('foundry'), fighting: true });
    expect(d2.update(FRAME, { ...calm('foundry'), fighting: true, boss: true })).toMatchObject({ track: 'boss', mood: 'boss' });
  });

  it("a beaten boss's music lingers, then the calm returns (no battle music in between)", () => {
    const d = new MusicDirector();
    run(d, 3, calm('foundry'));
    // The boss's last blow landed just before it fell.
    run(d, 10, { ...calm('foundry'), boss: true, sinceHurt: 0 });
    expect(run(d, BOSS_LINGER - 0.2, { ...calm('foundry'), sinceHurt: 0.1 }).mood).toBe('boss');
    expect(run(d, 0.4, calm('foundry'))).toEqual({ track: 'foundry', mood: 'calm', fade: FADES.backToCalm });
  });

  it('gives way to battle music while others still fight, then to the calm', () => {
    const d = new MusicDirector();
    run(d, 3, calm('foundry'));
    run(d, 10, { ...calm('foundry'), fighting: true, boss: true });
    expect(run(d, BOSS_LINGER + 0.2, { ...calm('foundry'), fighting: true })).toEqual({ track: 'combat', mood: 'battle', fade: FADES.bossToBattle });
    expect(run(d, CALM_AFTER + 0.2, calm('foundry'))).toMatchObject({ track: 'foundry', mood: 'calm' });
  });
});

describe('who counts as a fight', () => {
  const enemy = (kind: string, state: string, x: number, alive = true): MusicEnemy => ({ brain: { alive, state }, def: { kind }, pos2: { x, z: 0 } });
  const at = { x: 0, z: 0 };

  it('an alerted or fighting enemy nearby', () => {
    for (const state of ['alert', 'chase', 'guard', 'telegraph', 'attack', 'recover', 'stagger'])
      expect(fightAround([enemy('melee', state, 10)], at), state).toEqual({ fighting: true, boss: false });
    expect(fightAround([enemy('construct', 'chase', FIGHT_RANGE - 1)], at).fighting).toBe(true);
  });

  it('not one at peace, dead, far off, or a training dummy', () => {
    for (const state of ['idle', 'patrol', 'return', 'dead']) expect(fightAround([enemy('melee', state, 5)], at).fighting, state).toBe(false);
    expect(fightAround([enemy('melee', 'chase', 5, false)], at).fighting).toBe(false);
    expect(fightAround([enemy('melee', 'chase', FIGHT_RANGE + 1)], at).fighting).toBe(false);
    expect(fightAround([enemy('dummy', 'stagger', 2)], at).fighting).toBe(false);
  });

  it('a boss from further away, and on its own count', () => {
    expect(fightAround([enemy('elite', 'chase', BOSS_RANGE - 1)], at)).toEqual({ fighting: false, boss: true });
    expect(fightAround([enemy('elite', 'chase', BOSS_RANGE + 1)], at).boss).toBe(false);
    expect(fightAround([enemy('elite', 'idle', 5)], at).boss).toBe(false);
    expect(fightAround([enemy('elite', 'attack', 30), enemy('melee', 'chase', 8)], at)).toEqual({ fighting: true, boss: true });
  });
});

describe('the player', () => {
  it('stays silent until the first click or key (never, with ?noaudio), but remembers the music it was asked for', () => {
    const a = new GameAudio();
    a.music('town', FADES.areaToArea);
    expect(a.debug()).toMatchObject({ unlocked: false, track: null, playing: false });
    a.setVolumes(0, 0.5);
    a.music('combat', FADES.intoFight);
    expect(a.debug().track).toBeNull();
  });
});
