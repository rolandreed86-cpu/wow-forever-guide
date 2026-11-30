/**
 * Where an item comes from and how quickly you can get it while levelling.
 *
 * Quest rewards and dungeon drops are the fast routes: you get them on the way to the next level.
 * Crafted, reputation and vendor gear, and rare world drops, take a detour, so the levelling
 * planner leaves them out unless you ask for them.
 *
 * Verified Forever data comes first (Forever Companion dungeon loot tables and quest rewards),
 * then the item database's own source text ("Quest: Name (lvl 30, Zone, Alliance; from ...)").
 */
import type { KbItem, KbQuest } from "./kb";
import type { DungeonDetail, Quest } from "./types";

export type Route =
  | {
    kind: "dungeon"; dungeon: string; dungeonId: string; boss: string; minLevel: number; maxLevel: number; access: string; trash: boolean;
    /** Zone and entrance, to say where to go. */
    zone?: string | null; entrance?: string | null;
  }
  | {
    kind: "quest"; quest: string; level: number; minLevel: number; zone: string | null; faction: string | null; dungeon: string | null;
    classes?: string[] | null;
    /** Who starts it and where, what it asks, and the quests before it in its chain. */
    giver?: string | null; location?: string | null; objective?: string | null; chain?: string[] | null; url?: string | null;
  }
  | { kind: "crafted"; profession: string; skill: number }
  | { kind: "reputation"; rep: string }
  | { kind: "vendor" }
  | { kind: "world" }
  | { kind: "raid" }
  | { kind: "other" };

export type RouteKind = Route["kind"];

export const ROUTE_LABEL: Record<RouteKind, string> = {
  dungeon: "Dungeon", quest: "Quest", crafted: "Crafted", reputation: "Reputation", vendor: "Vendor",
  world: "World drop", raid: "Raid", other: "Other",
};

/** Routes you pick up while levelling, without farming or grinding. */
export const FAST_ROUTES: RouteKind[] = ["quest", "dungeon"];

const RAID_NAMES = [
  "Molten Core", "Blackwing Lair", "Zul'Gurub", "Ruins of Ahn'Qiraj", "Temple of Ahn'Qiraj", "Ahn'Qiraj",
  "Naxxramas", "Onyxia's Lair", "Barrow Deeps", "Hyjal Summit",
];

export interface RouteIndex {
  get(item: KbItem): Route;
}

/** "Quest: The Boar Hunter (lvl 3, Coldridge Valley, Alliance; from Talin ...)" → level, zone and faction. */
export function parseQuestSource(src: string): { quest: string; level: number; zone: string | null; faction: string | null } | null {
  const m = src.match(/Quest: ([^(;|]+?) \(lvl (\d+)(?:, ([^,;)]+))?(?:, (Alliance|Horde|Both))?/);
  if (!m) return null;
  return { quest: m[1].trim(), level: parseInt(m[2], 10), zone: m[3]?.trim() ?? null, faction: m[4]?.toLowerCase() ?? null };
}

function fromKb(item: KbItem): Route {
  const src = item.source ?? "";
  if (RAID_NAMES.some((r) => src.includes(r))) return { kind: "raid" };
  if (item.rep) return { kind: "reputation", rep: item.rep };
  const craft = src.match(/Crafted: ([A-Za-z ]+?) (\d+)/);
  if (item.sourceTypes.includes("crafted") && craft) return { kind: "crafted", profession: craft[1], skill: parseInt(craft[2], 10) };
  if (item.sourceTypes.includes("quest")) {
    const q = parseQuestSource(src);
    if (q) return { kind: "quest", ...q, minLevel: Math.max(1, q.level - 5), dungeon: null };
  }
  if (item.sourceTypes.includes("vendor")) return { kind: "vendor" };
  if (item.sourceTypes.includes("drop")) return { kind: "world" };
  return { kind: "other" };
}

/**
 * Build the lookup from Forever Companion's dungeon details (loot and quests) plus its quest list,
 * and the item database's class quests (hunter quest rewards and the like).
 */
export function buildRouteIndex(
  details: Record<string, DungeonDetail> | undefined, quests: Quest[] | undefined, classQuests: KbQuest[] = [],
): RouteIndex {
  const map = new Map<number, Route>();
  for (const d of Object.values(details ?? {})) {
    for (const l of d.loot ?? []) {
      if (!map.has(l.itemId)) {
        map.set(l.itemId, {
          kind: "dungeon", dungeon: d.name, dungeonId: d.id, boss: l.source, minLevel: d.minLevel, maxLevel: d.maxLevel,
          access: d.access ?? "both", trash: /trash/i.test(l.source ?? ""), zone: d.zone || null, entrance: d.entrance || null,
        });
      }
    }
  }
  const allQuests = [...(quests ?? []), ...Object.values(details ?? {}).flatMap((d) => d.quests ?? [])];
  for (const q of allQuests) {
    for (const it of q.rewards?.items ?? []) {
      const prev = map.get(it.id);
      // Keep the easiest quest when several give the same item; a dungeon drop stays a dungeon drop.
      if (prev && (prev.kind === "dungeon" || (prev.kind === "quest" && prev.level <= q.level))) continue;
      map.set(it.id, {
        kind: "quest", quest: q.name, level: q.level, minLevel: q.minLevel, zone: q.zone ?? q.location ?? null,
        faction: q.faction, dungeon: q.dungeon?.name ?? null, classes: q.classes?.map((c) => c.toLowerCase()) ?? null,
        giver: q.giver, location: q.location, objective: q.objective,
        chain: q.prerequisites?.length ? q.prerequisites.map((alts) => alts.map((a) => a.name).join(" or ")) : null,
        url: q.wowhead || null,
      });
    }
  }
  for (const q of classQuests) {
    if (!q.classes?.length) continue;
    for (const id of q.rewards) {
      const prev = map.get(id);
      if (prev && (prev.kind === "dungeon" || (prev.kind === "quest" && prev.level <= q.level))) continue;
      const faction = q.faction?.toLowerCase() ?? null;
      // Tier tokens from a raid (Naxxramas and the like) are raid loot, whatever quest hands them in.
      if (q.zone && RAID_NAMES.some((r) => q.zone!.includes(r))) { map.set(id, { kind: "raid" }); continue; }
      // Class quests are often filed under the class ("Hunter") instead of a zone.
      const zone = q.zone && !q.classes.some((c) => c.toLowerCase() === q.zone!.toLowerCase()) ? q.zone : null;
      map.set(id, {
        kind: "quest", quest: q.name, level: q.level, minLevel: q.req || Math.max(1, q.level - 5), zone,
        faction: faction === "alliance" || faction === "horde" ? faction : null, dungeon: null, classes: q.classes.map((c) => c.toLowerCase()),
        giver: q.from, location: null, objective: null, chain: null, url: `https://www.wowhead.com/forever/quest=${q.id}`,
      });
    }
  }
  return {
    get: (item) => {
      const r = map.get(item.id);
      // A few loot tables list gear the item database only knows as crafted (the Leatherworking helms); trust the database there.
      if (r?.kind === "dungeon" && item.sourceTypes.includes("crafted") && !/\bDrop\b/.test(item.source ?? "")) return fromKb(item);
      return r ?? fromKb(item);
    },
  };
}

/**
 * Can you reasonably get this at this level? Quests up to 2 levels above you; dungeons once you're within 2 of their minimum.
 * Random drops from dungeon trash are left out unless asked for, since you can't count on them. Raid loot waits for level 60.
 */
export function reachable(route: Route, level: number, faction?: "alliance" | "horde", includeTrash = false): boolean {
  if (route.kind === "quest") {
    if (faction && route.faction && route.faction !== "both" && route.faction !== faction) return false;
    return route.level <= level + 2;
  }
  if (route.kind === "dungeon") {
    if (route.trash && !includeTrash) return false;
    if (faction && route.access && route.access !== "both" && route.access !== faction) return false;
    return route.minLevel <= level + 2;
  }
  // Raids are level 60 content (and Forever's open on 9 Dec 2026).
  if (route.kind === "raid") return level >= 60;
  return true;
}

/** Short "where from" text for a pick. */
export function routeText(route: Route): string {
  switch (route.kind) {
    case "dungeon": return `${route.trash ? "Random trash drop" : route.boss}, ${route.dungeon} (${route.minLevel}–${route.maxLevel})`;
    case "quest": {
      const cls = route.classes?.length === 1 ? `${route.classes[0][0].toUpperCase()}${route.classes[0].slice(1)} quest: ` : "";
      return `${cls}${route.quest} (level ${route.level}${route.dungeon ? `, ${route.dungeon}` : route.zone ? `, ${route.zone}` : ""})`;
    }
    case "crafted": return `${route.profession} ${route.skill}`;
    case "reputation": return route.rep;
    case "world": return "Auction House (binds when equipped) or a lucky drop";
    default: return ROUTE_LABEL[route.kind];
  }
}

/** Step-by-step "how to get it" lines for an item, from its route and the item database's source text. */
export function howToGet(route: Route, item: KbItem): string[] {
  const src = (item.source ?? "").split("|")[0].trim();
  switch (route.kind) {
    case "dungeon": {
      const where = [route.zone, route.entrance && route.entrance !== route.zone ? route.entrance : null].filter(Boolean).join(", ");
      return [
        route.trash ? `Random drop from trash mobs in ${route.dungeon}.` : `Drops from ${route.boss.split(" / ").join(", or ")} in ${route.dungeon}.`,
        `Dungeon for levels ${route.minLevel}–${route.maxLevel}${where ? `; the entrance is in ${where}` : ""}${route.access && route.access !== "both" ? ` (${route.access} only)` : ""}.`,
      ];
    }
    case "quest": {
      const who = route.classes?.length === 1 ? `${route.classes[0][0].toUpperCase()}${route.classes[0].slice(1)} class quest` : "Quest";
      const lines = [`${who} reward: ${route.quest} (level ${route.level}, can start at ${route.minLevel}).`];
      const where = route.location ?? route.dungeon ?? route.zone;
      if (route.giver) lines.push(`Starts with ${route.giver}${where ? ` in ${where}` : ""}.`);
      else if (where) lines.push(`Starts in ${where}.`);
      if (route.chain?.length) lines.push(`Do first: ${route.chain.join(", then ")}.`);
      if (route.objective) lines.push(route.objective);
      return lines;
    }
    case "world":
      return [
        `${item.bind === "Binds when equipped" ? "Binds when equipped, so look for it on the Auction House." : "World drop."}`,
        ...(src ? [`Drops from: ${src.replace(/^Drop: /, "")}`] : []),
      ];
    case "crafted": return [`Crafted with ${route.profession} ${route.skill}${item.bind === "Binds when equipped" ? ", or bought on the Auction House" : ""}.`];
    case "vendor": return [src ? src.replace(/^Vendor: /, "Sold by ") : "Sold by a vendor."];
    case "reputation": return [`Reputation reward: ${route.rep}.`];
    case "raid": return [src ? `Raid: ${src.replace(/^(Drop|Quest): /, "")}` : "Raid loot."];
    default: return src ? [src] : [];
  }
}
