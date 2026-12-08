// splats/vtm/data/comboDisciplines.ts -- VtM Combination Disciplines seed.
//
// Curated canon set supplementing the V20 core, cited per-entry by `source`.
// Prereq keys are discipline names (case-insensitive against
// char.disciplines); when a def carries `anyOf`, one alternative set must
// ALSO be satisfied. XP cost defaults to 3 x sum of prereq levels (cheapest
// anyOf set included); `xpCostOverride` cites a book cost when it differs.
// Skipped: Stonesight (Visceratika is outside our discipline catalog) and
// multi-path/exotic entries (Remote Access Buffer, Internet Famous, etc.).
import type { IComboDisciplineDef } from "../../../core/types.ts";

export const VTM_COMBO_DISCIPLINES: Record<string, IComboDisciplineDef> = {
  "aspect-of-beast": {
    slug: "aspect-of-beast",
    name: "Aspect of the Beast",
    source: "Guide to the Anarchs (Revised)",
    prereqs: { Animalism: 3, Dominate: 3 },
    action: {
      roll: { pool: "Manipulation+Expression", difficulty: 6 },
      cost: { willpower: 1 },
      duration: "scene",
      description:
        "Warp how your Beast is perceived: an observer reads your mien as " +
        "bestial. Duration scales with successes (1 scene to 1 year). " +
        "Requires equal-or-lower Generation than the subject.",
    },
  },

  "badgers-hide": {
    slug: "badgers-hide",
    name: "Badger's Hide",
    source: "V20 Dread Names, Red List",
    prereqs: { Fortitude: 1, Protean: 4 },
    action: {
      cost: { blood: 1 },
      duration: "scene",
      description:
        "Skin thickens to an ultra-durable hide: for the scene, piercing " +
        "damage is halved (round down) after soak.",
    },
  },

  "call-upon-the-blood": {
    slug: "call-upon-the-blood",
    name: "Call Upon the Blood",
    source: "V20 Anarchs Unbound",
    prereqs: { Animalism: 3, Auspex: 3 },
    action: {
      roll: { pool: "Perception+Animal Ken" },
      cost: { blood: 1 },
      duration: "instant",
      description:
        "Feel for nearby Beasts: learn how many Kindred and ghouls are in " +
        "proximity, the sensing range scaling with successes. A botch " +
        "provokes frenzy.",
    },
  },

  "chaos-fold": {
    slug: "chaos-fold",
    name: "Chaos Fold",
    source: "Guide to the Anarchs (Revised)",
    prereqs: { Dementation: 4, Dominate: 4 },
    action: {
      roll: { pool: "Manipulation+Empathy", difficulty: 8 },
      duration: "latent",
      description:
        "Fold a latent derangement into a subject's mind, keyed to a chosen " +
        "trigger event (resisted by the subject's Willpower; requires " +
        "eye contact and equal-or-lower Generation).",
    },
  },

  "give-em-hell": {
    slug: "give-em-hell",
    name: "Give 'Em Hell",
    source: "Guide to the Anarchs (Revised)",
    prereqs: { Presence: 3 },
    anyOf: [{ Fortitude: 1 }, { Potence: 1 }],
    action: {
      roll: { pool: "Charisma+Leadership", difficulty: 7 },
      duration: "scene",
      description:
        "Display heroism under fire: each success lets up to 3 chosen " +
        "allies (and you) gain 3 bonus dice on rolls resisting fear or " +
        "demoralization for the scene.",
    },
  },

  "guardian-vigil": {
    slug: "guardian-vigil",
    name: "Guardian Vigil",
    source: "Guide to the Anarchs (Revised)",
    prereqs: { Auspex: 1, Celerity: 1, Fortitude: 1 },
    xpCostOverride: 12,
    action: {
      cost: { blood: 1 },
      duration: "turn",
      description:
        "Automatically win initiative against the first immediate threat " +
        "taken against you this turn; cannot be surprised by mundane " +
        "means while standing vigil.",
    },
  },

  "iron-facade": {
    slug: "iron-facade",
    name: "Iron Facade",
    source: "V20 Dread Names, Red List",
    prereqs: { Fortitude: 1, Obfuscate: 3 },
    action: {
      roll: { pool: "Manipulation+Subterfuge", difficulty: 6 },
      duration: "scene",
      description:
        "Appear unwounded and at full capacity regardless of your actual " +
        "health track (heals nothing); fades at Incapacitated. Auspex " +
        "higher than your Obfuscate sees through it.",
    },
  },

  "king-of-the-hill": {
    slug: "king-of-the-hill",
    name: "King of the Hill",
    source: "Guide to the Anarchs (Revised)",
    prereqs: { Fortitude: 2, Presence: 2 },
    action: {
      duration: "passive",
      description:
        "Always on: you cannot be knocked down or shoved aside. The " +
        "impact yields instead of you -- at the Masquerade's peril when " +
        "the car rebounds off you like a telephone pole.",
    },
  },

  "lucindes-revenge": {
    slug: "lucindes-revenge",
    name: "Lucinde's Revenge",
    source: "V20 Dread Names, Red List",
    prereqs: { Dominate: 4, Fortitude: 4 },
    action: {
      duration: "passive",
      description:
        "Presence-proof by lineage: only Kindred of lower Generation than " +
        "you can affect you with Presence powers (Dread Gaze, Awe, and " +
        "kin bounce off older blood).",
    },
  },

  "memory-rift": {
    slug: "memory-rift",
    name: "Memory Rift",
    source: "Guide to the Anarchs (Revised)",
    prereqs: { Obfuscate: 2, Presence: 2 },
    action: {
      roll: { pool: "Charisma+Subterfuge", difficulty: 7 },
      cost: { blood: 1 },
      duration: "instant",
      description:
        "Erase your presence from one subject's memory of a scene or " +
        "event (difficulty = subject's Willpower). You must leave their " +
        "vicinity within 5 minutes or the memory floods back.",
    },
  },

  "name-of-the-fallen": {
    slug: "name-of-the-fallen",
    name: "Name of the Fallen",
    source: "Archons and Templars (Revised)",
    prereqs: { Auspex: 3, Thaumaturgy: 1 },
    action: {
      roll: { pool: "Perception+Empathy", difficulty: 6 },
      cost: { blood: 1 },
      duration: "instant",
      description:
        "Handle a piece of a corpse and know the identity of the dead. " +
        "Difficulty varies 4-10 by time since death and splat; a botch " +
        "yields false information.",
    },
  },

  "quick-sight": {
    slug: "quick-sight",
    name: "Quick Sight",
    source: "V20 Dread Names, Red List",
    prereqs: { Auspex: 1, Celerity: 2 },
    action: {
      roll: { pool: "Wits+Alertness", difficulty: 6 },
      cost: { blood: 1 },
      duration: "scene",
      description:
        "Track the untrackable: see fast-moving objects (arrows, bullets, " +
        "Celerity users) as if they moved at visible speed.",
    },
  },

  "quickshift": {
    slug: "quickshift",
    name: "Quickshift",
    source: "V20 Anarchs Unbound",
    prereqs: { Protean: 4, Vicissitude: 2 },
    xpCostOverride: 21,
    action: {
      cost: { blood: 4 },
      duration: "instant",
      description:
        "Reflexively shift to beast-shape in response to a hostile action " +
        "without spending your action (or prepay the 4 Blood earlier in " +
        "the scene for high-Generation Kindred).",
    },
  },

  "retain-the-quick-blood": {
    slug: "retain-the-quick-blood",
    name: "Retain the Quick Blood",
    source: "V20 Anarchs Unbound",
    prereqs: { Celerity: 3 },
    anyOf: [{ Quietus: 3 }, { Protean: 3 }],
    action: {
      duration: "passive",
      description:
        "Blood spent on Celerity returns to your pool at 1 point per hour " +
        "instead of vanishing at sunrise (capped at your pool maximum).",
    },
  },

  "slenderman": {
    slug: "slenderman",
    name: "Slenderman",
    source: "V20 Anarchs Unbound",
    prereqs: { Auspex: 3, Obfuscate: 2 },
    action: {
      cost: { blood: 1 },
      duration: "instant",
      description:
        "Reflexively, at the moment you know a camera is on you: appear " +
        "in photos and recordings as a nondescript humanoid blur with no " +
        "identifying features.",
    },
  },

  "smiling-jacks-trick": {
    slug: "smiling-jacks-trick",
    name: "Smiling Jack's Trick",
    source: "V20 Anarchs Unbound",
    prereqs: { Dominate: 3, Obfuscate: 3 },
    action: {
      roll: { pool: "Manipulation+Performance", difficulty: 7 },
      duration: "hour",
      description:
        "Transpose your identity with another Kindred the subject can " +
        "see (contested vs. their Wits + Subterfuge, difficulty 7): the " +
        "Scourge chases your coterie-mate while you slip away.",
    },
  },

  "suck-it-up": {
    slug: "suck-it-up",
    name: "Suck It Up",
    source: "V20 Anarchs Unbound",
    prereqs: { Animalism: 1, Protean: 2 },
    regainBlood: 3,
    action: {
      duration: "instant",
      description:
        "Draw spilled vitae through your skin by touch: regain up to 3 " +
        "Blood (house cap; canon allows any spilled quantity up to your " +
        "pool maximum). Strips the ground clean.",
    },
  },

  "tenebrous-veil": {
    slug: "tenebrous-veil",
    name: "Tenebrous Veil",
    source: "V20 Anarchs Unbound",
    prereqs: { Obfuscate: 1, Obtenebration: 1 },
    action: {
      duration: "passive",
      description:
        "Bend a square foot of shadow or more around your body: remain " +
        "effectively unseen for as long as you stand motionless. No roll " +
        "necessary.",
    },
  },

  "the-humberside-panic": {
    slug: "the-humberside-panic",
    name: "The Humberside Panic",
    source: "V20 Anarchs Unbound",
    prereqs: { Celerity: 1, Thaumaturgy: 1 },
    action: {
      cost: { blood: 1 },
      duration: "turn",
      description:
        "Share your speed: per turn, pay 1 Blood plus 1 per coterie " +
        "member granted Celerity benefits as if they possessed it " +
        "themselves (they must have tasted your vitae before).",
    },
  },
};
