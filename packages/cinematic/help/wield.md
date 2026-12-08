+WIELD

Wield a weapon: the catalog entry becomes a real inventory object with
`&kind=weapon` and `&equipped=1`, and your sheet mirror updates.

SYNTAX +wield <slug>

EXAMPLES +wield sword Wield a sword (minted if you lack one). +wield
quarterstaff Wield a quarterstaff.

NOTES Dropping or giving away a wielded weapon clears `&equipped`. Armor uses
+gear/wear; catalogs use +gear and +gear/armor.

SEE ALSO: +help gear, +help cinematic/combat
