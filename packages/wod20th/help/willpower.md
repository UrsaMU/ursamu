---
topic: willpower
aliases: willpower
section: overview
---

WILLPOWER -- Temporary pool (all splats)

SYNTAX
  +willpower              Show current/permanent Willpower.
  +willpower/spend <n>    Spend n points.
  +willpower/regain <n>   Regain n, capped at permanent.
  +willpower/set <n> <tgt>  Staff: set the permanent rating.

  /spend decrements current Willpower. /regain increments it, capped at
  permanent. /set logs to character stat history.


EXAMPLES
  +willpower             Display "Willpower: 3/5".
  +willpower/spend 1     Spend one Willpower.
  +willpower/regain 1    Regain one after rest.

  SEE ALSO: +help wod20th, +help rage, +help gnosis
