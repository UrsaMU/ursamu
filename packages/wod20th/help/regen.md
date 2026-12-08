---
topic: regen
aliases: regen
section: combat
---

REGEN

SYNTAX
  +regen [<count>] Heal N (default 1) Bashing on self. +regen/lethal
  [<count>] Heal N (default 1) Lethal on self. +regen/full <target> Staff:
  fully
  heal B+L on target. +regen/tick <target> Staff: apply per-splat default
  regen.
  +regen/clear <target> Staff: clear the no-regen-lethal flag.


EXAMPLES
  +regen Shake off 1 Bashing wound. +regen 3 Shake off 3 Bashing wounds.
  +regen/lethal Knit 1 Lethal wound shut. +regen/full Bran Staff: fully heal
  Bran.
  +regen/clear Bran Staff: clear Bran's silver gate.


NOTES
  Aggravated damage never auto-regenerates. Kinfolk and mortals receive "You
  don't heal that quickly." -- use staff +regen/full. Silver L landings set
  noRegenLethal; +regen/lethal and +regen/tick refuse L while the flag is set;
  +regen/full heals B only and leaves L boxes; staff +regen/clear removes the
  flag.

  SEE ALSO: +help hurt, +help heal, +help sheet, +help attack
