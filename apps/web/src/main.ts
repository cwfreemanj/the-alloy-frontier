import './ui/styles.css';
import './ui/menus.css';
import './ui/stations.css';
import './ui/station-look.css';
import { Game, raiseStage } from './game/Game';
import { loadCharacters } from './entities/models/Characters';
import { loadCreatures } from './entities/models/Creatures';
import { keepLoaded, startKeeping } from './net/keep';
import { setTextSize } from './ui/textSize';

const bootStart = performance.now();
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ui = document.getElementById('ui-root') as HTMLElement;
const loading = document.getElementById('boot-loading');

async function boot(): Promise<void> {
  // The interface at the window's size from the first word on. The player's own text size comes with their settings (Game.ts).
  setTextSize('normal');
  // A copy of the game kept in this browser, so it can open while the world server sleeps (docs/waking.md).
  startKeeping();
  // Character models and animations (~9 MB since the 9 Dec 2026 enemies). If they can't load, the game falls back to its
  // procedural placeholder rigs rather than failing to start.
  if (loading) loading.textContent = 'Kindling the forge… loading characters';
  let failed = false;
  const asks = new URLSearchParams(location.search);
  const armourLab = asks.has('armorlab');
  const gearLab = asks.has('gearlab');
  let asked = () => {};
  const onTheirWay = new Promise<void>((done) => (asked = done));
  // With them, the enemies' own models (Creatures.ts, ~1.2 MB): any that fails keeps its block rig.
  const models = Promise.all([
    loadCharacters(
      (f) => {
        if (loading && !failed) loading.textContent = `Kindling the forge… loading characters ${Math.round(f * 100)}%`;
      },
      { asked },
    ).finally(asked),
    armourLab || gearLab ? Promise.resolve(true) : loadCreatures(),
  ]);
  // ?armorlab: the Armour Lab (workshop armour on the game's characters), instead of the game.
  if (armourLab) {
    await models;
    const { startArmourLab } = await import('./dev/ArmourLab');
    startArmourLab(canvas, ui);
    loading?.remove();
    return;
  }
  // ?gearlab: the Gear Lab (forge pieces as generated and with the game's finish), instead of the game.
  if (gearLab) {
    await models;
    const { startGearLab } = await import('./dev/GearLab');
    startGearLab(canvas, ui);
    loading?.remove();
    return;
  }
  try {
    // The world is raised while their files are on the way, and its shaders start building: the rest needs both.
    await onTheirWay;
    const stage = raiseStage(canvas);
    await models;
    if (loading) loading.textContent = 'Kindling the forge…';
    const game = new Game(canvas, ui, stage);
    game.perf.loadMs = performance.now() - bootStart;
    await game.ready;
    // Navigation timing: time from navigation start to the first interactive frame.
    requestAnimationFrame(() => {
      game.perf.loadMs = performance.now();
      loading?.remove();
      keepLoaded();
    });
  } catch (e) {
    failed = true; // the characters may still be arriving
    console.error(e);
    if (loading) loading.textContent = `Failed to start: ${(e as Error).message}. WebGL 2 is required.`;
  }
}

void boot();
