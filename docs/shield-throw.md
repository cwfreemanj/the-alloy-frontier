# The Shield Throw

**Status:** built, 10 Dec 2026. Part C2 of Neal's combat pass (his play notes of 10 Dec: "If you have a shield, you can
throw the shield and have it bounce between two people and come back. You won't have a shield during that time").

## What it does

- **Key V,** with any one-handed weapon and a shield on the arm. It's greyed out on the HUD and the Skills screen without one.
- **The throw:**
  - The shield leaves the arm and spins to the enemy you're aiming at (a lock-on, else the one nearest the middle of the screen, else one straight ahead), up to 14 m away.
  - It strikes, bounces to the nearest other enemy within 8 m, strikes again, and comes back to the hand.
  - With nothing aimed at, it flies out and back.
- **Until it's back, there's no shield:** blocking does nothing, and the worn shield is off the arm.
- **Numbers** (`ATTACKS.shield_throw` in `packages/game-rules/src/combat.ts`): ×1.6 damage and ×2.6 stagger a strike, 4 stamina, 12 s to come round again.

## How it's built

- **The rules:**
  - `ATTACKS.shield_throw` has `thrown` (its flight speed) and a chain `spread` of 2 within 8 m.
  - `PlayerCombat.request` makes it only when the context grants it, as it does skills and awakened abilities.
- **The server:**
  - `playerHit` refuses it without a whole shield on the arm (`holdsShield`).
  - Its two strikes are one use: the second must be near the first and can't be the same enemy (`spreadAllows`, as for any chain).
  - It isn't a shot, so there's no bow or staff, pace or line check. The 12 s wait is its limit.
- **The browser:**
  - `game/ShieldThrow.ts` flies it: a copy of the worn shield, found by its name (`WORN_SHIELD`, set in `Gear.ts`), or a plain round one on the simple figures.
  - `Game.ts` grants it with a shield on the arm (not while it's flying), throws it at the attack's active moment, and holds off blocking while it's away.
  - Its animation borrows the backhand swing (`animSets.ts`).

## Not done

- **Other players** don't see the shield fly; they see the throw's swing.
- **Its own animation:** a throw, for the creative director.
- **Duels:** the Shield Throw is checked there like any attack, but nothing more.
