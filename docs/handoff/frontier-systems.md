# Handoff: frontier systems (three new paths, rarity, tools, item branches, blueprints, durability)

**Branch:** `frontier-systems` (PR #54) · **Design record:** [../frontier-systems.md](../frontier-systems.md) · **Owner:** creative director (cwfreemanj), with Neal for the stages marked "needs Neal".

## Goal
Bring the systems the creative director designed and reviewed in the Model Workshop's Expedition tab into the game,
stage by stage, without breaking saves, items, looks or old clients.

## Decisions already made
- Rules live in `@alloy/frontier` (pure, shared by client and server); `src/data.ts` is generated from the workshop.
- The game's current areas use the contract generator in `item-gen/found.ts`; the frontier generator takes over in the new paths.
- Same seed, same result in the workshop and the game (golden fixtures in `packages/frontier/test/golden.json`).
- Durability lives beside sealed items, not inside them (design record, stage 7).
- Decisions F1–F3 in the design record are open for the directors.

## Checklist
- [x] Stage 0: real blueprint generator in `found.ts`; `@alloy/frontier` with tests (PR #54, open, not merged)
- [ ] Stage 1: frontier materials in `MaterialId`/`MATERIALS`, save validation (needs Neal)
- [ ] Stage 2: paths, zones and trails in `packages/world`; gates; client biomes; server nodes and enemies (needs Neal)
- [ ] Stage 3: tools as items (herbalism kind, slot per kind, tier from rarity, server gather rules)
- [ ] Stage 4: item branches under the three disciplines; XP; gating; save migration
- [ ] Stage 5: new-path blueprints through the frontier generator; workbench and alchemy table recipes
- [ ] Stage 6: Cut and Brew puzzles as server-replayed evidence
- [ ] Stage 7: durability beside items (needs Neal)
- [ ] Stage 8: visual proficiency tree, Codex, tool belt; update the vendored generator after the byte-for-byte check

## Current state (verified)
- `npm run typecheck`: passes. `npm test`: 44 files, 340 tests pass (16 of them new in `packages/frontier`, 6 new for the generator).
- `npm run build`: passes.
- `npm run test:e2e` (locally, software rendering, no GPU): 16 of 26 passed, including both blueprint tests ("found
  blueprints: learn a scroll… then forge it" and "sell a blueprint scroll to Bram, buy one of his"). The 10 failures are
  timeouts in movement, combat, accounts and forge flows. Four of them (WASD movement, combat combo, herbs and potions,
  second-device sign-in) also fail on unchanged `main` on the same machine, so they come from the environment; the
  rest should be re-run on a machine with a GPU before merging.
- Nothing live imports `@alloy/frontier` yet.

## How to verify
`npm run typecheck && npm test && npm run build`. To compare with the workshop, regenerate `data.ts` and `golden.json`
from the workshop's `resources.js`/`frontier.js` and re-run `npx vitest run packages/frontier`.
