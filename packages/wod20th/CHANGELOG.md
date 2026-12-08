# Changelog

## Unreleased

- VtM completeness: Kindred now get **combination disciplines** on `+combo`,
  routed by splat (Garou keep their WtA combo gifts; other splats are refused
  fail-closed). Catalog of 19 curated canon entries (V20 core + Anarchs Unbound,
  Dread Names Red List, Archons and Templars) each with documented `source`
  citations.
- Combo XP on the Kindred side is `3 x (sum of prereq levels)` with the cheapest
  `anyOf` alternative set counted; two book-cited overrides (`quickshift` 21,
  `guardian-vigil` 12). Costs, pools, durations, and descriptions match canon
  text.
- Combination discipline activation preflights all costs fail-closed before any
  spend (Blood, Willpower, per-turn Blood limit), rolls declared pools via the
  standard dice engine, and supports regain effects (`suck-it-up` restores up to
  3 Blood). The caller applies spends/regains and persists; core stays pure.
- Shared +learn plumbing (`commitXpCombo`) writes the wod20th.xp audit-trail
  entry for both splat flows; reason strings now name the kind of power
  ("Learned combo gift X (L3)." / "Learned combination discipline X.").
- `+combo` help (`help/combo.md` + in-command topic) documents both splat paths.
- Tests: `tests/vtm_combo.test.ts` (catalog integrity, anyOf eligibility, XP
  formula + overrides, learn/forget, activation preflight) and updated
  `tests/combo_audit.test.ts` guards for the splat-routed command structure.

- Channel notices now route through `@ursamu/channels`' canonical surface
  (`chansDb` + `deliverChannelPlain`) instead of declaring a private
  `DBO("server.chans")` — requires `@ursamu/channels@^1.3.0`.
- On `engine:ready`, auto-create a `"chargen"` channel (alias `char`, lock
  `connected`) when `@ursamu/channels` is installed and no
  `chargen`/`applications` channel exists — `+chargen` notices are delivered
  from the first boot without staff setup. Idempotent; inert when the channels
  plugin is absent.
- Help consolidation: custom `+help` command and hardcoded `helpIndex` catalog
  removed; `help/` topics now register through `@ursamu/help`
  (`registerHelpDir` + per-file frontmatter). Lookups like `+help
  blood`
  resolve via topic aliases; index groups by frontmatter section (vampire-vtm,
  werewolf-wta, combat, equipment-look, social-staff, overview). Requires the
  `@ursamu/help` plugin.
- Removed unused `djwt` dependency from `deno.json` imports.

## 1.1.1

- Concept now gates on Step 2 (was settable with Step 1 incomplete, showing the
  wrong budget).
- VtM clan validated in Step 1 (required + must be a known clan; previously
  trivially green).
- `spendXp` cap guard compares the FINAL attribute rating
  (`extras + ATTR_BASE`), closing XP raises past rating 5.
- Removed unreachable duplicate staff switches in `commands/chargen.ts`.
- Help fixes: `/notes` row, `[all]` flags, `/unspend` in Freebies, metis
  deformity note, Latin-1 clean (`-`/`...`).
- Tests: Step-1-complete fixtures, cwd-proof latin1/layout scans, vtm pools
  corrected to 7/5/3.

## 1.1.0

- Initial JSR publish: World of Darkness 20th Anniversary plugin with
  player-friendly character generation (VtM, WtA, Mortal, Kinfolk),
  gifts-by-name, notes, and freebie done-vs-submit flow.
