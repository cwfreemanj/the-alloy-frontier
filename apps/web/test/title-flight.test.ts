import { expect, it } from 'vitest';
import { PATH, terrainHeight } from '@alloy/world';
import { buildGameColliders } from '@alloy/frontier';
import { TITLE_PATH, TITLE_TOUR, liftProfile, smoothTrail, titleTourShot, flightLength, type Trail } from '../src/game/titleCamera';
/**
 * The title's flight over the trail is smooth (14 Dec 2026, the creative director: "veryyyy choppy when it flies over
 * the gate of Emberhold onto the path"): no jumps in height or aim over the gate and walls, still clear of them, and
 * no jolts at the path's corners.
 */
it('flies the title tour smoothly over the gate and round the corners, clear of what stands by the trail', () => {
  const col = buildGameColliders();
  const within = (c: any, x: number, z: number, pad: number) => { if (c.type === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + pad; if (c.type === 'box') return x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad; const ox = x - c.x, oz = z - c.z; return Math.abs(c.cos * ox - c.sin * oz) < c.hw + pad && Math.abs(c.sin * ox + c.cos * oz) < c.hd + pad; };
  const ts = { flyGround: (x: number, z: number) => { const g = terrainHeight(x, z); let h = g; for (const c of col.near(x, z, 3) as any[]) { if (c.type === 'circle' && c.r < 1) continue; if (!within(c, x, z, 3)) continue; if (c.top > h && c.top < g + 30 && (c.bottom === undefined || c.bottom < g + 6)) h = c.top; } return h; } };
  const TRAIL: Trail = smoothTrail(PATH);
  const t0 = performance.now();
  const lift = liftProfile(TRAIL, terrainHeight, ts.flyGround);
  expect(performance.now() - t0).toBeLessThan(200);
  const first = TITLE_PATH.crane + TITLE_TOUR.hover;
  const fly = flightLength(TRAIL);
  for (const L of [lift]) {
    let hz = 0, lz = 0, clear = 99, worst = 0, worstLook = 0, at = 0, prev: number[] = [], prev2: number[] = [];
    for (let f = 0; f < fly * 60; f++) {
      const t = first + f / 60;
      const { shot } = titleTourShot(t, terrainHeight, TRAIL, TITLE_PATH, TITLE_TOUR, false, ts.flyGround, L);
      const cur = [shot.pos.y, shot.look.y, shot.pos.x, shot.pos.z, shot.look.x, shot.look.z];
      clear = Math.min(clear, shot.pos.y - ts.flyGround(shot.pos.x, shot.pos.z));
      if (prev2.length) { const a = Math.abs(cur[0] - 2 * prev[0] + prev2[0]); const b = Math.abs(cur[1] - 2 * prev[1] + prev2[1]); if (a > worst) ((worst = a), (at = t)); worstLook = Math.max(worstLook, b); hz = Math.max(hz, Math.hypot(cur[2] - 2 * prev[2] + prev2[2], cur[3] - 2 * prev[3] + prev2[3])); lz = Math.max(lz, Math.hypot(cur[4] - 2 * prev[4] + prev2[4], cur[5] - 2 * prev[5] + prev2[5])); }
      prev2 = prev; prev = cur;
    }
    // Per 60 fps frame, change in each frame's step (m): before, the gate was a 2.2 m jump and each corner 0.2 m.
    expect(worst).toBeLessThan(0.01);
    expect(worstLook).toBeLessThan(0.01);
    expect(hz).toBeLessThan(0.04);
    expect(lz).toBeLessThan(0.04);
    expect(clear).toBeGreaterThanOrEqual(TITLE_PATH.clearance);
    void at;
  }
});
