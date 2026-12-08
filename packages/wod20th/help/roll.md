---
topic: roll
aliases: roll
section: overview
---

+ROLL

SYNTAX
  +roll <pool> [vs <diff>]               Roll a numeric or trait pool.
  +roll <trait>[+<trait>] [vs <diff>]    Roll combined traits.
  +roll/spec <pool> [vs <diff>]          Specialty: 10s re-roll.

  Default difficulty is 6. Each die at or above it is a success; a 1 cancels
  one.
  With /spec, 10s explode. Trait pools take the worst current wound penalty,
  shown as "(wound -N)"; if the penalty drops the pool to zero, the roll
  aborts.


EXAMPLES
  +roll 5                Roll 5 dice at difficulty 6.
  +roll 5 vs 7           Roll 5 dice at difficulty 7.
  +roll Strength+Brawl   Roll Strength + Brawl pool.
  +roll/spec Dexterity   Roll Dexterity with specialty.

  SEE ALSO: +help rolling, +help sheet, +help wod20th
