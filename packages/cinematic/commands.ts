/** Command registrations for the Cinematic package. */
import { buildChargenCmd } from "./commands/chargen.ts";
import { buildCgCmd } from "./commands/cg.ts";
import { buildManeuversCmd, buildRollCmds } from "./commands/roll.ts";
import { buildBackgroundCmds } from "./commands/background.ts";
import { buildGearCmd } from "./commands/gear.ts";
import { buildWieldCmd } from "./commands/wield.ts";
import { buildSupernaturalCmds } from "./commands/supernatural.ts";
import { buildVampireCmds } from "./commands/vampire.ts";
import { buildVampirePowerCmds } from "./commands/vampire-powers.ts";
import { buildAttackCmd } from "./commands/attack.ts";
import { buildCatalogAliases } from "./commands/aliases.ts";
import { buildSenseCmds } from "./commands/sense.ts";
import { buildSheetCmd } from "./commands/sheet.ts";
import { buildStatCmds } from "./commands/stats.ts";
import { buildGiftCmds } from "./commands/gifts.ts";
import { buildCombatCmds } from "./commands/combat.ts";
import { buildMagicCmds } from "./commands/magic.ts";
import { buildInjuryCmds } from "./commands/injury.ts";

export function registerCommands(): void {
  buildChargenCmd();
  buildCgCmd();
  buildStatCmds();
  buildGiftCmds();
  buildCombatCmds();
  buildMagicCmds();
  buildSheetCmd();
  buildRollCmds();
  buildManeuversCmd();
  buildBackgroundCmds();
  buildInjuryCmds();
  buildGearCmd();
  buildWieldCmd();
  buildSupernaturalCmds();
  buildVampireCmds();
  buildVampirePowerCmds();
  buildAttackCmd();
  buildCatalogAliases();
  buildSenseCmds();
}

registerCommands();
