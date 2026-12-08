/**
 * @module routes/auth
 *
 * Authentication REST endpoints: POST /api/v1/login, /api/v1/register,
 * /api/v1/reset-password.
 *
 * Includes brute-force rate limiting per IP, constant-time token comparison
 * for reset flows, and input length guards.
 */

import { counters, dbojs, Obj } from "../world/dbobjs.ts";
import { createToken, getConfig, log } from "@ursamu/core";
import bcrypt from "bcrypt";

// ── helpers ───────────────────────────────────────────────────────────────────

const escRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ── brute-force protection ────────────────────────────────────────────────────

const loginAttempts = new Map<string, { count: number; resetAt: number }>();
export const MAX_TRACKED_IPS = 10_000;

function getMaxLoginAttempts(): number {
  return getConfig<number>("server.maxLoginAttempts", 10);
}
function getLoginWindowMs(): number {
  return getConfig<number>("server.loginWindowMs", 60_000);
}

function evictExpiredLoginAttempts(now: number): void {
  for (const [ip, entry] of loginAttempts) {
    if (now >= entry.resetAt) loginAttempts.delete(ip);
  }
}

function isLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const window = getLoginWindowMs();
  const entry = loginAttempts.get(ip);
  if (!entry || now >= entry.resetAt) {
    if (!entry) {
      evictExpiredLoginAttempts(now);
      if (loginAttempts.size >= MAX_TRACKED_IPS) return true;
    }
    loginAttempts.set(ip, { count: 1, resetAt: now + window });
    return false;
  }
  entry.count++;
  return entry.count > getMaxLoginAttempts();
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const window = getLoginWindowMs();
  const entry = loginAttempts.get(ip);
  if (!entry || now >= entry.resetAt) {
    if (!entry) {
      evictExpiredLoginAttempts(now);
      if (loginAttempts.size >= MAX_TRACKED_IPS) return;
    }
    loginAttempts.set(ip, { count: 1, resetAt: now + window });
  } else {
    entry.count++;
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of loginAttempts) {
    if (now >= entry.resetAt) loginAttempts.delete(ip);
  }
}, getLoginWindowMs());

// ── input limits ──────────────────────────────────────────────────────────────

const MIN_PASSWORD = 8;
const MAX_USERNAME = 64;
const MAX_PASSWORD = 512;
const MAX_EMAIL = 254;

/** bcrypt modular crypt format ($2a$ / $2b$ / $2y$). */
function isBcryptHash(stored: string): boolean {
  return /^\$2[aby]\$\d{2}\$/.test(stored);
}

/**
 * Verify password against stored value.
 * Supports bcrypt hashes and legacy plaintext (pre-hash imports).
 * Returns "legacy" when plaintext matched so callers can re-hash.
 */
async function verifyStoredPassword(
  plain: string,
  stored: string,
): Promise<"bcrypt" | "legacy" | "fail"> {
  if (!stored) return "fail";
  if (isBcryptHash(stored)) {
    try {
      const ok = await bcrypt.compare(plain, stored);
      return ok ? "bcrypt" : "fail";
    } catch {
      // Corrupt / truncated hash — treat as fail (do not fall through
      // to plaintext equality against a $2a$ string).
      return "fail";
    }
  }
  // Constant-time-ish compare for short legacy secrets
  if (plain.length === stored.length) {
    let diff = 0;
    for (let i = 0; i < plain.length; i++) {
      diff |= plain.charCodeAt(i) ^ stored.charCodeAt(i);
    }
    if (diff === 0) return "legacy";
  } else if (plain === stored) {
    return "legacy";
  }
  return "fail";
}

// ── JSON helpers ──────────────────────────────────────────────────────────────

function jsonResp(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function rateLimitResp(message: string): Response {
  const retryAfter = Math.ceil(getLoginWindowMs() / 1_000).toString();
  return new Response(
    JSON.stringify({ error: message }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": retryAfter,
      },
    },
  );
}

// ── main handler ──────────────────────────────────────────────────────────────

export async function authHandler(
  req: Request,
  remoteAddr = "unknown",
): Promise<Response> {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const url = new URL(req.url);
  const isRegister = url.pathname.endsWith("/register");
  const isReset = url.pathname.endsWith("/reset-password");

  const trustedProxy = getConfig<boolean>("server.trustedProxy") ?? false;
  const clientIp = trustedProxy
    ? (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
      "unknown"
    : remoteAddr;

  // ── password reset ────────────────────────────────────────────────────────

  if (isReset) {
    if (isLoginRateLimited(clientIp)) {
      await log("warn", "RESET_RATE_LIMITED", { ip: clientIp });
      return rateLimitResp("Too many requests. Try again later.");
    }
    try {
      const { token, newPassword } = await req.json();
      if (!token || !newPassword) {
        return jsonResp({ error: "token and newPassword are required." }, 400);
      }
      if (
        typeof newPassword !== "string" || newPassword.length < MIN_PASSWORD ||
        newPassword.length > MAX_PASSWORD
      ) {
        return jsonResp({
          error:
            `Password must be between ${MIN_PASSWORD} and ${MAX_PASSWORD} characters.`,
        }, 400);
      }

      const user = await dbojs.queryOne({ "data.resetToken": token });

      // Constant-time comparison to avoid timing oracle on token length.
      const storedToken = (user?.data?.resetToken as string | undefined) ?? "";
      const enc = new TextEncoder();
      const maxLen = Math.max(storedToken.length, token.length);
      const storedBytes = enc.encode(storedToken.padEnd(maxLen, "\0"));
      const tokenBytes = enc.encode(token.padEnd(maxLen, "\0"));
      let _diff = 0;
      for (let i = 0; i < maxLen; i++) _diff |= storedBytes[i] ^ tokenBytes[i];
      _diff |= storedToken.length ^ token.length;
      const tokensMatch = _diff === 0;

      const expiry = user?.data?.resetTokenExpiry as number | undefined;
      const expired = !expiry || Date.now() > expiry;

      if (!user || !tokensMatch || expired) {
        if (user && expired) {
          delete user.data!.resetToken;
          delete user.data!.resetTokenExpiry;
          await dbojs.modify({ id: user.id }, "$set", { data: user.data });
        }
        return jsonResp({ error: "Invalid or expired reset token." }, 400);
      }

      const hashed = await bcrypt.hash(newPassword, 10);
      user.data!.password = hashed;
      delete user.data!.resetToken;
      delete user.data!.resetTokenExpiry;
      await dbojs.modify({ id: user.id }, "$set", { data: user.data });
      await log("info", "PASSWORD_RESET", { userId: user.id, ip: clientIp });
      return jsonResp({ message: "Password updated successfully." });
    } catch {
      return jsonResp({ error: "Invalid request." }, 400);
    }
  }

  // ── register / login ──────────────────────────────────────────────────────

  try {
    const body = await req.json() as Record<string, unknown>;
    // Accept `name` as alias for `username` (older / plugin UIs).
    const username = typeof body.username === "string"
      ? body.username
      : typeof body.name === "string"
      ? body.name
      : undefined;
    const password = typeof body.password === "string"
      ? body.password
      : undefined;
    const email = typeof body.email === "string" ? body.email : undefined;

    if (isRegister) {
      if (isLoginRateLimited(clientIp)) {
        await log("warn", "REGISTER_RATE_LIMITED", { ip: clientIp });
        return rateLimitResp("Too many requests. Try again later.");
      }
      if (!username || !password || !email) {
        return jsonResp({
          error: "Username, email, and password are required.",
        }, 400);
      }
      if (username.length > MAX_USERNAME) {
        return jsonResp({
          error: `Username must be ${MAX_USERNAME} characters or fewer.`,
        }, 400);
      }
      if (
        typeof password !== "string" || password.length < MIN_PASSWORD ||
        password.length > MAX_PASSWORD
      ) {
        return jsonResp({
          error:
            `Password must be between ${MIN_PASSWORD} and ${MAX_PASSWORD} characters.`,
        }, 400);
      }
      if (typeof email !== "string" || email.length > MAX_EMAIL) {
        return jsonResp({
          error: `Email must be ${MAX_EMAIL} characters or fewer.`,
        }, 400);
      }

      const existing = await dbojs.findOne({
        $or: [
          { "data.alias": new RegExp(`^${escRx(username)}$`, "i") },
          { "data.name": new RegExp(`^${escRx(username)}$`, "i") },
          { "data.email": new RegExp(`^${escRx(email)}$`, "i") },
        ],
      });

      if (existing) {
        recordLoginFailure(clientIp);
        return jsonResp({ error: "Username or email already taken." }, 409);
      }

      const counter = await counters.queryOne({ id: "objid" });
      const id = String((counter?.value ?? 0) + 1);
      await counters.modify({ id: "objid" }, "$set", {
        id: "objid",
        value: parseInt(id, 10),
      });

      const hashedPassword = await bcrypt.hash(password, 10);

      // First player on a fresh DB is superuser (web portal path —
      // telnet connect elevates the same way in verbs/auth).
      let flags = "player";
      try {
        const supers = await dbojs.find({
          flags: /superuser/i,
        });
        if (!supers || (Array.isArray(supers) && supers.length === 0)) {
          flags = "player superuser wizard admin";
        }
      } catch {
        /* keep player-only */
      }

      await dbojs.create(
        {
          id,
          // "connected" is session state — set on login, not at register.
          flags,
          data: {
            name: username,
            alias: username,
            email,
            password: hashedPassword,
            home: "1",
          },
          location: "1",
        } as Parameters<typeof dbojs.create>[0],
      );

      const token = await createToken({ id });
      return jsonResp({ token, id, name: username }, 201);
    } else {
      // LOGIN
      if (isLoginRateLimited(clientIp)) {
        await log("warn", "LOGIN_RATE_LIMITED", { ip: clientIp, username });
        return jsonResp(
          { error: "Too many login attempts. Try again later." },
          429,
        );
      }
      if (!username || !password) {
        return jsonResp(
          { error: "Username and password are required." },
          400,
        );
      }
      if (username.length > MAX_USERNAME) {
        return jsonResp(
          {
            error: `Username must be ${MAX_USERNAME} characters or fewer.`,
          },
          400,
        );
      }
      if (
        password.length < MIN_PASSWORD ||
        password.length > MAX_PASSWORD
      ) {
        return jsonResp({ error: "Invalid username or password." }, 401);
      }

      const ob = await dbojs.findOne({
        $or: [
          { "data.alias": new RegExp(`^${escRx(username)}$`, "i") },
          { "data.name": new RegExp(`^${escRx(username)}$`, "i") },
        ],
      });

      if (!ob) {
        recordLoginFailure(clientIp);
        await log("warn", "LOGIN_FAILED", { ip: clientIp, username });
        return jsonResp({ error: "Invalid username or password." }, 401);
      }

      const obj = new Obj().load(ob);
      obj.dbobj.data ||= {};
      const storedHash = (obj.dbobj.data.password as string | undefined) || "";

      const match = await verifyStoredPassword(password, storedHash);
      if (match === "fail") {
        recordLoginFailure(clientIp);
        await log("warn", "LOGIN_FAILED", { ip: clientIp, username });
        return jsonResp(
          { error: "Invalid username or password." },
          401,
        );
      }

      const id = String(obj.dbobj.id);

      // Upgrade legacy plaintext → bcrypt on successful web login
      // (telnet already accepted plain; HTTP only used bcrypt.compare).
      if (match === "legacy") {
        try {
          const hashed = await bcrypt.hash(password, 10);
          await dbojs.modify(
            { id },
            "$set",
            {
              "data.password": hashed,
            } as Parameters<typeof dbojs.modify>[2],
          );
          obj.dbobj.data.password = hashed;
          await log("info", "PASSWORD_UPGRADED", {
            id,
            username: String(obj.dbobj.data.name ?? username),
          });
        } catch (e: unknown) {
          // Login still succeeds; upgrade is best-effort
          await log("warn", "PASSWORD_UPGRADE_FAILED", {
            id,
            err: e instanceof Error ? e.message : String(e),
          });
        }
      }

      const token = await createToken({ id });
      // Include flags so clients can gate UI without a race on /me.
      const flagsRaw = obj.dbobj.flags as unknown;
      const flags = flagsRaw instanceof Set
        ? [...flagsRaw].map(String)
        : Array.isArray(flagsRaw)
        ? flagsRaw.map(String)
        : String(flagsRaw ?? "")
          .split(/[\s,|]+/)
          .filter(Boolean);
      return jsonResp({
        token,
        id,
        name: obj.dbobj.data.name || "Unknown",
        flags,
      });
    }
  } catch {
    return jsonResp({ error: "Internal server error." }, 500);
  }
}
