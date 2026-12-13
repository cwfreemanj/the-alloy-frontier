import './ui/styles.css';
import './ui/menus.css';
import './ui/stations.css';
import './ui/station-look.css';
import { Game } from './game/Game';
import { loadCharacters } from './entities/models/Characters';
import { loadCreatures } from './entities/models/Creatures';
import { keepLoaded, startKeeping } from './net/keep';

const bootStart = performance.now();
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ui = document.getElementById('ui-root') as HTMLElement;
const loading = document.getElementById('boot-loading');

async function boot(): Promise<void> {
  // A copy of the game kept in this browser, so it can open while the world server sleeps (docs/waking.md).
  startKeeping();
  // Character models and animations (~9 MB since the 9 Dec 2026 enemies). If they can't load, the game falls back to its
  // procedural placeholder rigs rather than failing to start.
  if (loading) loading.textContent = 'Kindling the forge… loading characters';
  const armourLab = new URLSearchParams(location.search).has('armorlab');
  // With them, the enemies' own models (Creatures.ts, ~1.2 MB): any that fails keeps its block rig.
  await Promise.all([
    loadCharacters((f) => {
      if (loading) loading.textContent = `Kindling the forge… loading characters ${Math.round(f * 100)}%`;
    }),
    armourLab ? Promise.resolve(true) : loadCreatures(),
  ]);
  // ?armorlab: the Armour Lab (workshop armour on the game's characters), instead of the game.
  if (armourLab) {
    const { startArmourLab } = await import('./dev/ArmourLab');
    startArmourLab(canvas, ui);
    loading?.remove();
    return;
  }
  try {
    const game = new Game(canvas, ui);
    game.perf.loadMs = performance.now() - bootStart;
    await game.ready;
    // Navigation timing: time from navigation start to the first interactive frame.
    requestAnimationFrame(() => {
      game.perf.loadMs = performance.now();
      loading?.remove();
      keepLoaded();
    });
  } catch (e) {
    console.error(e);
    if (loading) loading.textContent = `Failed to start: ${(e as Error).message}. WebGL 2 is required.`;
  }
}

void boot();
