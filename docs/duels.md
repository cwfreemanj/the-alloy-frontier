# Duels

Roadmap section 7. Two signed-in players agree to fight. Nothing is lost and nothing is dropped. The server keeps
each duellist's duel health and decides every blow, as it does for hits on enemies.

## Starting one

- **Challenge:** stand within 15 m of the other player. Then type `/duel Name`, or free the mouse (Alt), click them
  and choose **Duel**. The people list has the same button.
- **Accept:** they press **Y**, or click **Duel** on the question. **N** declines. A challenge stands for 30 seconds.
- **Who can duel:** both must be signed in and in the open world, not the Depths. Neither can already be in a duel.
  A player who ignores you takes no challenges from you.

## The fight

- **The countdown:** "3, 2, 1, Fight!" No blow lands before it ends.
- **The ring:** a band on the ground, 14 m around the point between the two duellists. Step out and it turns red,
  with a warning and the seconds left. After 3 seconds outside, you lose the duel.
- **The bar** at the top of the screen shows both duellists' duel health and the clock.
- **Duel health** is the character's maximum health, kept separately. Real health doesn't change.
- **Blows** are your usual attacks: swings, and shots from a bow or staff aimed at your opponent. Nothing changes
  for enemies: they still fight, and a duellist knocked down by one loses the duel.

## How the server decides a blow

A blow at your opponent goes through the same checks as a hit on an enemy:
- how often you hit;
- your reach (with the slack for latency);
- the weapon in hand (a bow's shot needs a bow);
- a shot's line of sight and pace;
- cooldowns.

Then the duel checks:
- it's your own opponent;
- the countdown is over;
- the blow isn't faster than your weapon can swing.

**Damage** is the server's own:
- your weapon and mastery, from its copy of your character, against the defender's attributes;
- then the defender's armour;
- then half of that (`DUEL_LIMITS.damageScale`), because players have far less health than most enemies.

The browser only says which attack it made, never how hard.

**The defender:**
- **Rolling** (a dodge): the blow misses.
- **Blocking while facing the blow:** they take a fifth of it. A guard-breaking attack (Guardbreaker) takes 60%
  instead and breaks the guard.
- **Blocking with your back to the blow:** no protection.
- A heavy blow that isn't blocked staggers the defender, as an enemy's does.

## How it ends

| Ending | The result |
|---|---|
| Duel health reaches 0 | "Ada beat Bea in a duel." |
| `/yield` | "Bea yielded to Ada." |
| 3 seconds out of the ring | "Bea left the ring: Ada wins the duel." |
| Leaving the world, or going down into the Depths | "Bea left: Ada wins the duel." |
| Knocked down by something else | "Bea was knocked down: Ada wins the duel." |
| Three minutes pass | Whoever has more of their health left wins, or it's a draw. |

Both duellists see the result at the top of the screen. Players within 30 m see the line in chat.

**Nothing changes hands:** no coins, items or materials, and no death is counted.

## Code

- **Rules and messages:** `packages/protocol/src/duel.ts` (`DUEL_LIMITS`, and the `duel`, `duelRequest` and
  `duelHit` messages). These are additive, so `WORLD_PROTOCOL` is unchanged and older clients ignore them.
- **Server:** `apps/server/src/duels.ts`. Blows reach it through `WorldRoom.duelHit`, after `attackAllowed`, the
  check that enemy hits use too.
- **Browser:**
  - `apps/web/src/ui/Duel.ts`: the question, the bar, `/duel` and `/yield`;
  - `apps/web/src/game/DuelPlay.ts`: swings, shots and showing blows;
  - `apps/web/src/fx/duelRing.ts`: the ring on the ground.
- **Tests:** `apps/server/test/duels.test.ts`, and the duel test in `tests/e2e/accounts.spec.ts`.

## Not built yet

- Locking on to your opponent (lock-on is for enemies).
- A record of wins and losses.
- Watching a duel's health bars as an onlooker. Onlookers see the fight and the result line.
