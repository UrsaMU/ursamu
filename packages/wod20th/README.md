# @ursamu/wod20th

> World of Darkness 20th Anniversary plugin — VtM, WtA, Mortal,
> and Kinfolk templates with guided chargen, sheets, rolls,
> combat, and chronicle systems.

Version: `1.1.1`. Every command documents itself in-game:
`+help <command>`.

## Templates

| Template | What you get |
|----------|--------------|
| `mortal` | A mortal human. |
| `kinfolk` | Wolf-blood relations of the Garou Nation. |
| `vampire` | Vampire: the Masquerade (V20). |
| `shifter/garou` | Werewolf: the Apocalypse. |

Start with `+chargen/start`, pick a template, and work the six
steps green: sub-template, concept, attributes, abilities,
advantages, freebies. Then `+sheet` to review and
`+chargen/submit` for staff review (`+chargen/done` only closes
freebies — it is not a submit).

## Commands

All locks are `connected` except `+stat` (`connected admin+`).
Staff chargen switches (`/queue`, `/approve`, `/deny`, `/note`,
`/staffreset`) additionally require admin, wizard, or superuser.

### Chargen and advancement

| Command | Description |
|---------|-------------|
| `+chargen` | Six-step dashboard: `/set`, `/priority`, `/spend`, `/unspend` |
| | `/done`, `/submit`, `/reset`, `/traits`, `/bglist`, `/giftlist` |
| | `/meritlist`, `/flawlist`, `/freebies`, `/notes` |
| `+sheet` | Your character sheet (staff see extra fields). |
| `+stat` | Staff override: set any trait, bypassing gating. |
| `+xp` | Spend/award experience on approved characters. |
| `+notes` | Background, personality, and hook text on your sheet. |
| `+roll` | Dice pool: number or trait expression (`Strength+Brawl+2`). |
| `+deedname` | Deed name shown in non-homid forms. |
| `+pronouns` | Your pronouns. |
| `+title` | Your title. |
| `+background` | Background details and info. |

### Combat and damage

| Command | Description |
|---------|-------------|
| `+attack` | Declare an attack. |
| `+defend` | Declare a defense. |
| `+init` | Roll initiative. |
| `+hurt` | Apply damage (others: staff only). |
| `+split` | Split a dice pool across actions. |
| `+challenge` | Formal challenges. |
| `+combo` | Combination gifts/disciplines. |
| `+beast` | Beast/battle behavior. |
| `+regen` | Regeneration. |
| `+scar` | Battle scars. |

### Garou (WtA)

| Command | Description |
|---------|-------------|
| `+shift` | Change form (Homid, Glabro, Crinos, Hispo, Lupus). |
| `+frenzy` | Frenzy state and checks. |
| `+gift` | Gifts. |
| `+rite` | Rites: learn, cast. |
| `+renown` | Renown awards and rank. |
| `+sept` | Septs: join, roster, positions. |
| `+pack` | Packs: list, join, roster, alpha. |
| `+moot` | Moots: phases, attend, award. |
| `+caern` | Caerns. |
| `+litany` | Litany charges. |
| `+spirit` | Spirit interaction. |
| `+realm` | Realm/umbra info. |
| `+stepside` | Step sideways (Gnosis vs Gauntlet). |
| `+fetish` | Fetishes and charms. |

### Kindred (VtM)

| Command | Description |
|---------|-------------|
| `+blood` | Blood pool, spend, buff. |
| `+feed` | Feeding. |
| `+discipline` | Disciplines. |
| `+ritual` | Blood-magic rituals. |
| `+humanity` | Humanity/Path. |
| `+derange` | Derangements. |
| `+embrace` | The Embrace (staff). |
| `+diablerie` | Diablerie and stains. |
| `+torpor` | Torpor. |
| `+stake` | Staking. |
| `+boon` | Boons (debts between Kindred). |
| `+bond` | Blood bonds. |
| `+domain` | Domains. |
| `+coterie` | Coteries. |

### Chronicle, gear, misc

| Command | Description |
|---------|-------------|
| `+npc` | NPC roster. |
| `+vote` | Votes. |
| `+conceal` | Concealment. |
| `+wear` / `+wield` | Gear (max two wielded; `+remove`, `+sheathe`). |
| `@desc` | Descriptions (plane-aware). |
| `@eq` | Equipment. |
| `+hazard` | Hazards. |
| `+spot` | Scan the room or a target. |
| `+rage` / `+gnosis` | View or change your pool (current/permanent). |

## Events

Subscribe via `gameHooks.on(...)`; payloads in `core/types.ts`.
Coupling is hooks-out only — see `hooks.ts`.

Chargen: `wod20th:chargen:started`, `:step`, `:submitted`,
`:approved`, `:denied`, `:reset`. Characters:
`wod20th:char:created`, `:updated`, `wod20th:sheet:viewed`.
Combat/health: `wod20th:combat:attack`, `:health:changed`,
`:pool-spent`, `:pool-regained`, `:init-rolled`.
WtA: `:form-changed`, `:frenzy-entered`, `:frenzy-cleared`,
`:gift-used`, `:rite-learned`, `:rite-cast`,
`:renown-awarded`, `:renown-lost`, `:rank-advanced`,
`:fetish-used`, `:fetish-released`.

## Storage

One DBO collection per concern, all under `wod20th.*` except the
shared mail box the chargen mailer writes through:

`wod20th.chars`, `wod20th.xp`, `wod20th.packs`,
`wod20th.septs`, `wod20th.caerns`, `wod20th.moots`,
`wod20th.coteries`, `wod20th.domains`, `wod20th.boons`,
`wod20th.challenges`, `wod20th.eqTemplates`,
`wod20th.litanyCharges`.

## REST Routes

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `*` | `/api/v1/wod20th` | Bearer | Reserved mount; unknown sub-paths 404. |

## Install

```json
// deno.json
{ "imports": { "@ursamu/wod20th": "jsr:@ursamu/wod20th@1.1.1" } }
```

```jsonc
// config/config.json
{ "server": { "plugins": ["@ursamu/wod20th", /* ... */] } }
```

Requires `@ursamu/help` for full topic pages (a built-in
fallback still answers `help`/`commands` without it).

## Notes

- Commands registered via `addCmd()` are not unregistered when
  the plugin is removed.
- `registerPluginRoute` entries persist until restart.
- Display honors `game.layout` header/divider/footer config.
