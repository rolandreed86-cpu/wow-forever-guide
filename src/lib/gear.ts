import type { ClassInfo, StatKey } from "@/data/classes";
import type { KbItem } from "./kb";
import { FAST_ROUTES, reachable, type Route, type RouteIndex, type RouteKind } from "./acquire";

export type SourceKind = "boss" | "quest" | "crafted" | "vendor" | "world" | "raid" | "other";

/** Classic raids that are not in WoW Forever yet, plus Forever's first raids (closed until 9 Dec 2026). */
const RAID_NAMES = [
  "Molten Core", "Blackwing Lair", "Zul'Gurub", "Ruins of Ahn'Qiraj", "Temple of Ahn'Qiraj", "Ahn'Qiraj",
  "Naxxramas", "Onyxia's Lair", "Barrow Deeps", "Hyjal Summit",
];

export function classifySource(src: string | null, types: string[]): SourceKind {
  if (!src) return "other";
  if (RAID_NAMES.some((r) => src.includes(r))) return "raid";
  if (types.includes("crafted")) return "crafted";
  if (types.includes("quest")) return "quest";
  if (types.includes("vendor")) return "vendor";
  if (types.includes("drop")) {
    // "Drop: Herod (lvl 40 elite, Scarlet Monastery, 25%)": a named source with a decent chance is farmable.
    const named = src.split("|")[0];
    const best = Math.max(0, ...[...named.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => parseFloat(m[1])));
    if (/elite/.test(named) && best >= 4) return "boss";
    if (best >= 8) return "boss";
    return "world";
  }
  return "other";
}

export const SOURCE_LABEL: Record<SourceKind, string> = {
  boss: "Dungeon or boss drop", quest: "Quest reward", crafted: "Crafted", vendor: "Vendor",
  world: "Rare world drop", raid: "Raid (not open yet)", other: "Other",
};

/** Paper-doll groups used by the gear planner. */
export const GEAR_SLOTS = [
  "Head", "Neck", "Shoulder", "Back", "Chest", "Wrist", "Hands", "Waist", "Legs", "Feet",
  "Finger", "Trinket", "Ranged",
] as const;

const JEWELRY = new Set(["Neck", "Finger", "Trinket", "Back"]);
const CASTER_OFFHAND = new Set(["priest", "mage", "warlock", "druid", "shaman", "paladin"]);
/** Weapon skills that need training at a level. */
const WEAPON_SKILL_LEVEL: Partial<Record<string, Record<string, number>>> = { hunter: { Polearm: 20 } };

export interface GearOptions {
  includeWorldDrops?: boolean;
  includeRaid?: boolean;
  includeCrafted?: boolean;
  /** Leave out gear bought with reputation. */
  excludeReputation?: boolean;
  /** Dual wield: leave two-handed weapons out. */
  noTwoHand?: boolean;
  /** Only these ranged weapon types (e.g. ["Gun"]). */
  rangedTypes?: string[];
  minQuality?: number;
  /** Hide quest rewards and drops that the source text marks as the other faction's. */
  faction?: "alliance" | "horde";
}

/** True unless the source only mentions the other faction. */
export function factionOk(src: string | null, faction?: "alliance" | "horde"): boolean {
  if (!src || !faction) return true;
  const own = faction === "horde" ? "Horde" : "Alliance";
  const other = faction === "horde" ? "Alliance" : "Horde";
  return !new RegExp(`\\b${other}\\b`).test(src) || new RegExp(`\\b(${own}|Both)\\b`).test(src);
}

const QUALITY_RANK: Record<string, number> = { poor: 0, common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5, artifact: 6, heirloom: 7 };

export function canUse(item: KbItem, cls: ClassInfo, level: number): boolean {
  if (item.itemClass !== "Armor" && item.itemClass !== "Weapon") return false;
  if (item.req > level) return false;
  if (item.classMask > 0 && (item.classMask & cls.maskBit) === 0) return false;
  if (item.quality === "artifact" || item.quality === "heirloom") return false;

  if (item.itemClass === "Armor") {
    if (item.slot === "Shirt" || item.slot === "Tabard" || item.subclass === "Cosmetic") return false;
    if (item.slot === "Relic") return false;
    if (item.slot === "Held In Off-hand") return CASTER_OFFHAND.has(cls.id);
    if (item.slot === "Shield") return cls.armor.Shield !== undefined && level >= cls.armor.Shield;
    if (JEWELRY.has(item.slot) || item.subclass === "Miscellaneous") return true;
    const unlock = cls.armor[item.subclass];
    return unlock !== undefined && level >= unlock;
  }

  // Weapons
  if (item.slot === "Ranged" || item.slot === "Thrown") return cls.ranged.includes(item.subclass);
  if (!cls.weapons.includes(item.subclass)) return false;
  const skillLevel = WEAPON_SKILL_LEVEL[cls.id]?.[item.subclass];
  if (skillLevel && level < skillLevel) return false;
  if (item.slot === "Off Hand") return cls.canDualWield !== null && level >= cls.canDualWield;
  return true;
}

export function scoreItem(item: KbItem, cls: ClassInfo): number {
  let score = 0;
  for (const [k, v] of Object.entries(item.stats)) score += (cls.weights[k as StatKey] ?? 0) * (v ?? 0);
  if (item.itemClass === "Weapon" && item.dps) {
    const isRanged = item.slot === "Ranged" || item.slot === "Thrown";
    // Hunters here fight in melee with two one-handers (each weapon's DPS counts, the off hand at half); the gun barely matters.
    if (cls.id === "hunter") score += item.dps * (isRanged ? 1 : 6);
    else if (["warrior", "rogue", "paladin", "shaman", "druid"].includes(cls.id)) score += item.dps * (isRanged ? 0.5 : 6);
    else score += item.dps * 0.2;
  }
  // A little credit for armour and item level breaks ties between otherwise equal pieces.
  score += (item.armor ?? 0) * 0.01 + item.itemLevel * 0.05;
  return Math.round(score * 10) / 10;
}

export interface Pick {
  item: KbItem;
  score: number;
  source: SourceKind;
  /** Where to get it, when a route index was used. */
  route?: Route;
}

export interface BisResult {
  slots: { slot: string; picks: Pick[] }[];
  weapons: { label: string; picks: Pick[]; total: number };
  altWeapons: { label: string; picks: Pick[]; total: number } | null;
}

function allowed(p: Pick, o: GearOptions): boolean {
  if (p.source === "world" && !o.includeWorldDrops) return false;
  if (p.source === "raid" && !o.includeRaid) return false;
  if (p.source === "crafted" && o.includeCrafted === false) return false;
  if (p.source === "other") return false;
  if (o.excludeReputation && p.item.rep) return false;
  if (!weaponAllowed(p.item, o)) return false;
  if (!factionOk(p.item.source, o.faction)) return false;
  if ((QUALITY_RANK[p.item.quality] ?? 0) < (o.minQuality ?? 2)) return false;
  return true;
}

function weaponAllowed(item: KbItem, o: { noTwoHand?: boolean; rangedTypes?: string[] }): boolean {
  if (o.noTwoHand && item.slot === "Two-Hand") return false;
  if (o.rangedTypes?.length && (item.slot === "Ranged" || item.slot === "Thrown") && item.itemClass === "Weapon") return o.rangedTypes.includes(item.subclass);
  return true;
}

export function candidates(items: KbItem[], cls: ClassInfo, level: number, o: GearOptions = {}): Pick[] {
  const out: Pick[] = [];
  for (const item of items) {
    if (!canUse(item, cls, level)) continue;
    const p: Pick = { item, score: scoreItem(item, cls), source: classifySource(item.source, item.sourceTypes) };
    if (allowed(p, o)) out.push(p);
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Best items for each slot at a given level, with runner-ups. */
export function bestInSlot(items: KbItem[], cls: ClassInfo, level: number, o: GearOptions = {}, depth = 3): BisResult {
  return bisFromPool(candidates(items, cls, level, o), cls, level, depth);
}

/** Group a ranked pool of candidates into slots and the better weapon set. */
export function bisFromPool(pool: Pick[], cls: ClassInfo, level: number, depth = 3): BisResult {
  const bySlot = (slots: string[]) => pool.filter((p) => slots.includes(p.item.slot));

  const slots = GEAR_SLOTS.filter((s) => s !== "Ranged" || cls.ranged.length > 0).map((slot) => {
    const want = slot === "Chest" ? ["Chest"] : slot === "Ranged" ? ["Ranged", "Thrown"] : [slot];
    const n = slot === "Finger" || slot === "Trinket" ? depth + 1 : depth;
    return { slot, picks: bySlot(want).slice(0, n) };
  });

  const twoHand = bySlot(["Two-Hand"]);
  const mainHand = bySlot(["One-Hand", "Main Hand"]);
  const dual = cls.canDualWield !== null && level >= cls.canDualWield;
  const offPool = dual ? bySlot(["One-Hand", "Off Hand"]) : bySlot(["Shield", "Held In Off-hand"]);
  const mh = mainHand[0];
  const oh = offPool.find((p) => p.item.id !== mh?.item.id);
  const thTotal = twoHand[0]?.score ?? 0;
  const pairTotal = (mh?.score ?? 0) + (oh?.score ?? 0);

  const thSet = { label: "Two-handed", picks: twoHand.slice(0, depth), total: thTotal };
  const pairSet = {
    label: dual ? "Dual wield" : "One-hand and off-hand",
    picks: [mh, oh].filter(Boolean) as Pick[],
    total: pairTotal,
  };
  const [weapons, altWeapons] = thTotal >= pairTotal ? [thSet, pairSet] : [pairSet, thSet];
  return { slots, weapons, altWeapons: altWeapons.picks.length ? altWeapons : null };
}

/**
 * Routes the gear page uses by default: dungeons, quests (class quests included) and raids from 60.
 * Reputation rewards are left out (too slow to earn), world drops (Auction House), crafted and vendor gear are opt-in.
 */
export const GEAR_ROUTES: RouteKind[] = ["quest", "dungeon", "raid"];

/** World drops are too rare to plan on, so when they're switched on they rank as if this much weaker. */
export const WORLD_DROP_WEIGHT = 0.7;

export interface PlanOptions {
  /** Which routes count. Defaults to quests and dungeons, the fast ones while levelling. */
  routes?: RouteKind[];
  faction?: "alliance" | "horde";
  minQuality?: number;
  /** Count random drops from dungeon trash mobs too. */
  includeTrash?: boolean;
  /** Rank world drops as if their score were multiplied by this (default 1). */
  worldWeight?: number;
  /** Dual wield: leave two-handed weapons out. */
  noTwoHand?: boolean;
  /** Only these ranged weapon types (e.g. ["Gun"]). */
  rangedTypes?: string[];
}

/** Usable items you can reach at this level by the chosen routes, best first. */
export function planCandidates(items: KbItem[], cls: ClassInfo, level: number, index: RouteIndex, o: PlanOptions = {}): Pick[] {
  const routes = o.routes ?? FAST_ROUTES;
  const out: Pick[] = [];
  for (const item of items) {
    if ((QUALITY_RANK[item.quality] ?? 0) < (o.minQuality ?? 2)) continue;
    if (!canUse(item, cls, level) || !weaponAllowed(item, o)) continue;
    const route = index.get(item);
    if (!routes.includes(route.kind) || !reachable(route, level, o.faction, o.includeTrash)) continue;
    // Another class's quest reward isn't yours to get.
    if (route.kind === "quest" && route.classes?.length && !route.classes.includes(cls.id)) continue;
    // A world drop you can only get by looting it yourself is too rare to plan on; ones that bind when equipped can be bought.
    if (route.kind === "world" && item.bind === "Binds when picked up") continue;
    if (route.kind !== "quest" && route.kind !== "dungeon" && !factionOk(item.source, o.faction)) continue;
    out.push({ item, score: scoreItem(item, cls), source: classifySource(item.source, item.sourceTypes), route });
  }
  const w = o.worldWeight ?? 1;
  const rank = (p: Pick) => (p.route?.kind === "world" ? p.score * w : p.score);
  return out.sort((a, b) => rank(b) - rank(a));
}

/** Levelling best in slot: the strongest quest and dungeon gear you can get at this level. */
export function levellingBis(items: KbItem[], cls: ClassInfo, level: number, index: RouteIndex, o: PlanOptions = {}, depth = 3): BisResult {
  return bisFromPool(planCandidates(items, cls, level, index, o), cls, level, depth);
}

export interface Upgrade {
  level: number;
  slot: string;
  /** The slot key with its position for rings and trinkets ("Finger 2"), as `wornSlots` keys them. */
  key: string;
  pick: Pick;
  /** The previous best for this slot, if any. */
  replaces: Pick | null;
}

/**
 * The levels where your best piece for a slot changes, from one level to another.
 * With `baseline` (what you wear now, keyed like `equippedPicks`), only pieces better than that count,
 * starting at `from` itself.
 */
export function upgradePath(
  items: KbItem[], cls: ClassInfo, from: number, to: number, index: RouteIndex, o: PlanOptions = {}, baseline?: Map<string, Pick>,
): Upgrade[] {
  const best = new Map<string, Pick>(baseline ?? []);
  const owned = new Set<number>([...(baseline?.values() ?? [])].map((p) => p.item.id));
  const out: Upgrade[] = [];
  for (let level = from; level <= to; level++) {
    const bis = levellingBis(items, cls, level, index, o, 2);
    const tops: [string, Pick | undefined][] = bis.slots.flatMap(({ slot, picks }) =>
      slot === "Finger" || slot === "Trinket"
        ? [[`${slot} 1`, picks[0]], [`${slot} 2`, picks[1]]] as [string, Pick | undefined][]
        : [[slot, picks[0]]] as [string, Pick | undefined][]);
    bis.weapons.picks.slice(0, bis.weapons.label === "Two-handed" ? 1 : 2).forEach((p, i) => tops.push([i ? "Off hand" : "Weapon", p]));
    for (const [slot, pick] of tops) {
      if (!pick) continue;
      const prev = best.get(slot) ?? null;
      if (prev?.item.id === pick.item.id || (prev && pick.score <= prev.score)) continue;
      best.set(slot, pick);
      // A ring or trinket moving from the first to the second place is something you already have.
      if (owned.has(pick.item.id)) continue;
      owned.add(pick.item.id);
      if (level > from || baseline) out.push({ level, slot: slot.replace(/ \d$/, ""), key: slot, pick, replaces: prev });
    }
  }
  return out;
}

/** Equipped item as the character sync records it. */
export interface WornItem { slot: string; id: number; name: string }

export interface DungeonValue {
  dungeonId: string;
  dungeon: string;
  minLevel: number;
  maxLevel: number;
  picks: Pick[];
}

/** Dungeons ranked by how many of your best-in-slot picks drop there or come from their quests. */
export function dungeonsWorthRunning(bis: BisResult): DungeonValue[] {
  const all = [...bis.slots.flatMap((s) => s.picks.slice(0, s.slot === "Finger" || s.slot === "Trinket" ? 2 : 1)), ...bis.weapons.picks.slice(0, 2)];
  const map = new Map<string, DungeonValue>();
  for (const p of all) {
    const r = p.route;
    const name = r?.kind === "dungeon" ? r.dungeon : r?.kind === "quest" ? r.dungeon : null;
    if (!r || !name) continue;
    const v = map.get(name) ?? { dungeonId: r.kind === "dungeon" ? r.dungeonId : "", dungeon: name, minLevel: 0, maxLevel: 0, picks: [] };
    if (r.kind === "dungeon") Object.assign(v, { dungeonId: r.dungeonId, minLevel: r.minLevel, maxLevel: r.maxLevel });
    if (!v.picks.some((x) => x.item.id === p.item.id)) v.picks.push(p);
    map.set(name, v);
  }
  return [...map.values()].sort((a, b) => b.picks.length - a.picks.length || a.minLevel - b.minLevel);
}

/** Planner slot keys for the paper doll, in the order the gear page lists them. */
export const WORN_KEYS = [
  "Head", "Neck", "Shoulder", "Back", "Chest", "Wrist", "Hands", "Waist", "Legs", "Feet",
  "Finger 1", "Finger 2", "Trinket 1", "Trinket 2", "Weapon", "Off hand", "Ranged",
] as const;

export interface WornSlot {
  key: string;
  worn: WornItem;
  /** Null when the item database has no stats for it. */
  pick: Pick | null;
}

/**
 * What you wear, keyed like `upgradePath`'s slots: "Head", "Finger 1", "Finger 2", "Weapon", "Off hand"…
 * Rings and trinkets are ordered best first; shirts, tabards and ammo are left out.
 */
export function wornSlots(worn: WornItem[], byId: Map<number, KbItem>, cls: ClassInfo): WornSlot[] {
  const out: WornSlot[] = [];
  const pairs: Record<string, WornSlot[]> = { Finger: [], Trinket: [] };
  for (const w of worn) {
    const item = byId.get(w.id);
    const pick: Pick | null = item ? { item, score: scoreItem(item, cls), source: classifySource(item.source, item.sourceTypes) } : null;
    if (w.slot === "Finger" || w.slot === "Trinket") pairs[w.slot].push({ key: w.slot, worn: w, pick });
    else if (w.slot === "Main hand") out.push({ key: "Weapon", worn: w, pick });
    else if (w.slot === "Off hand") out.push({ key: "Off hand", worn: w, pick });
    else if ((WORN_KEYS as readonly string[]).includes(w.slot)) out.push({ key: w.slot, worn: w, pick });
  }
  for (const [slot, ws] of Object.entries(pairs)) {
    ws.sort((a, b) => (b.pick?.score ?? -1) - (a.pick?.score ?? -1)).forEach((w, i) => out.push({ ...w, key: `${slot} ${i + 1}` }));
  }
  return out.sort((a, b) => WORN_KEYS.indexOf(a.key as never) - WORN_KEYS.indexOf(b.key as never));
}

/** What you wear as planner picks, for `upgradePath`'s baseline. Items without stats are left out. */
export function equippedPicks(worn: WornItem[], byId: Map<number, KbItem>, cls: ClassInfo): Map<string, Pick> {
  return new Map(wornSlots(worn, byId, cls).filter((w) => w.pick).map((w) => [w.key, w.pick!]));
}

/** Map an equipped item to the planner's slot names. */
export function plannerSlot(item: KbItem): string | null {
  if (["Two-Hand", "One-Hand", "Main Hand"].includes(item.slot)) return "Weapon";
  if (["Off Hand", "Shield", "Held In Off-hand"].includes(item.slot)) return "Off hand";
  if (item.slot === "Thrown") return "Ranged";
  return (GEAR_SLOTS as readonly string[]).includes(item.slot) ? item.slot : null;
}

/** "Crafted: Engineering 175 (learned from recipe)" → { profession: "Engineering", skill: 175 } */
export function craftInfo(src: string | null): { profession: string; skill: number } | null {
  const m = src?.match(/Crafted: ([A-Za-z ]+?) (\d+)/);
  return m ? { profession: m[1], skill: parseInt(m[2], 10) } : null;
}

/** Items crafted by a profession, sorted by skill. */
export function craftedBy(items: KbItem[], profession: string) {
  return items
    .map((item) => ({ item, craft: craftInfo(item.source) }))
    .filter((x): x is { item: KbItem; craft: { profession: string; skill: number } } => x.craft?.profession === profession)
    .sort((a, b) => a.craft.skill - b.craft.skill || a.item.name.localeCompare(b.item.name));
}
