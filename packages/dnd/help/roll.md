+ROLL

Roll ability/skill checks, saves, initiative, and custom formulas.

SYNTAX +roll <expression>   +roll/<switch> <expression>

SWITCHES
  /adv  -- Roll with Advantage (highest of 2 d20s).
  /dis  -- Roll with Disadvantage (lowest of 2 d20s).
  /init -- Roll initiative (d20 + Dex modifier).

EXAMPLES
  +roll strength       +roll athletics      +roll/adv stealth
  +roll save con       +roll/dis save wis   +roll 2d6+3

SEE ALSO: help dnd, help sheet
