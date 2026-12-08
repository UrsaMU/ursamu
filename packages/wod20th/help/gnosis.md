---
topic: gnosis
aliases: gnosis
section: werewolf-wta
---

GNOSIS -- Werewolf temporary pool

SYNTAX
  +gnosis Show current/permanent Gnosis. +gnosis/spend <n> Spend <n> points
  of Gnosis. +gnosis/regain <n> Regain <n> points; capped at permanent.
  +gnosis/set <n> <tgt> Staff only: set permanent Gnosis rating.


SWITCHES
  /spend Decrement current Gnosis by <n>. Blocked while frenzied. /regain
  Increment current Gnosis by <n>, capped at permanent. /set Staff override;
  logs
  to character stat history.


EXAMPLES
  +gnosis Display "Gnosis: 3/6". +gnosis/spend 1 Spend one Gnosis to step
  sideways. +gnosis/regain 1 Regain one Gnosis after meditation.

  See also: +help wod20th (overview), +help rage, +help willpower
