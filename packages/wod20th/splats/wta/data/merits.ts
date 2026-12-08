// splats/wta/data/merits.ts -- WtA merit and flaw definitions (W20 pp.471-485, plus tribal chapters)
import type { IFlawDef, IMeritDef } from "../../../core/types.ts";

export const WTA_MERITS: IMeritDef[] = [
  // -- Physical --------------------------------------------------------------
  {
    name: "Acute Sense",
    cost: 1,
    category: "Physical",
    notes: "-1 difficulty on Perception rolls for one sense.",
  },
  {
    name: "Ambidextrous",
    cost: 1,
    category: "Physical",
    notes: "No off-hand penalty.",
  },
  {
    name: "Catlike Balance",
    cost: 1,
    category: "Physical",
    notes: "-2 difficulty on balance rolls.",
  },
  {
    name: "Double-Jointed",
    cost: 1,
    category: "Physical",
    notes: "Escape bonds and squeeze through tight spaces easily.",
  },
  {
    name: "Mixed-Morph",
    cost: 1,
    category: "Physical",
    notes: "Partial transformation is easier.",
  },
  {
    name: "Perfect Balance",
    cost: 1,
    category: "Physical",
    notes: "Automatically succeed on routine balance; -2 difficulty others.",
  },
  {
    name: "Wolf Sight",
    cost: 1,
    category: "Physical",
    notes: "Can see in near-darkness as a wolf.",
  },
  {
    name: "Early Riser",
    cost: 1,
    category: "Physical",
    notes:
      "Wake instantly with no grogginess; no penalty for being startled awake.",
  },
  {
    name: "Bad Taste",
    cost: 2,
    category: "Physical",
    notes: "Vampires who feed on you must make Stamina rolls.",
  },
  {
    name: "Fair Glabro",
    cost: 2,
    category: "Physical",
    notes: "Glabro form looks near-human; can pass with casual inspection.",
  },
  {
    name: "Lack of Scent",
    cost: 2,
    category: "Physical",
    notes:
      "Almost no personal scent; Perception (smell) rolls to track are +2 difficulty.",
  },
  {
    name: "Physically Impressive",
    cost: 2,
    category: "Physical",
    notes:
      "Appearance 3+ in Glabro/Crinos; others find it hard to refuse physical requests.",
  },
  {
    name: "Light Sleeper",
    cost: 2,
    category: "Physical",
    notes:
      "Wake instantly at any disturbance; no Perception penalty when asleep.",
  },
  {
    name: "Sound-Sensitive Hearing",
    cost: 2,
    category: "Physical",
    notes:
      "Hear ranges normal ears cannot; -1 difficulty on hearing Perception.",
  },
  {
    name: "Daredevil",
    cost: 3,
    category: "Physical",
    notes:
      "+3 dice on risky physical actions; 1s don't cancel successes on these rolls.",
  },
  {
    name: "Long-Distance Runner",
    cost: 3,
    category: "Physical",
    notes: "Can run at full speed for hours; +1 die on Athletics (running).",
  },
  {
    name: "Natural Weapons",
    cost: 3,
    category: "Physical",
    notes:
      "Innate natural weapon (claw/bite/etc.) in all forms, not just war-forms.",
  },
  {
    name: "Cold Adaptation",
    cost: 3,
    category: "Physical",
    notes:
      "Restricted: Wendigo. Ignore penalties from cold weather; halve cold environmental damage.",
  },
  {
    name: "Hardy",
    cost: 3,
    category: "Physical",
    notes:
      "+1 die on Stamina rolls for fatigue, illness, environmental exposure.",
  },
  {
    name: "Huge Size",
    cost: 4,
    category: "Physical",
    notes:
      "+1 health level; +1 die Strength-based rolls. Lupus/Hispo forms especially large.",
  },
  {
    name: "Metamorph",
    cost: 7,
    category: "Physical",
    notes:
      "Shift forms as a reflexive action for no Gnosis; can hold partial shifts indefinitely.",
  },

  // -- Mental ----------------------------------------------------------------
  {
    name: "Common Sense",
    cost: 1,
    category: "Mental",
    notes: "Storyteller may warn when a course of action is foolish.",
  },
  {
    name: "Computer Aptitude",
    cost: 1,
    category: "Mental",
    notes: "+1 die on Computer rolls; no penalty for unfamiliar systems.",
  },
  {
    name: "Concentration",
    cost: 1,
    category: "Mental",
    notes: "Ignore distractions; +1 die on Mental rolls when under stress.",
  },
  {
    name: "Expert Driver",
    cost: 1,
    category: "Mental",
    notes: "+2 dice on Vehicle rolls; stunt maneuvers at -1 difficulty.",
  },
  {
    name: "Language",
    cost: 1,
    category: "Mental",
    notes: "Know one additional language fluently. " +
      "Set: merit=Language: Spanish (stackable).",
    needsDetail: true,
    detailLabel: "language",
    stackable: true,
  },
  {
    name: "Lightning Calculator",
    cost: 1,
    category: "Mental",
    notes: "Instantly perform complex math; +2 dice on Science/Finance rolls.",
  },
  {
    name: "Mechanical Aptitude",
    cost: 1,
    category: "Mental",
    notes: "+2 dice on Repair/Crafts (mechanical) rolls.",
  },
  {
    name: "Time Sense",
    cost: 1,
    category: "Mental",
    notes: "Know the time to within a minute without a watch.",
  },
  {
    name: "Crack Driver",
    cost: 1,
    category: "Mental",
    notes:
      "Drive at insane speeds with no penalty; reduce Drive difficulties by 2.",
  },
  {
    name: "Berserker",
    cost: 2,
    category: "Mental",
    notes: "Can enter Berserk rage voluntarily; spend Willpower to stop.",
  },
  {
    name: "Code of Honor",
    cost: 2,
    category: "Mental",
    notes: "Personal code grants +2 Willpower dice when acting against it. " +
      "Set: merit=Code of Honor: my code summary.",
    needsDetail: true,
    detailLabel: "code summary",
  },
  {
    name: "Eidetic Memory",
    cost: 2,
    category: "Mental",
    notes: "Perfect recall of anything seen or heard.",
  },
  {
    name: "Inner Strength",
    cost: 2,
    category: "Mental",
    notes: "+1 die on Willpower rolls to resist supernatural mental attacks.",
  },
  {
    name: "Natural Linguist",
    cost: 2,
    category: "Mental",
    notes:
      "+2 dice on all language-based rolls; learn new languages twice as fast.",
  },
  {
    name: "Seldom Sleeps",
    cost: 2,
    category: "Mental",
    notes: "Need only 4 hours of sleep; no penalty for missed rest.",
  },
  {
    name: "Reservoir of Will",
    cost: 2,
    category: "Mental",
    notes: "Permanent Willpower 1 above starting cap (up to 11).",
  },
  {
    name: "Calm Heart",
    cost: 3,
    category: "Mental",
    notes: "+2 difficulty on all Rage rolls; harder to frenzy.",
  },
  {
    name: "Iron Will",
    cost: 3,
    category: "Mental",
    notes: "+2 Willpower dice versus supernatural mental manipulation.",
  },
  {
    name: "Jack-Of-All-Trades",
    cost: 3,
    category: "Mental",
    notes: "May attempt rolls on skills/knowledges you lack; treat as 1 dot.",
  },
  {
    name: "Lucky",
    cost: 3,
    category: "Mental",
    notes:
      "May re-roll three failed rolls per story (not Rage/Gnosis/Willpower rolls).",
  },
  {
    name: "Self-Confident",
    cost: 5,
    category: "Mental",
    notes:
      "When spending Willpower for auto-success at Willpower 8+, point is not lost.",
  },
  {
    name: "Untamable",
    cost: 5,
    category: "Mental",
    notes:
      "Immune to supernatural Domination/Presence; normal social Gifts still apply.",
  },

  // -- Social ----------------------------------------------------------------
  {
    name: "Family Support",
    cost: 1,
    category: "Social",
    notes:
      "Close mortal or kinfolk family gives emotional anchor; +1 Willpower die in crises.",
  },
  {
    name: "Reputation",
    cost: 1,
    category: "Social",
    notes: "Known among a specific community; -1 difficulty on Social " +
      "rolls there. Set: merit=Reputation: dockworkers.",
    needsDetail: true,
    detailLabel: "community",
  },
  {
    name: "Gall",
    cost: 2,
    category: "Social",
    notes:
      "Can approach and request aid from higher-ranked Garou without suffering Renown loss.",
  },
  {
    name: "Good Old Boy/Girl",
    cost: 2,
    category: "Social",
    notes:
      "+1 die on Social rolls within a specific human subculture you belong to.",
  },
  {
    name: "Natural Leader",
    cost: 2,
    category: "Social",
    notes:
      "+1 die on Leadership; followers receive +1 Willpower under your direction.",
  },
  {
    name: "Mole",
    cost: 2,
    category: "Social",
    notes:
      "Restricted: Glass Walker / Bone Gnawer. Embedded contact in a corp or street faction; one favor per story.",
  },
  {
    name: "Recognize Garou",
    cost: 3,
    category: "Social",
    notes:
      "-2 difficulty on Perception rolls to sense shapeshifters in human form.",
  },
  {
    name: "Pure Breed",
    cost: 3,
    category: "Social",
    notes:
      "Restricted: Silver Fang and most tribes. Visible tribal lineage; +1 die Social w/ Garou, additional dots only confirmed at birth.",
  },
  {
    name: "True Love",
    cost: 4,
    category: "Social",
    notes: "A genuine love anchor; spend Willpower as if 1 higher when " +
      "acting to protect them. Set: merit=True Love: Name.",
    needsDetail: true,
    detailLabel: "who",
  },

  // -- Supernatural ----------------------------------------------------------
  {
    name: "Mixed-Morph (Greater)",
    cost: 5,
    category: "Supernatural",
    notes: "As 1-pt version but may freely combine features of any forms.",
  },
  {
    name: "Spirit Mentor",
    cost: 3,
    category: "Supernatural",
    notes: "Lesser spirit acts as advisor; offers occasional aid and " +
      "counsel. Set: merit=Spirit Mentor: owl-spirit.",
    needsDetail: true,
    detailLabel: "spirit",
  },
  {
    name: "Medium",
    cost: 2,
    category: "Supernatural",
    notes:
      "Sense and communicate with ghosts; -1 difficulty when contacting the dead.",
  },
  {
    name: "Spirit Magnet",
    cost: 2,
    category: "Supernatural",
    notes:
      "Spirits notice you; -1 difficulty to spot or summon spirits nearby.",
  },
  {
    name: "Lifesaver",
    cost: 3,
    category: "Supernatural",
    notes:
      "Restricted: Children of Gaia. Lower Rage cap by 1 in exchange for +2 dice on Empathy/Medicine.",
  },
  {
    name: "True Faith",
    cost: 7,
    category: "Supernatural",
    notes:
      "Genuine spiritual conviction; 1 Faith die that adds to relevant rolls and wards evil.",
  },
  {
    name: "Berserker's Recovery",
    cost: 3,
    category: "Supernatural",
    notes:
      "Restricted: Get of Fenris. Heal one bashing per turn while in frenzy.",
  },
  {
    name: "Camp Membership",
    cost: 1,
    category: "Supernatural",
    notes: "Restricted: tribe-specific. Recognized member of a tribal " +
      "Camp; access to Camp-only Gifts. Set: merit=Camp Membership: Camp.",
    needsDetail: true,
    detailLabel: "camp name",
  },
  {
    name: "Diet (Garbage)",
    cost: 1,
    category: "Supernatural",
    notes:
      "Restricted: Bone Gnawer. Can digest spoiled food without Stamina rolls; resist mundane disease.",
  },
  {
    name: "Familiarity with the Wyrm",
    cost: 2,
    category: "Supernatural",
    notes:
      "Restricted: Glass Walker (Wyrmbreaker camp). Recognize Wyrm-taint at -1 difficulty.",
  },
  {
    name: "Spirit-Touched",
    cost: 3,
    category: "Supernatural",
    notes:
      "Spirits treat you with respect; -1 difficulty on Social rolls with Gaian spirits.",
  },
  {
    name: "Past Life",
    cost: 4,
    category: "Supernatural",
    notes:
      "Access knowledge from a past incarnation; once per session, recall a relevant fact.",
  },
  {
    name: "Prophetic Dreams",
    cost: 3,
    category: "Supernatural",
    notes:
      "Receive cryptic prophetic dreams from Storyteller; advance warning of significant events.",
  },
  {
    name: "Silver Tolerance",
    cost: 5,
    category: "Supernatural",
    notes:
      "Reduce silver-damage by one health level per attack; never automatic aggravated.",
  },
  {
    name: "Resistance to Toxins",
    cost: 1,
    category: "Supernatural",
    notes: "+2 dice on Stamina rolls to resist poison, drugs, and toxins.",
  },
  {
    name: "Mark of Favor",
    cost: 4,
    category: "Supernatural",
    notes: "Marked by a powerful Incarna; the spirit aids you once per story.",
  },
  {
    name: "Animal Magnetism",
    cost: 2,
    category: "Supernatural",
    notes: "-2 difficulty on Social rolls intended to seduce or attract.",
  },

  // -- WtA (legacy tribal/setting) -------------------------------------------
  {
    name: "Rank",
    cost: 2,
    category: "WtA",
    notes: "Begin play one Rank higher than usual (Storyteller approval).",
  },
  {
    name: "Faerie Affinity",
    cost: 3,
    category: "WtA",
    notes:
      "Restricted: Fianna. Recognized by changelings; -1 difficulty Social with fae.",
  },
  {
    name: "Iron Resistance",
    cost: 2,
    category: "WtA",
    notes: "Restricted: Stargazers. -1 difficulty to resist pain penalties.",
  },
  {
    name: "Wyrm Sense",
    cost: 2,
    category: "WtA",
    notes:
      "Restricted: Black Furies, Red Talons. -1 difficulty Perception to detect Wyrm.",
  },
  {
    name: "Notable Heritage",
    cost: 1,
    category: "WtA",
    notes:
      "Famous Garou ancestor; +1 die Social with Garou who know the lineage.",
  },
  {
    name: "Litany Scholar",
    cost: 2,
    category: "WtA",
    notes:
      "-1 difficulty on Rituals or Garou Lore rolls related to the Litany.",
  },
  {
    name: "Bonded",
    cost: 3,
    category: "WtA",
    notes:
      "Mystically bonded to packmate or kinfolk; sense their state across distance.",
  },
  {
    name: "Patagia",
    cost: 1,
    category: "WtA",
    notes:
      "Skin flaps under arms; glide short distances in Crinos/Hispo (W20 Changing Breeds tradition).",
  },
  {
    name: "Apt Pupil",
    cost: 1,
    category: "WtA",
    notes: "+1 die on rolls to learn new Gifts or Rites from a teacher.",
  },
  {
    name: "Kinfolk Network",
    cost: 2,
    category: "WtA",
    notes:
      "Extensive kinfolk contacts; +1 die on Social rolls to locate or recruit kin help.",
  },
  {
    name: "Honeyed Tongue",
    cost: 2,
    category: "WtA",
    notes:
      "Restricted: Galliards. -1 difficulty on Performance rolls when reciting Garou tales.",
  },
  {
    name: "Pack Tactics",
    cost: 2,
    category: "WtA",
    notes: "+1 die on coordinated attacks when fighting alongside packmates.",
  },
];

export const WTA_FLAWS: IFlawDef[] = [
  // -- Physical --------------------------------------------------------------
  {
    name: "Animal Musk",
    bonus: 1,
    category: "Physical",
    notes:
      "You carry a noticeable animal scent; humans notice, +1 difficulty social rolls with strangers.",
  },
  {
    name: "Anosmia",
    bonus: 1,
    category: "Physical",
    notes:
      "No sense of smell; cannot use scent-based Perception or track by scent.",
  },
  {
    name: "Hard of Hearing",
    bonus: 1,
    category: "Physical",
    notes: "+2 difficulty on hearing-based Perception rolls.",
  },
  {
    name: "Monochrome Vision",
    bonus: 1,
    category: "Physical",
    notes:
      "See only in shades of grey; +1 difficulty on color-dependent rolls.",
  },
  {
    name: "No Partial Transformation",
    bonus: 1,
    category: "Physical",
    notes: "Cannot hold partial forms; must fully shift between forms.",
  },
  {
    name: "Short",
    bonus: 1,
    category: "Physical",
    notes:
      "4'11\" or shorter; social penalties with some humans; reach limitations.",
  },
  {
    name: "Strict Carnivore",
    bonus: 1,
    category: "Physical",
    notes: "Can only digest meat; plant foods cause illness.",
  },
  {
    name: "Allergic",
    bonus: 1,
    category: "Physical",
    notes:
      "Allergic to a common substance; +2 difficulty on actions while exposed.",
  },
  {
    name: "Asthma",
    bonus: 2,
    category: "Physical",
    notes:
      "Strenuous activity causes attacks; -2 dice after sustained exertion.",
  },
  {
    name: "Disfigured",
    bonus: 2,
    category: "Physical",
    notes: "Visible scarring; -2 dice on social rolls based on appearance.",
  },
  {
    name: "One Eye",
    bonus: 2,
    category: "Physical",
    notes: "+2 difficulty on ranged attacks and depth-perception rolls.",
  },
  {
    name: "Bad Sight",
    bonus: 3,
    category: "Physical",
    notes: "Without corrective lenses, +2 difficulty on sight-based rolls.",
  },
  {
    name: "Deformity",
    bonus: 3,
    category: "Physical",
    notes:
      "A physical impairment (Storyteller approval required); -2 dice on related rolls.",
  },
  {
    name: "Double Jeopardy",
    bonus: 3,
    category: "Physical",
    notes:
      "Metis only. Your deformity is especially severe; additional mechanical penalty.",
  },
  {
    name: "Lame",
    bonus: 3,
    category: "Physical",
    notes:
      "One leg impaired; -2 dice on Athletics (running/climbing), Speed halved.",
  },
  {
    name: "Monstrous",
    bonus: 3,
    category: "Physical",
    notes:
      "Terrifying appearance (Appearance 0); cannot use social skills based on looks.",
  },
  {
    name: "One Arm",
    bonus: 3,
    category: "Physical",
    notes:
      "-2 dice on tasks requiring two hands; cannot use two-handed weapons normally.",
  },
  {
    name: "Permanent Wound",
    bonus: 3,
    category: "Physical",
    notes:
      "An old wound never heals; start each session at -1 health level (Bruised perpetually).",
  },
  {
    name: "Lost Tail",
    bonus: 1,
    category: "Physical",
    notes:
      "Lupus/Hispo/Crinos lacks a tail; -1 difficulty on balance rolls in animal forms is denied.",
  },
  {
    name: "Deaf",
    bonus: 4,
    category: "Physical",
    notes: "Cannot hear; Spirit Speech impossible; many Gifts unavailable.",
  },
  {
    name: "Mute",
    bonus: 4,
    category: "Physical",
    notes:
      "Cannot speak; many Gifts and rites requiring voice are inaccessible.",
  },
  {
    name: "Blind",
    bonus: 6,
    category: "Physical",
    notes: "Cannot see; all vision-based rolls fail; heavy combat penalties.",
  },
  {
    name: "Addiction",
    bonus: 2,
    category: "Physical",
    notes:
      "Physical dependence on a substance; withdrawal imposes -2 dice on all actions.",
  },
  {
    name: "Chronic Illness",
    bonus: 3,
    category: "Physical",
    notes:
      "A persistent disease (Stamina won't cure it); periodic Stamina rolls or lose health.",
  },

  // -- Mental ----------------------------------------------------------------
  {
    name: "Compulsion",
    bonus: 1,
    category: "Mental",
    notes: "Obsessive behavior (specific type); Willpower to suppress.",
  },
  {
    name: "Impatient",
    bonus: 1,
    category: "Mental",
    notes: "Willpower roll to wait; failure means acting rashly.",
  },
  {
    name: "Intolerance",
    bonus: 1,
    category: "Mental",
    notes: "+2 difficulty on all rolls involving the object of intolerance.",
  },
  {
    name: "Nightmares",
    bonus: 1,
    category: "Mental",
    notes:
      "Disturbing dreams; lose 1 die on Mental rolls after poor rest unless Willpower spent.",
  },
  {
    name: "Overconfident",
    bonus: 1,
    category: "Mental",
    notes:
      "Never admit weakness; must attempt risky actions or spend Willpower to refuse.",
  },
  {
    name: "Shy",
    bonus: 1,
    category: "Mental",
    notes: "+2 difficulty on social rolls with strangers or large groups.",
  },
  {
    name: "Soft-Hearted",
    bonus: 1,
    category: "Mental",
    notes:
      "Cannot inflict unnecessary suffering; Willpower to act against this.",
  },
  {
    name: "Speech Impediment",
    bonus: 1,
    category: "Mental",
    notes:
      "Stutter or accent; +2 difficulty on social rolls requiring clear speech.",
  },
  {
    name: "Lazy",
    bonus: 1,
    category: "Mental",
    notes: "Will not work harder than required; -1 die on extended actions.",
  },
  {
    name: "Amnesia",
    bonus: 2,
    category: "Mental",
    notes:
      "Cannot remember your past; Storyteller controls background details.",
  },
  {
    name: "Curiosity",
    bonus: 2,
    category: "Mental",
    notes: "Willpower roll (difficulty 5) to ignore mysteries or secrets.",
  },
  {
    name: "Pack Mentality",
    bonus: 2,
    category: "Mental",
    notes: "Difficulty making decisions without packmates present.",
  },
  {
    name: "Phobia",
    bonus: 2,
    category: "Mental",
    notes: "Frenzy/flee reaction to specific trigger (2 pt mild, 3 pt severe).",
  },
  {
    name: "Short Fuse",
    bonus: 2,
    category: "Mental",
    notes: "-2 difficulty on Rage rolls; frenzy more easily.",
  },
  {
    name: "Territorial",
    bonus: 2,
    category: "Mental",
    notes:
      "Hard to leave territory; Willpower roll to cooperate with outsiders on your turf.",
  },
  {
    name: "Vengeful",
    bonus: 2,
    category: "Mental",
    notes: "Must pursue vengeance for wrongs; Willpower to set aside grudges.",
  },
  {
    name: "Untrusting",
    bonus: 2,
    category: "Mental",
    notes:
      "Cannot easily trust others; +1 difficulty on Social rolls with new acquaintances.",
  },
  {
    name: "Absent-Minded",
    bonus: 3,
    category: "Mental",
    notes: "Forget tasks and details; Wits roll to remember important facts.",
  },
  {
    name: "Deranged",
    bonus: 3,
    category: "Mental",
    notes: "Permanent derangement (choose with Storyteller).",
  },
  {
    name: "Driving Goal",
    bonus: 3,
    category: "Mental",
    notes: "Obsessive purpose that takes precedence over pack/caern welfare.",
  },
  {
    name: "Hatred",
    bonus: 3,
    category: "Mental",
    notes:
      "Deep hatred of specific group; +2 difficulty on all rolls involving them; must attack if possible.",
  },
  {
    name: "Weak-Willed",
    bonus: 3,
    category: "Mental",
    notes:
      "-2 Willpower dice versus Domination/Persuasion; Willpower maximum reduced by 2.",
  },
  {
    name: "Ward",
    bonus: 3,
    category: "Mental",
    notes: "Sworn to protect a mortal or kinfolk who has a knack for trouble.",
  },
  {
    name: "Ability Deficit",
    bonus: 5,
    category: "Mental",
    notes:
      "-5 points from starting ability dots (must record which abilities are affected).",
  },
  {
    name: "Flashbacks",
    bonus: 6,
    category: "Mental",
    notes:
      "Triggered flashbacks cause frenzy or shutdown; Willpower 8 to resist.",
  },

  // -- Social ----------------------------------------------------------------
  {
    name: "Inferiority Complex",
    bonus: 1,
    category: "Social",
    notes:
      "+1 difficulty on all rolls when in the presence of someone of higher rank.",
  },
  {
    name: "Shady Past",
    bonus: 1,
    category: "Social",
    notes: "Skeletons in your closet; trouble surfaces at inopportune times.",
  },
  {
    name: "Ulterior Motive",
    bonus: 2,
    category: "Social",
    notes:
      "Hidden agenda drives your actions; must pursue it or lose a Willpower point.",
  },
  {
    name: "Outsider",
    bonus: 2,
    category: "Social",
    notes:
      "Not accepted by local sept; +2 difficulty on social rolls with Garou who know you.",
  },
  {
    name: "Enemy",
    bonus: 3,
    category: "Social",
    notes:
      "A serious enemy of equal or greater power actively works against you.",
  },
  {
    name: "Dark Secret",
    bonus: 1,
    category: "Social",
    notes: "Hidden truth that would destroy your standing if revealed.",
  },
  {
    name: "Mistaken Identity",
    bonus: 1,
    category: "Social",
    notes:
      "You resemble a known troublemaker; periodic problems from cases of mistaken ID.",
  },

  // -- Supernatural (WtA flaw family) ----------------------------------------
  {
    name: "Wyrm-Tainted Soul",
    bonus: 5,
    category: "Supernatural",
    notes:
      "A shred of Wyrm corruption clings to your spirit; Wyrm-detection rolls succeed at -2 difficulty.",
  },
  {
    name: "Curse of the Wyrm",
    bonus: 4,
    category: "Supernatural",
    notes:
      "Wyrm-creatures sense you and react with hostility or unwanted interest.",
  },
  {
    name: "Vulnerability to Gold",
    bonus: 2,
    category: "Supernatural",
    notes: "Gold causes aggravated damage as silver does to most Garou.",
  },
  {
    name: "Silver-Tongued Spirit",
    bonus: 1,
    category: "Supernatural",
    notes:
      "A trickster spirit follows you; periodic harmless mischief at the worst moments.",
  },
  {
    name: "Disembodied",
    bonus: 3,
    category: "Supernatural",
    notes:
      "Lost a connection to a form (cannot enter Lupus, Hispo, or similar); choose one form locked out.",
  },
  {
    name: "Banned Transformation",
    bonus: 3,
    category: "Supernatural",
    notes:
      "One non-breed form is forbidden by oath, geas, or trauma; cannot shift to it without major cost.",
  },
  {
    name: "Slip Sideways",
    bonus: 2,
    category: "Supernatural",
    notes:
      "Sometimes phase into the Umbra against your will; Gnosis roll to remain corporeal under stress.",
  },
  {
    name: "Touch of Frost",
    bonus: 1,
    category: "Supernatural",
    notes: "Plants wilt and animals startle near you; -1 die Animal Ken.",
  },
  {
    name: "Haunted",
    bonus: 2,
    category: "Supernatural",
    notes:
      "A ghost or wraith is bound to you; periodic intrusions on your life.",
  },
  {
    name: "Geasa",
    bonus: 2,
    category: "Supernatural",
    notes:
      "Restricted: Fianna. A spirit-binding prohibition; breaking it forfeits Gnosis and Renown.",
  },

  // -- WtA (legacy setting flaws) --------------------------------------------
  {
    name: "Notoriety",
    bonus: 3,
    category: "WtA",
    notes:
      "Bad reputation in Garou society; -2 Renown on all Renown gain rolls.",
  },
  {
    name: "Prey Exclusion",
    bonus: 1,
    category: "WtA",
    notes:
      "Cannot hunt a specific prey type (e.g. children); Wyrm-taint check if forced.",
  },
  {
    name: "Black Sheep",
    bonus: 2,
    category: "WtA",
    notes: "Tribal disfavor; -1 die on Social rolls with tribemates.",
  },
  {
    name: "Foe",
    bonus: 2,
    category: "WtA",
    notes: "A particular Garou or sept holds a grudge against you.",
  },
  {
    name: "Metis Outcast",
    bonus: 2,
    category: "WtA",
    notes:
      "Restricted: Metis. Even by metis standards, you're shunned; +1 difficulty on Social with non-metis Garou.",
  },
  {
    name: "Cub",
    bonus: 1,
    category: "WtA",
    notes:
      "Treated as fresh-Changed regardless of actual rank; Rank-0 social standing in formal settings.",
  },
];
