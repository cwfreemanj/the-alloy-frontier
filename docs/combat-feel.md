# Combat feel

Roadmap section 7. This page covers how a hit feels and how enemies warn of their attacks. Nothing here changes
damage, or what the server decides.

## Hit-stop and camera shake

When a hit lands, the game runs at a crawl for a moment (hit-stop) and the camera shakes. Both come from
`apps/web/src/fx/hitFeel.ts`, so they can be tuned in one place. The tests are in `apps/web/test/hit-feel.test.ts`.

**Your hits** start from the weapon's weight:

| Weapon | Weight |
|---|---|
| Unarmed | 0.6 |
| Bow | 0.6 |
| Dagger | 0.65 |
| Staff | 0.7 |
| Short sword | 0.85 |
| Longsword | 1 |
| Axe | 1.1 |
| Mace | 1.2 |
| Greatsword | 1.45 |

Hit-stop is 0.045 s × weight. Each of these makes it longer:
- a heavy attack;
- a critical hit;
- a stagger;
- a kill: at least 0.1 s, so the blow that ends a fight lingers.

These make it shorter and softer:
- a guarded hit (a dull clank);
- a shot from a bow or staff, which lands far from the camera.

Hit-stop never lasts more than 0.14 s, because a longer freeze reads as a stutter. Shake follows the same pattern.

Online, the freeze plays the moment your hit lands. When the server's answer arrives, a critical hit or a kill adds
a small jolt.

**Enemy hits on you:**
- **Dodged:** nothing.
- **Blocked:** a soft shake. A heavy attack also gets a short freeze.
- **Not blocked:** a stronger shake. A heavy attack also freezes a moment, so it reads as heavy.
- **A broken guard or a killing blow:** the most of both.

**The shake** moves across and up the view, not along the world's axes, with a slight roll. It's a smooth wobble
rather than a new random offset every frame: that buzzed at high frame rates and stuttered at low ones.
"Reduce camera shake" in the settings keeps a quarter of it.

## Attack markers

Before an enemy attacks, the ground shows where the attack will land, and the fill grows as it winds up.
- **Light attacks:** amber, with a soft edge. Usually blockable.
- **Heavy attacks:** red, with a thicker bright edge that pulses faster as the blow nears (about 2 beats a second
  at the start, 7 at the end). These are the ones to dodge.
- Heavy attacks also keep the yellow marker over the enemy's head.

## Not built yet (roadmap section 7)

- Two new enemy types per frontier path.
- Duels between players: both agree, no loot, and the server decides the hits.
