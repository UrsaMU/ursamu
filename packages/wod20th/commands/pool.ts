// commands/pool.ts -- +rage, +gnosis, and +willpower pool spend/regain/set commands.
//
// Pattern: ^\+(rage|gnosis|willpower)(?:\/(\S+))?\s*(.*)
//   args[0] = pool name ("rage" | "gnosis" | "willpower")
//   args[1] = switch    (undefined | "spend" | "regain" | "set")
//   args[2] = rest      (amount, or "<amount> <target>" for /set)
//
// Switches:
//   (none)      Show current/permanent.
//   /spend N    Decrement current; rejects if insufficient.
//   /regain N   Increment current; capped at permanent.
//   /set N tgt  Staff-only -- set permanent rating; emits stat:changed and
//               writes a stat log entry. Caps at POOL_CAP (10).
import { addCmd } from "@ursamu/ursamu";
import type { IUrsamuSDK } from "@ursamu/ursamu";
import { findByPlayer, saveChar } from "../db/charDb.ts";
import { type Pool, POOL_CAP, regainPool, spendPool } from "../core/pools.ts";
import { frenzyBlockMessage } from "../core/frenzyGate.ts";
import { emitPoolRegained, emitPoolSpent, emitStatChanged } from "../hooks.ts";
import { caernBonus, caernIdForRoom } from "../core/caern.ts";
import { findCaernById } from "../db/caernDb.ts";
import { isStaff } from "../core/isStaff.ts";

/** Capitalize a pool name for player-facing messages. */
function label(pool: Pool): string {
  return pool[0].toUpperCase() + pool.slice(1);
}

type PoolChar = {
  rage?: number;
  gnosis?: number;
  willpower?: number;
  rageCurrent?: number;
  gnosisCurrent?: number;
  willpowerCurrent?: number;
};

/** Read the (permanent, current) pair for `pool` from a character record. */
function readCurrent(
  char: PoolChar,
  pool: Pool,
): { permanent: number | undefined; current: number } {
  if (pool === "rage") {
    const permanent = char.rage;
    return { permanent, current: char.rageCurrent ?? permanent ?? 0 };
  }
  if (pool === "gnosis") {
    const permanent = char.gnosis;
    return { permanent, current: char.gnosisCurrent ?? permanent ?? 0 };
  }
  // willpower (blood is NOT handled by makePoolCmd)
  const permanent = char.willpower;
  return { permanent, current: char.willpowerCurrent ?? permanent ?? 0 };
}

/** Write permanent rating for a makePoolCmd pool. */
function setPermanent(char: PoolChar, pool: Pool, n: number): void {
  if (pool === "rage") char.rage = n;
  else if (pool === "gnosis") char.gnosis = n;
  else if (pool === "willpower") char.willpower = n;
}

/** Write current rating for a makePoolCmd pool. */
function setCurrent(char: PoolChar, pool: Pool, n: number): void {
  if (pool === "rage") char.rageCurrent = n;
  else if (pool === "gnosis") char.gnosisCurrent = n;
  else if (pool === "willpower") char.willpowerCurrent = n;
}

/** Read permanent rating for emit payloads / oldValue. */
function readPermanent(char: PoolChar, pool: Pool): number | undefined {
  if (pool === "rage") return char.rage;
  if (pool === "gnosis") return char.gnosis;
  if (pool === "willpower") return char.willpower;
  return undefined;
}

/** Read current rating (may be undefined if never spent). */
function readCurrentRaw(char: PoolChar, pool: Pool): number | undefined {
  if (pool === "rage") return char.rageCurrent;
  if (pool === "gnosis") return char.gnosisCurrent;
  if (pool === "willpower") return char.willpowerCurrent;
  return undefined;
}

/** Parse a positive integer; returns null on any failure. */
function parsePositiveInt(s: string): number | null {
  if (!/^\d+$/.test(s.trim())) return null;
  const n = parseInt(s, 10);
  return n > 0 ? n : null;
}

/**
 * Build and register a pool command. Rage/gnosis/willpower share one executor
 * branching on `args[0]` to keep the switch handling and help formatting in
 * one place. Blood is NOT registered here.
 */
function makePoolCmd(pool: "rage" | "gnosis" | "willpower"): void {
  const upper = label(pool);
  const example = pool === "rage"
    ? "frenzy"
    : pool === "gnosis"
    ? "step sideways"
    : "resist or power a gift";

  addCmd({
    name: `+${pool}`,
    pattern: new RegExp(`^\\+(${pool})(?:\\/(\\S+))?\\s*(.*)`, "i"),
    lock: "connected",
    category: pool === "willpower" ? "Character" : "Werewolf",
    help: `+${pool}[/switch] [<args>]  -- View or change your ${upper} pool.

SYNTAX
  +${pool}                  Show your current / permanent ${upper}.
  +${pool}/spend <n>        Spend <n> points (e.g. ${example}).
  +${pool}/regain <n>       Regain <n> points; capped at permanent.
  +${pool}/set <n> <tgt>    Staff only: set permanent rating (max ${POOL_CAP}).

EXAMPLES
  +${pool}              Show pool.
  +${pool}/spend 1      Spend 1 ${upper}.
  +${pool}/regain 2     Regain 2 ${upper}.

SEE ALSO: +help ${pool}`,

    exec: async (u: IUrsamuSDK) => {
      const sw = (u.cmd.args[1] ?? "").toLowerCase().trim();
      const rest = u.util.stripSubs(u.cmd.args[2] ?? "").trim();

      // -- /set (staff only) -------------------------------------------------
      if (sw === "set") {
        if (!isStaff(u)) {
          u.send("%crPermission denied.%cn");
          return;
        }
        const parts = rest.split(/\s+/);
        if (parts.length < 2) {
          u.send(`Usage: +${pool}/set <n> <target>`);
          return;
        }
        const n = parsePositiveInt(parts[0]);
        if (n === null || n > POOL_CAP) {
          u.send(`Permanent ${upper} must be 1-${POOL_CAP}.`);
          return;
        }
        const targetName = parts.slice(1).join(" ");
        const target = await u.util.target(u.me, targetName, true);
        if (!target) {
          u.send("Target not found.");
          return;
        }
        if (!(await u.canEdit(u.me, target))) {
          u.send("%crPermission denied.%cn");
          return;
        }
        const char = await findByPlayer(target.id);
        if (!char) {
          u.send(
            `${u.util.displayName(target, u.me)} has no character on file.`,
          );
          return;
        }

        const oldValue = readPermanent(char, pool);
        setPermanent(char, pool, n);

        // Clamp current down to new permanent if we lowered the cap.
        const cur = readCurrentRaw(char, pool);
        if (cur !== undefined && cur > n) {
          setCurrent(char, pool, n);
        }

        (char.statLog ??= []).push({
          staffId: u.me.id,
          trait: pool,
          old: oldValue,
          new: n,
          ts: Date.now(),
        });

        await saveChar(char);

        emitStatChanged({
          staffId: u.me.id,
          targetId: target.id,
          charId: char.id,
          trait: pool,
          old: oldValue,
          newVal: n,
        });

        u.send(
          `%chStat set:%cn ${
            u.util.displayName(target, u.me)
          } / ${pool} = ${n} ` +
            `(was: ${oldValue ?? "unset"})`,
        );
        return;
      }

      // -- All remaining switches act on the actor's own sheet ---------------
      const char = await findByPlayer(u.me.id);
      if (!char) {
        u.send("No character on file.");
        return;
      }

      // -- (no switch) -- show --------------------------------------------
      if (!sw || sw === "show") {
        const { permanent, current } = readCurrent(char, pool);
        if (permanent === undefined) {
          u.send(`You have no ${upper} pool.`);
          return;
        }
        u.send(`${upper}: ${current}/${permanent}`);
        return;
      }

      // -- /spend ------------------------------------------------------------
      if (sw === "spend") {
        const amount = parsePositiveInt(rest);
        if (amount === null) {
          u.send(`Usage: +${pool}/spend <positive integer>`);
          return;
        }
        // Frenzy locks gift fuel (gnosis). Rage is the fuel of frenzy itself.
        if (pool === "gnosis") {
          const block = frenzyBlockMessage(char, "spend Gnosis");
          if (block) {
            u.send(block);
            return;
          }
        }
        const result = spendPool(char, pool, amount);
        if (!result.ok || result.remaining === undefined) {
          u.send(`%cr${result.message}%cn`);
          return;
        }
        setCurrent(char, pool, result.remaining);
        await saveChar(char);

        u.send(result.message);
        emitPoolSpent({
          playerId: u.me.id,
          charId: char.id,
          pool,
          amount,
          remaining: result.remaining,
          permanent: readPermanent(char, pool) ?? 0,
        });
        return;
      }

      // -- /regain -----------------------------------------------------------
      if (sw === "regain") {
        const baseAmount = parsePositiveInt(rest);
        if (baseAmount === null) {
          u.send(`Usage: +${pool}/regain <positive integer>`);
          return;
        }
        // Caern bonus: if we're regaining Gnosis in a caern-bound room, the
        // canonical-spirit caern multiplies the amount by its gnosisRate.
        let amount = baseAmount;
        let caernNote = "";
        if (pool === "gnosis") {
          // deno-lint-ignore no-explicit-any
          const caernId = caernIdForRoom((u as any).here ?? undefined);
          if (caernId) {
            const caern = await findCaernById(caernId);
            const bonus = caernBonus(char, caern);
            if (bonus.gnosisRate && bonus.gnosisRate > 1) {
              const boosted = Math.floor(baseAmount * bonus.gnosisRate);
              if (boosted > baseAmount) {
                amount = boosted;
                caernNote = ` %cy(caern bonus: ${baseAmount} -> ${amount})%cn`;
              }
            }
          }
        }
        const result = regainPool(char, pool, amount);
        if (!result.ok || result.current === undefined) {
          u.send(`%cr${result.message}%cn`);
          return;
        }
        setCurrent(char, pool, result.current);
        await saveChar(char);

        u.send(result.message + caernNote);
        emitPoolRegained({
          playerId: u.me.id,
          charId: char.id,
          pool,
          amount,
          remaining: result.current,
          permanent: readPermanent(char, pool) ?? 0,
        });
        return;
      }

      u.send(`Unknown switch /${sw}. Try +help ${pool}.`);
    },
  });
}

makePoolCmd("rage");
makePoolCmd("gnosis");
makePoolCmd("willpower");
