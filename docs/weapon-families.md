# The other weapon families: short sword, greatsword, dagger, axe, staff and bow

The playtest of 3 Dec 2026 found that only longswords and maces could be made. Every family the rules already knew
(`WEAPON_FAMILIES`) and every branch on the proficiency tree (`BRANCHES`) now has blueprints, crafting and combat.

## Blueprints (packages/item-gen/src/blueprints.ts)

An iron (or seasoned-timber) and an ironglass blueprint of each, made at the anvil from the first four materials, with
base damage and speed from the Model Workshop's own weapon table (equipment.js `WEAPON_BASE`). Starter values, open
to rebalance.

| Family | Blueprints | Base damage / speed | Hands | Smithing | Branch |
| --- | --- | --- | --- | --- | --- |
| Short sword | Iron Short Sword, Ironglass Short Sword | 16 / 1.2, 17 / 1.3 | 1 | 2, 6 | Short sword |
| Greatsword | Iron Greatsword, Ironglass Greatsword | 34 / 0.8, 35 / 0.85 | 2 | 4, 8 | Greatsword |
| Dagger | Iron Dagger, Ironglass Stiletto | 11 / 1.5, 12 / 1.6 | 1 | 1, 5 | Dagger |
| Axe | Iron Battle Axe, Ironglass Axe | 24 / 0.9, 25 / 0.95 | 1 | 3, 7 | Axe |
| Staff | Ironwood Staff, Ironglass Conduit Staff | 18 / 0.95, 20 / 1 | 2 | 3, 7 | Staff |
| Bow | Ironwood Longbow, Ironglass Recurve | 20 / 0.9, 22 / 1 | 2 | 2, 6 | Bow |

Each has a forge look (shape and blend), so it is pictured everywhere and held as the forge draws it. Making one
trains its branch (`branchOf`), so each shows on the proficiency tree with its path. Two-handed ones take the off-hand.
The forge's blueprint tabs are now Swords, Axes & maces, Bows & staves, Shields, Helmets, Body and Tools.

## Combat

- **Melee families** use the same attacks as the longsword; their speed, damage, stagger and stamina come from the
  blueprint (a dagger swings fast, a greatsword slow and heavy). Damage types are the family's (`WEAPON_FAMILIES`).
- **Bows and staves shoot** (`packages/game-rules/src/combat.ts`). With one in hand, light and heavy become:

  | Weapon | Light | Heavy |
  | --- | --- | --- |
  | Bow | Shot: 24 m, ×1 damage, quick | Drawn shot: 28 m, ×2.1, slow draw |
  | Staff | Bolt: 18 m, ×0.95 (magic) | Blast: 18 m, ×1.9, big stagger |

  A shot picks its target when it's let go: the enemy you're locked onto, else the enemy nearest the middle of the view
  (within 7°), else the nearest straight ahead. The arrow or bolt flies to it (`game/Projectiles.ts`) and lands when it
  arrives, if the target is still alive and in range. With nothing to hit it flies on and fades. With no lock-on the
  player turns to where the camera looks. The light and heavy buttons read Shoot and Drawn shot, or Bolt and Blast.
- **The world server checks** a shot like any hit (range from the attack, its own copy of the weapon's damage). It also
  refuses a shot unless the signed-in character holds the bow or staff it comes from, and refuses sword swings made
  with a bow or staff in hand.
  - **Walls stop shots** (`ColliderWorld.clearLine`): nothing solid may stand between the shooter and the enemy. Where
    the shooter stood up to 1.8 s before counts too, so stepping behind cover while the arrow flies is fine. Trunks and
    posts under 0.6 m don't count. The browser only aims at enemies with a clear line. Hills aren't checked.
  - **Shots take their time:** each adds its attack's windup and active time (at the weapon's speed; 1.5 for guests) to
    the player's clock, which may run at most 1.5 s ahead (shots of different flights can land close together).
- **Other players' shots** are drawn as arrows and bolts too (for show: they decide nothing).

## Not done

- **Animations:** there are no bow or casting clips yet, so shots reuse the guard pose (bow) and the forward and
  overhead swings (staff). Dedicated clips are for the creative director's animation pass.
- **Grip:** the bow is held in the right hand like the other weapons.
- **Arrows:** none are needed and none are used up.
- **Guests** still report their own damage, as with melee; only their range, line and pace are checked.
