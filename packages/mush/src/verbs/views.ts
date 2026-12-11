import { addCmd } from "../commands/addCmd.ts";
import type { IDBObj, IUrsamuSDK } from "../commands/types.ts";
import { prefersUiLayout } from "./look-ui.ts";
import {
  collapsePreview,
  cutWithDots,
  formatParagraphs,
  listViews,
  matchView,
  parseViewName,
  renderViewRead,
  renderViewsList,
  TEXT_MAX,
} from "./views-format.ts";

export { hasViews, viewsAvailableLine } from "./views-format.ts";

function canSeeDark(actor: IDBObj): boolean {
  return (
    actor.flags.has("wizard") ||
    actor.flags.has("admin") ||
    actor.flags.has("superuser") ||
    actor.flags.has("staff") ||
    actor.flags.has("storyteller")
  );
}

function isStaff(actor: IDBObj): boolean {
  return (
    actor.flags.has("admin") ||
    actor.flags.has("wizard") ||
    actor.flags.has("superuser")
  );
}

function stripColor(s: string): string {
  return s.replace(/%c[a-zA-Z]/g, "");
}

function displayFullName(u: IUrsamuSDK, target: IDBObj): string {
  const raw = u.util.displayName
    ? String(u.util.displayName(target, u.me) || "").trim()
    : "";
  return raw || String(target.state?.name ?? target.name ?? "Unknown");
}

function displayFirstName(fullName: string): string {
  const plain = stripColor(fullName).trim();
  return plain.split(/\s+/)[0] || plain || "Someone";
}

async function canSeeTarget(
  u: IUrsamuSDK,
  actor: IDBObj,
  target: IDBObj,
): Promise<boolean> {
  if (!target.flags.has("dark")) return true;
  if (target.id === actor.id) return true;
  if (canSeeDark(actor)) return true;
  return await u.canEdit(actor, target);
}

async function resolveReadTarget(
  u: IUrsamuSDK,
  charArg: string,
): Promise<{ target: IDBObj; isRoom: boolean } | null> {
  const q = charArg.trim();
  if (!q || q.toLowerCase() === "here") {
    if (!(await canSeeTarget(u, u.me, u.here))) {
      u.send("I can't find that here.");
      return null;
    }
    return { target: u.here, isRoom: true };
  }
  if (q.toLowerCase() === "me") {
    return { target: u.me, isRoom: false };
  }
  const found = await u.util.target(u.me, q);
  if (!found || (found.location !== u.here.id && found.id !== u.me.id)) {
    u.send("I can't find that here.");
    return null;
  }
  if (!(await canSeeTarget(u, u.me, found))) {
    u.send("I can't find that here.");
    return null;
  }
  return { target: found, isRoom: false };
}

async function resolveWriteTarget(
  u: IUrsamuSDK,
  ref: string,
): Promise<IDBObj | null> {
  const q = ref.trim().toLowerCase();
  if (q === "me") return u.me;
  if (q === "here") {
    if (!(await u.canEdit(u.me, u.here))) {
      u.send("You can't set views here.");
      return null;
    }
    return u.here;
  }
  if (!isStaff(u.me)) {
    u.send("You can't set views here.");
    return null;
  }
  const found = await u.util.target(u.me, ref.trim(), true);
  if (!found) {
    u.send("I can't find that here.");
    return null;
  }
  return found;
}

function notFoundMsg(
  isRoom: boolean,
  first: string,
  input: string,
): string {
  if (isRoom) {
    return `There's no view called '${input}' here. ` +
      "Type '+views' to see them.";
  }
  return `${first} has no view called '${input}'. ` +
    `Type '+views ${first}' to see them.`;
}

function getViewNamesMap(obj: IDBObj): Record<string, string> {
  const bag = (obj as { data?: { viewNames?: Record<string, string> } }).data;
  const raw =
    (obj.state?.viewNames as Record<string, string> | undefined) ??
    bag?.viewNames;
  return raw && typeof raw === "object" ? { ...raw } : {};
}

export async function execViewsList(u: IUrsamuSDK): Promise<void> {
  const charArg = (u.cmd.args[0] ?? "").trim();
  const resolved = await resolveReadTarget(u, charArg);
  if (!resolved) return;

  const { target, isRoom } = resolved;
  const fullName = displayFullName(u, target);
  const first = displayFirstName(fullName);
  const views = listViews(target);

  if (views.length === 0) {
    u.send(isRoom ? "There are no views here." : `${first} has no views.`);
    return;
  }

  if (prefersUiLayout(u)) {
    const cmdTarget = isRoom ? "here" : first;
    u.ui.layout({
      components: [
        { type: "header", title: `Views: ${fullName}` },
        {
          type: "entity-list",
          items: views.map((v) => ({
            id: v.attrName,
            label: v.displayName,
            sublabel: cutWithDots(collapsePreview(v.text), 51),
            action: { cmd: `+view ${cmdTarget}/${v.displayName}` },
          })),
        },
      ],
      meta: { type: "views", targetId: target.id, isRoom },
    });
    return;
  }

  u.send(renderViewsList(fullName, views, isRoom ? null : first));
}

async function handleViewRead(
  u: IUrsamuSDK,
  rest: string,
): Promise<void> {
  const slash = rest.indexOf("/");
  const charArg = slash === -1 ? "" : rest.slice(0, slash).trim();
  const viewArg = slash === -1 ? rest.trim() : rest.slice(slash + 1).trim();
  if (!viewArg) {
    u.send("Usage: +view [<character>/]<name>");
    return;
  }

  const resolved = await resolveReadTarget(u, charArg);
  if (!resolved) return;

  const { target, isRoom } = resolved;
  const fullName = displayFullName(u, target);
  const first = displayFirstName(fullName);
  const hit = matchView(listViews(target), viewArg);
  if (!hit) {
    u.send(notFoundMsg(isRoom, first, viewArg));
    return;
  }

  const title = isRoom ? hit.displayName : `${fullName}: ${hit.displayName}`;
  if (prefersUiLayout(u)) {
    const body = formatParagraphs(hit.text)
      .map((p) => p.replace(/^ {2}/gm, ""))
      .join("\n\n");
    u.ui.layout({
      components: [
        { type: "header", title },
        { type: "text", content: body },
      ],
      meta: { type: "view", targetId: target.id, view: hit.attrName },
    });
    return;
  }

  u.send(renderViewRead(title, hit.text));
}

async function handleViewSet(u: IUrsamuSDK, rest: string): Promise<void> {
  const eq = rest.indexOf("=");
  if (eq === -1) {
    u.send("Usage: +view/set <me|here>/<name>=<text>");
    return;
  }
  const left = rest.slice(0, eq).trim();
  const text = rest.slice(eq + 1).trim();
  const slash = left.indexOf("/");
  if (slash === -1) {
    u.send("Usage: +view/set <me|here>/<name>=<text>");
    return;
  }

  const targetRef = left.slice(0, slash).trim();
  const rawName = left.slice(slash + 1).trim();
  const target = await resolveWriteTarget(u, targetRef);
  if (!target) return;

  const parsed = parseViewName(rawName);
  if (!parsed) {
    u.send("View names may use letters, digits, spaces, ' and - (max 30).");
    return;
  }
  if (!text) {
    u.send("Usage: +view/set <me|here>/<name>=<text>");
    return;
  }
  if (text.length > TEXT_MAX) {
    u.send(
      `Views can be up to ${TEXT_MAX} characters (yours is ${text.length}).`,
    );
    return;
  }

  await u.attr.set(target.id, parsed.attrName, text);
  const names = getViewNamesMap(target);
  names[parsed.attrName] = parsed.displayName;
  await u.db.modify(target.id, "$set", { "data.viewNames": names });
  u.send(`%cgView set:%cn ${parsed.displayName}`);
}

async function handleViewClear(u: IUrsamuSDK, rest: string): Promise<void> {
  const slash = rest.indexOf("/");
  if (slash === -1) {
    u.send("Usage: +view/clear <me|here>/<name>");
    return;
  }
  const targetRef = rest.slice(0, slash).trim();
  const rawName = rest.slice(slash + 1).trim();
  const target = await resolveWriteTarget(u, targetRef);
  if (!target) return;

  const isRoom = target.id === u.here.id;
  const first = displayFirstName(displayFullName(u, target));
  const hit = matchView(listViews(target), rawName);
  if (!hit) {
    u.send(notFoundMsg(isRoom, first, rawName));
    return;
  }

  await u.attr.clear(target.id, hit.attrName);
  const names = getViewNamesMap(target);
  if (hit.attrName in names) {
    delete names[hit.attrName];
    await u.db.modify(target.id, "$set", { "data.viewNames": names });
  }
  u.send(`%cgView removed:%cn ${hit.displayName}`);
}

export async function execView(u: IUrsamuSDK): Promise<void> {
  const sw = (u.cmd.args[0] ?? "").toLowerCase().trim();
  const rest = (u.cmd.args[1] ?? "").trim();
  if (!sw) return await handleViewRead(u, rest);
  if (sw === "set") return await handleViewSet(u, rest);
  if (sw === "clear") return await handleViewClear(u, rest);
  u.send("Usage: +view[/set|/clear] <target>/<name>[=<text>]");
}

addCmd({
  name: "+views",
  pattern: /^\+views(?:\s+(.*))?$/i,
  lock: "connected",
  category: "General",
  help: `+views [<character>]  - List views on a room or character.

Examples:
  +views            List views on the current room.
  +views Delphine   List views on Delphine.`,
  exec: execViewsList,
});

addCmd({
  name: "+view",
  pattern: /^\+view(?:\/(\S+))?(?:\s+(.*))?$/i,
  lock: "connected",
  category: "General",
  help: `+view[/set|/clear] [<target>/]<name>[=<text>]  - Read or edit views.

Switches:
  /set     Create or replace a view on me or here.
  /clear   Remove a view from me or here.

Examples:
  +view Rothko Room               Read a room view.
  +view Delphine/Tattoo           Read a character's view.
  +view/set me/Tattoo=Ink...      Set a view on yourself.
  +view/clear me/Tattoo           Remove a view from yourself.`,
  exec: execView,
});
