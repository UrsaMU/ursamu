+GEAR

Weapons and armor are **real inventory objects**, not sheet-only flags. Catalog
stats are stamped onto the object; equip is `&equipped=1`. Normal MUSH object
commands work on them.

MODEL Each weapon/armor is a thing in your inventory (or the room). Attributes
include &kind (weapon|armor), &slug, damage or AV columns, and &equipped=0|1.
+sheet prefers an equipped object over a leftover sheet slug.

Damage order: base + Success Levels − Armor Value, then type multiplier (Bash
x1, Slash/stab x2, Bullet x2). Melee → Getting Medieval; firearms → Gun Fu.

PLAYER COMMANDS +gear / +gear/armor Weapons / armor catalogs. +gear/info <slug>
Catalog details for a weapon or armor. +wield <slug> Equip a weapon object (mint
if needed). +gear/wear <slug> Equip armor object (mint if needed).

MUSH OBJECT COMMANDS (work on gear things) get <gear> Pick up from the room /
container. drop <gear> Drop to the room; clears equip if worn. give <gear> to
<player> Hand off; giver is unequipped. inventory / inv See carried gear
(standard look).

After get: gear is carried, not auto-equipped — use +wield or +gear/wear. After
drop/give of equipped gear, &equipped is cleared and your sheet mirror is
updated.

STAFF +gear/create <slug>[=me|here|<player>] Mint a catalog object (not
equipped). Default destination: your inventory. +gear/give <player>=<slug> Mint
into another player's inventory. +gear/migrate [/apply] [/force] [<player>]
One-time: sheet slugs → real objects. Default dry-run; /apply writes; /force
replaces conflicting equip.

OBJECT ATTRS (cinematic-gear-object/v1) Common: &kind &slug &equipped [&special
&notes] Weapon: &damage (or &dmg_*) &type &skill &range &hands Armor: &bash
&slash &bullet &coverage [&protection pack] Legacy mint also wrote &dmg; readers
accept both.

EXAMPLES +gear/info axe +wield sword drop sword get sword +wield sword give
sword to Riley +gear/create chain-mail=here +gear/migrate +gear/migrate/apply

SEE ALSO: +help wield, +help cinematic/rolls, +help cinematic/combat
