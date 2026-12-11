# Elements: what a player's fire, ice, thunder, earth and wind do

**Status:** built, 10 Dec 2026. Part B of Neal's combat pass (his play notes of 10 Dec): the base for the bow's elemental
arrows and the staff's spells (part C). For now, only Slow Match carries an element (fire).

## What each does

An attack carries at most one element, and only a blow that lands does anything: one the enemy guards against, or one that
kills, leaves nothing behind.

| Element | On the enemy | Numbers (`ELEMENT` in `packages/game-rules/src/elements.ts`) |
|---|---|---|
| Fire | Burns: the blow's damage again, times 0.4, over 3 s. A fresh burn restarts the clock and keeps the hotter of the two. A burn can kill. | `fire.seconds` 3, `fire.share` 0.4 |
| Ice | Chills for 3 s, with the Moulin's own chill ([awakenings.md](awakenings.md)): its wind-up, strike and recovery take 40% longer and it walks 30% slower. Half as long on an elite or a boss. A new chill keeps the longer, never adds. While it lasts, Débâcle can shatter it | `ice.seconds` 3; `CHILL` in enemy.ts |
| Thunder | Shocks: stunned for half a second (a short stagger), then not again for 2.5 s | `thunder.stun` 0.5, `thunder.immunity` 2.5 |
| Earth | Its own blow's stagger does the work; nothing stays on the enemy | (none) |
| Wind | Knocks it 3 m away from whoever struck, at 12 m/s, stopping at walls and rocks. An elite goes half as far | `wind.distance` 3, `wind.speed` 12, `wind.eliteShare` 0.5 |

**The training post** shows burns and shocks, but never dies of a burn, isn't stunned, isn't pushed and isn't chilled.

## How it's built

- **The rules** (`packages/game-rules`):
  - `AttackDefinition.element` (combat.ts) puts an element on an attack.
  - The enemy brain (enemy.ts) holds what's on it: `burn` and `burnDps`, `shock` and `shockImmunity`, and `push`. Ice uses the Moulin's `chill()` and `chilledFor`.
  - `applyElement` sets them. `update` burns first, then runs the state machine; a chill slows its clock (`clockStep`) and its feet (`CHILL.moveMult`).
  - A death by burning sets `burnedOut` for that step only.
- **Movement** (`packages/world/src/enemySim.ts`): `pushStep` moves a knock-back through the same collision as walking, in pieces no longer than half the enemy's radius, so a fast push can't pass through a thin wall.
- **The server** (`apps/server/src/worldRoom.ts`):
  - It applies an element from its own attack table on a hit it accepts. The browser's word counts for nothing here.
  - After each enemy step, a death by burning is credited like any kill, to everyone who hit it lately, and their party.
  - Each enemy update carries `fx`: "b" burning, "s" shocked. A chill goes as the Moulin's `cd.ch` (the seconds left). Both are additive fields; older browsers ignore them, and the protocol version is unchanged.
- **The browser:**
  - `Enemy.applyNet` takes `fx` and `cd`.
  - `fx/statusEffects.ts` draws what's on an enemy: embers and smoke, or crackling arcs. A chill is the Moulin's pale-blue rime.
  - A chilled enemy's animation slows with it.
  - Offline, and at the training post, `Game.landHit` applies elements as the server would.

## For the creative director

- The colours are `STATUS_LOOK` in `apps/web/src/fx/statusEffects.ts`, and the amounts `STATUS_RATE`.
- The numbers are `ELEMENT` in `elements.ts`.

## Not done

- **Part C:** the skills that carry the other elements (the bow's elemental arrows, the staff's spells), with their own shots, areas and chains.
- **No resistances:** an enemy made of fire burns like any other. That could come later, with each enemy's element.
