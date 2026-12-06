# Dropping things and looking at other players

The playtest of 3 Dec 2026 asked for three social things: look at a player and press E to see them; fix the trade box
staying up; and drop any item so it shows on the ground.

## Looking at another player

- **How:** look straight at a player within 8 m (the middle of the view, waist to head, within about 9°), and the
  prompt says *E View Name*. E opens their box (`ui/InspectPanel.ts`; the pick is `lookedAtPlayer` in
  `game/playerPick.ts`).
- **The box:** their figure in a small 3D view (front on, drag to turn) wearing and holding what they show; their health;
  every worn piece pictured with its slot, rarity, rating and damage or defense; their stats (health, stamina, defense,
  weapon damage, gear rating, attributes, Smithing, Crafting and Alchemy); and the same buttons as the people list
  (whisper, add friend, invite to party or guild, trade).
- **Where the details come from:** the client sends `{ t: 'inspect', id }`; the world server answers
  `{ t: 'inspect', id, view }` from the character it owns (`inspectView` in `packages/session/src/inspect.ts`). A
  guest's things live in their browser, so for a guest the answer is `view: null` and the box shows what their avatar
  shows (weapon, shield, helmet, armour). Offline there's no one to look at.

## The trade box

The window now always closes when the trade ends, whichever side ended it: the server's "trade over" closes it even if
another screen was opened meanwhile, and Cancel or ✕ closes it at once instead of waiting for the server's answer.

## Dropping things

- **What:** any item that isn't worn (and not the last working tool of a kind: the same rules as discarding), or some
  of a material (the worst lots first). Inventory: the item's **Drop** button, and an amount and **Drop** on each
  material.
- **Where it goes:** a step ahead of the player, drawn from its own model (an item's forge look, a material's
  specimen) with a ring in its rarity's colour, turning slowly (`game/GroundItems.ts`). Walk up to it and press E to
  pick it up.
- **Who keeps the ground (the authority):**
  - Signed in: the world server (`Ground` in `packages/session/src/drops.ts`, held by `WorldRoom`). Everyone sees the
    drop (`{ t: 'drops', list }`, sent whenever it changes and on joining), and anyone signed in can pick it up.
  - A guest: their own browser, so only they see their drops; a guest can't pick up what signed-in players drop.
- **How long:** ten minutes (`DROP_LIFETIME_MS`), then it's gone, like discarding.
- **How much:** at most 20 things from one player (`MAX_DROPS_PER_PLAYER`) and 200 in all (`MAX_GROUND_DROPS`). Past
  either, nothing more can be dropped until something is picked up or goes; nobody's drop is ever pushed off by
  someone else's.
- **Saved before it shows:** on the world server a drop stays hidden, and can't be picked up, until the dropper's
  character has been saved without it. Otherwise someone could pick it up and be saved with it while a crash lost the
  dropper's save, and both would have it. If that save fails, it goes back in the dropper's bag. While it saves (a
  moment) the dropper's next action is refused as busy.
- **Rules:** new actions `drop`, `dropMat` and `pickup`, checked by the rules (ownership, reach of 2.6 m). A pickup the
  bag can't take goes back on the ground where it was, as it was.
- **E and other players:** E looks at the player in front of you only when nothing else is in reach, so someone
  standing at Bram's stall can't block his shop. Alt and a click opens a player anywhere.
- **Not kept across a restart:** the server keeps the ground in memory. A restart clears it (what was on it is lost,
  as if discarded). Saving the ground with the world state is a possible follow-up for Neal.

## Protocol

Added and backward-tolerant: client `inspect`; server `inspect` and `drops` (older clients ignore them); actions
`drop`, `dropMat` and `pickup` (older servers reject them as malformed and the browser says so). No save change.
