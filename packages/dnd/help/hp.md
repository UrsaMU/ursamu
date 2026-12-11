+HP

View or modify character hit points. (Alias: +health)

SYNTAX
  +hp [<player>]
  +hp/damage <n> [for <player>]   (or +health/damage)
  +hp/heal <n> [for <player>]
  +hp/temp <n> [for <player>]

SWITCHES
  /damage -- Reduce HP by N. Eats temporary HP first, then current HP.
  /heal   -- Recover N HP. Clamps to maximum HP.
  /temp   -- Grant N temporary HP (does not stack; takes the highest).

EXAMPLES
  +hp                  +hp/damage 10
  +hp/heal 5           +hp/temp 8 for Marcus

SEE ALSO: help dnd, help sheet
