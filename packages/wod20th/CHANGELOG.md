# Changelog

## 1.1.1

- Concept now gates on Step 2 (was settable with Step 1
  incomplete, showing the wrong budget).
- VtM clan validated in Step 1 (required + must be a known clan;
  previously trivially green).
- `spendXp` cap guard compares the FINAL attribute rating
  (`extras + ATTR_BASE`), closing XP raises past rating 5.
- Removed unreachable duplicate staff switches in
  `commands/chargen.ts`.
- Help fixes: `/notes` row, `[all]` flags, `/unspend` in
  Freebies, metis deformity note, Latin-1 clean (`-`/`...`).
- Tests: Step-1-complete fixtures, cwd-proof latin1/layout
  scans, vtm pools corrected to 7/5/3.

## 1.1.0

- Initial JSR publish: World of Darkness 20th Anniversary
  plugin with player-friendly character generation (VtM, WtA,
  Mortal, Kinfolk), gifts-by-name, notes, and freebie
  done-vs-submit flow.
