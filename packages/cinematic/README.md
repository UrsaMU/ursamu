# @ursamu/cinematic-plugin

Cinematic Unisystem for UrsaMU — point-buy chargen, D10 rolls, Success Levels,
combat maneuvers, and Drama Points. Extracted from the _Cinematic Unisystem RPG_
compilation (C.J. Carella et al., Eden Studios), covering the BtVS/AFMBE rules
family.

The rules supplement in `books/anita-blake-supplement.txt` is part of this
system, not a separate one: it refines the base rules for this universe, and
where the two differ the supplement wins. Details it leaves unresolved are
recorded in `data/open-questions.json` rather than guessed at.

## Install

```json
// deno.json
{
  "imports": {
    "@ursamu/cinematic-plugin": "jsr:@ursamu/cinematic-plugin@1.0.0"
  }
}
```

```typescript
import plugin from "@ursamu/cinematic-plugin";
// register via your game's plugin loader
```

Dependency: `help >= 1.0.0`. Monorepo checkouts can import the workspace path
`packages/cinematic` instead of JSR.

## Commands

| Command                                                             | Lock             | Purpose                                                                   |
| ------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------- |
| `+chargen/start`                                                    | connected        | Begin a draft character                                                   |
| `+chargen/type <slug>`                                              | connected        | whitehat / hero / experienced                                             |
| `+chargen/older`                                                    | connected        | Older Set toggle: +10 skill points                                        |
| `+stat <name>=<level>`                                              | connected        | Set an attribute (1-6; 7+ supernatural)                                   |
| `+skill <slug>=<level>`                                             | connected        | Set a skill (0-10)                                                        |
| `+quality <slug>[=<lvl>][:<qualifier>]`                             | connected        | Add or re-level a quality (levels x cost; qualifier shows as `Name(org)`) |
| `+quality/remove <slug>`                                            | connected        | Recall a draft quality (not template-granted)                             |
| `+drawback <slug>[=<lvl>][:<qualifier>]`                            | connected        | Add or re-level a drawback (max 10 pts)                                   |
| `+drawback/remove <slug>`                                           | connected        | Recall a draft drawback                                                   |
| `+chargen/submit`                                                   | connected        | Submit for approval                                                       |
| `+chargen/approve <player>[=ok]`                                    | admin+           | Approve; `=ok` signs off flagged items                                    |
| `+chargen/reject <player>=<note>`                                   | admin+           | Return for revision                                                       |
| `+chargen/audit [/apply]`                                           | admin+           | List sheets failing the current rules                                     |
| `+sheet [<player>]`                                                 | connected        | Show a sheet (staff: others)                                              |
| `+background <field>=<value>`                                       | connected        | Set concept, form, effects, conditions, weaknesses                        |
| `+damage <n>`                                                       | connected        | Apply/heal Life Point damage (prompts tests)                              |
| `+xp <player>=<n>`                                                  | admin+           | Grant (or revoke) XP                                                      |
| `+xp/award <player>=<month\|plot\|conclusion>`                      | admin+           | Award XP on the ABU Ch.9 schedule (max 4/month)                           |
| `+xp/spend <attr\|skill\|quality\|drawback> <spec>`                 | connected        | XP improvements on approved sheets (staff: others)                        |
| `+cast[/quick\|/sac\|/relic] <spell> [<mod>]`                       | connected        | Ritual casting, SL vs Power Level                                         |
| `+research <spell>` / `+grimoire`                                   | connected        | Int + Occultism research; known spells                                    |
| `+spell/info <slug>` / `+spell/make <n>=<pl> [nature] [quick]`      | connected        | Canon lookup; Director-set customs                                        |
| `+dispel <spell>`                                                   | connected        | Unravel ongoing spells at PL - 1                                          |
| `+boost[/drain] <n>` / `+rest`                                      | connected        | Borrowed Sorcery (crashes); recover                                       |
| `+tk[/toss\|/fine]`                                                 | connected        | Telekinesis: 2x SL Bash, fine work                                        |
| `+init [<mod>]` / `+multi <n>` / `+volley <n>`                      | connected        | Initiative; multi-actions (-2) and volleys (-1)                           |
| `+gang <n>` / `+range <band>`                                       | connected        | Gang-up bonus; missile range penalties                                    |
| `+break <door\|wall>` / `+autofire <rds>=<base> [av]`               | connected        | Breaking chart; autofire hits                                             |
| `+stance [fulldef\|fulloff\|down\|up]`                              | connected        | Stance tracker (sheet-visible)                                            |
| `+gift` / `+gift/grant <p>=<trait>` / `+gift/revoke <p>=<trait>`    | connected/staff+ | Gift ledger; confer/revoke templates                                      |
| `+fear[/horror\|/strange] [<mod>]`                                  | connected        | Willpower (doubled) Fear Test + Panic Table                               |
| `+conscious`                                                        | connected        | Consciousness Test at 0 LP or below                                       |
| `+survival`                                                         | connected        | Survival Test at -10 LP or worse                                          |
| `+stabilize <player>`                                               | connected        | Int + Doctor roll to stop slow death                                      |
| `+heal[/medical\|/supernatural] <n>`                                | connected        | Recover over rest (1/day; Con-level w/ care)                              |
| `+fall <yards>`                                                     | connected        | Falling damage with Dex + Acrobatics break-fall                           |
| `+xp <player>=<n>`                                                  | admin+           | Grant experience points                                                   |
| `+roll <attr> [<skill>] [<mod>]`                                    | connected        | D10 + attr + skill vs 9                                                   |
| `+drama` / `+drama/heroic` / `+drama/okay`                          | connected        | Drama Points: +10 feat, halve damage                                      |
| `+drama/twist` / `/fury` / `/calm`                                  | connected        | Plot Twist, Righteous Fury (+5), stand down                               |
| `+drama/return <season\|episode\|now>`                              | connected        | Back From the Dead (1/5/10; debt allowed)                                 |
| `+drama/aid <player>` / `/buy`                                      | connected        | Lend +10 (Hero); XP buy-back                                              |
| `+drama/grief` / `/console <player>`                                | connected        | Grief state; talk down                                                    |
| `+maneuvers`                                                        | connected        | Combat maneuver reference                                                 |
| `+sense [<character>[/<switch>]]`                                   | connected        | Supernatural sensing; needs a purchased sense                             |
| `+mask[/on\|off\|nature\|power\|master\|alpha\|set=\|false=\|use=]` | connected        | Power masking state                                                       |
| `+animate <remains>[=<death rating>]`                               | connected        | Raise the dead: Willpower + Animation vs 9 + DR                           |
| `+reserve`                                                          | connected        | Shared Power Reserve for the bond group                                   |
| `+attack <target>=<weapon>[/<how>]`                                 | connected        | Attack; defender wins ties; weaknesses exploitable                        |
| `+regen`                                                            | connected        | Regenerate a Constitution-sized block of Life Points                      |
| `+mesmerize <target>=<command>`                                     | connected        | Gaze, Voice, or Deep Mesmerism                                            |
| `+feed`                                                             | connected        | Feed on blood; ends starvation                                            |
| `+starve <days>`                                                    | connected admin+ | Record days without blood                                                 |
| `+dream <character>`                                                | connected        | Walk in another's dreams (Dream Walker)                                   |
| `+ages`                                                             | connected        | Vampire age tiers                                                         |
| `+call [<animal>]`                                                  | connected        | Call an animal to you                                                     |
| `+mesmerize/mass <command>`                                         | connected        | Mesmerise everyone present at once                                        |
| `+blood-bond <target>`                                              | connected        | Bond a willing human                                                      |
| `+territory [<place>]`                                              | connected        | Claim a place as your territory                                           |
| `+vampire`                                                          | connected admin+ | Your age tier and power ceiling                                           |
| `+gear` / `+gear/armor`                                             | connected        | Weapons/armor catalog                                                     |
| `+gear/info <slug>`                                                 | connected        | Weapon or armor details                                                   |
| `+wield <slug>`                                                     | connected        | Set equipped weapon                                                       |
| `+gear/wear <slug>`                                                 | connected        | Set equipped armor                                                        |
| `+gear/give <player>=<slug>`                                        | admin+           | Mint object with `&WEAPON`/`&ARMOR` attr                                  |

## Data

Slug-keyed JSON tables under `data/`. Rows carry a `source` citation
(`supplement Ch.N`) when the rules supplement defines them.

- `charactertypes.json` — White Hat / Hero / Experienced Hero budgets
- `templates.json` — supernatural templates (bonuses, weaknesses, packages)
- `powers.json` — 39 supernatural powers with costs, prereqs, approvals
- `qualities.json` — 81 qualities/drawbacks with point costs (the base catalog
  plus the supplement's)
- `skills.json` — the 18 skills with linked attributes
- `species.json` — 5 lycanthrope species and their free traits
- `senses.json` — the 3 supernatural senses (roll formula, depth)
- `examples.json` — recovered example builds, with their known problems
- `vampire-ages.json` — vampire age tiers (staff reference)
- `open-questions.json` — rules the supplement leaves unresolved
- `books/anita-blake-supplement.txt` — the rules supplement (source)
- `maneuvers.json` — 30 combat maneuvers (roll + base damage)
- `weapons.json` — 15 weapons (damage formula, type, skill, range, hands)
- `armor.json` — 6 armors (protection by Bash/Slash/stab/Bullet + coverage)
- `spells.json` — 23 canon spells (PL, quick flag, nature, effect); customs live
  on sheets

Rules source: `books/anita-blake-supplement.txt` — the rules supplement for this
universe. It is part of the system, not a separate one: where it and the base
rules differ, the supplement wins; details it leaves unresolved are recorded in
`data/open-questions.json` rather than guessed at.

The base rules' catalog is imported whole: 81 qualities and drawbacks, with the
base's alternative tiers priced as tiers rather than cost times level
(Cop/Detective is 5 or 8, Hypnosis is 5, 10 or 20). Reduced Damage and
Vulnerability are live mechanics; Adversary and Secret back the Age Quality,
which requires one of them.

Damage resolution order (`src/damage.ts`): base damage + attack Success Levels,
minus Armor Value for the damage type, then the type multiplier (Bash x1,
Slash/stab x2, Bullet x2 vs normal humans). Special cases (Bites, Through the
Heart) override the type multiplier. Minted gear objects carry stats as plain
`&key=value` attributes (`&dmg=4xStrength`, `&bash=8`, `&coverage=Torso`, ...).

Vampire package (supplement Ch.3, resolved against the base race package):
one-fifth Bullet damage (rounded down, minimum one point, applied after armour,
and the type multiplier is not applied on top), one Life Point of regeneration
per Constitution level every hour (fire damage: per day), +2 to hearing and
smell/taste Perception rolls (+4 for blood), and vulnerability to sunlight, holy
symbols, stakes, and beheading. Gaze, Voice, and Deep Mesmerism use the base
Hypnosis tiers: a resisted Willpower contest, both sides doubled, the target
helpless for a Turn or made to comply. The five powers with no base equivalent —
Animal to Call, Advanced Animal Call, Blood Bond, Mass Mesmerism, Territorial
Presence — were defined here against the base vocabulary; each states a
resistance opportunity, duration, scope and limits, as the supplement requires.
Their rules live in `data/powers.json` and `src/vampire-powers.ts`.

The age tiers (Fledgling, Established, Elder, Ancient) are keyed off the Age
Quality, one century per level. The first column of the recovered table counts
the Vampire powers a vampire of that age may carry: there are exactly seven
non-Master powers, so a Fledgling may hold all of them but no Master Vampire.

## AI GM bridge

`src/game-system.ts` soft-registers `cinematic-unisystem` via
`gm:system:register` on `engine:ready` — core rules prompt, hard/soft moves, and
a plain-text character context formatter. No ai-gm import.

## REST

`GET /api/v1/cinematic/:playerId` — returns the player's sheet (`401` without
auth; admin can read any player).

## Development

```bash
deno task check     # deno check index.ts commands.ts
deno task test      # unit tests
deno task showcase            # list flows
  deno task showcase chargen  # run the chargen walkthrough
deno lint
```

Character state lives in `state.cinematic` on the player object; see
`src/types.ts` for `ICinChar`.
