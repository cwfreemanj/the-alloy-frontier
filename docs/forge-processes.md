# Forge processes: each piece made the way it really would be

The creative director asked (29 Nov) that every item go through the same four-step process at the anvil, but that the
steps fit the piece: "you wouldn't sharpen a chest plate like you would a blade", with each step giving the item a
different attribute. The same pull request fixes the forge's fourth step not finishing.

## 1. The fourth step didn't finish (fixed)

Orla's "Use the forge" opened the forge screen from where she stands, about ten metres from the anvil (the anvil
is inside the walk-in forge hall). Every step worked, but the rules check where you stand when you finish, so the
finish was refused with "Move closer to the forge", and that message was a toast hidden behind the forge screen.

- The forge and workbench screens now only open at the anvil or bench. From anywhere else (Orla's option included)
  a hint says where to go: "The anvil is inside the forge hall: walk up to it and press E."
- If a finish is refused for any reason, the reason now shows beside the button on the forge screen and on the
  workbench screen.

## 2. One skeleton, four kinds of work

Every Masterwork piece still goes through prepare, heat, work and finish, with the same hammering puzzle. What
changes per family (`packages/item-gen/src/processes.ts`, read by both the client and the server):

| Family | 1 · Prepare | 2 · Heat | 3 · Work | 4 · Finish |
| --- | --- | --- | --- | --- |
| Longsword | Profile the edge | Heat the billet | Draw out the blade | Quench & hone |
| Mace | Weight the head | Heat the head stock | Upset & flange | Quench & dress |
| Shield | Lay out boss & rim | Heat the plate | Dish the face | Harden & rivet |
| Helmet | Shape the crown | Heat the sheet | Raise the bowl | Planish & line |
| Chest | Plan the plates | Heat the sheets | Raise & fit the plates | Harden & strap |
| Legs | Plan the tassets | Heat the sheets | Raise the greaves | Harden & buckle |

What each step gives the item:

- **Prepare** picks a pattern: how a weapon handles, or how a piece of armour is laid out.
- **Heat** sets how many hammer strikes you get and what a wasted one costs.
- **Work** (the puzzle) sets structure quality, which scales damage or defense.
- **Finish** picks the quench or hardening.

## 3. What the choices do

**Weapons** keep the handling choices they had, renamed for the piece. A mace's "Flanged head" is the old
"Keen Edge" (+8% damage, +3% crit, −15% stagger), because a mace has no edge to grind.

**Armour, shields and helmets** used to offer only the standard pattern, and their quench changed nothing. Now both
choices change how they protect:

| Pattern (step 1) | Effect |
| --- | --- |
| Balanced (flat face, open crown, fitted plate) | No tradeoffs (the Quick Forge default) |
| Keen (banded rim, ridged crown, fluted plate) | +5% defense, +6 max health |
| Heavy (thick plate, great helm, doubled plate) | +14% defense |
| Agile (light dish, vented cap, articulated lames) | −6% defense, +12 max stamina |

| Finish (step 4) | Effect |
| --- | --- |
| Oil-harden | +3% defense, +4 max health |
| Water-harden | +7% defense |
| Air-cool | +6 max stamina |

Gear bonuses can't be negative (the character's stats ignore negative bonuses), so the tradeoffs are between kinds of
gain rather than penalties. These are first numbers to tune.

## 4. Keeping what we have

- **Network and server checks:** the choices keep the ids the game always sent (`balanced | keen | heavy | agile`,
  `oil | water | air`), so the protocol and the server's checks are unchanged. Only their meaning per family is new.
- **Saved items** are sealed by their stored stats, not regenerated, so every existing item keeps its numbers.
  New items record `balance-0.2`.
- **Older armour:** Masterwork armour forged before this change shows no layout or hardening on its card, because
  those choices had no effect then.
- **Quick Forge** pieces are unchanged: balanced pattern, no hardening.
- **Found blueprint scrolls** learned before this change keep the standard pattern only (their contents are sealed).
  Scrolls found from now on offer every pattern.

## 5. Fit on Maria and Exo Gray

Helmets used to be scaled by the length of the head bones only. Exo Gray's suit head is wider and deeper than
Maria's, so the crown of the iron helmet let it poke through. Helmets are now fitted to the head as modelled: the game
measures the vertices bound to each character's head bone in the rest pose and scales the helmet evenly until the head
fits inside, with a little room.

Checked by rendering both characters in the game build with the iron and ironglass helmets, the iron shield and the
iron mace. Each was seen from four sides, close up and full length:

- the helmets sit on both heads without the head showing through;
- the shield sits on the outside of the left forearm;
- the mace is held in the right hand.

Chest and leg armour still have no look on the character. They change stats only, so there is nothing yet to fit
(phase 2 of the forge expansion, the creative director's area).
