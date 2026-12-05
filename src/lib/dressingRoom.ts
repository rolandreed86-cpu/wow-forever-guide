/**
 * The dressing room: put any recommended item on your character and see what changes.
 *
 * A loadout is one item id per paper-doll slot. Its character sheet is worked out from scratch (base stats for
 * the level plus the items, see projectedGear) and then calibrated: at your level, in the gear you wear now, the
 * worked-out sheet is lined up with the real one the Armory shows, and that same difference (talents, buffs,
 * enchants, anything the formulas miss) is added to every other loadout. So "what you wear now" matches the game
 * exactly, and a try-on shows only what the items change. The DPS estimate then runs on that sheet.
 */
import type { CharacterSheet, SyncedCharacter, TooltipItem } from "./characterSync";
import { parseItemTooltip } from "./characterSync";
import type { KbItem } from "./kb";
import { DEFAULT_ANCHOR, sheetFromGear, withWeapons, type Projection } from "./projectedGear";
import { estimateDps, type DpsResult, type PetChoice, type Playstyle } from "./dps";
import type { Allocation, TalentClass } from "./talents";
import { ALWAYS_ON, type GearSet, type GetKind, type SetCandidate, type SetSlot } from "@/data/gearSets";

export const DOLL_SLOTS = [
  "Head", "Neck", "Shoulder", "Back", "Chest", "Wrist", "Hands", "Waist", "Legs", "Feet",
  "Finger 1", "Finger 2", "Trinket 1", "Trinket 2", "Main hand", "Off hand", "Ranged",
] as const;
export type DollSlot = (typeof DOLL_SLOTS)[number];
export type Loadout = Partial<Record<DollSlot, number>>;
export type Lookup = (id: number) => KbItem | undefined;

/** Paper-doll columns, as the game's character window lays them out. */
export const DOLL_LEFT: DollSlot[] = ["Head", "Neck", "Shoulder", "Back", "Chest", "Wrist"];
export const DOLL_RIGHT: DollSlot[] = ["Hands", "Waist", "Legs", "Feet", "Finger 1", "Finger 2", "Trinket 1", "Trinket 2"];
export const DOLL_BOTTOM: DollSlot[] = ["Main hand", "Off hand", "Ranged"];

/** The gear-set slot a doll slot takes candidates from. */
export function setSlotOf(slot: DollSlot): SetSlot {
  if (slot.startsWith("Finger")) return "Finger";
  if (slot.startsWith("Trinket")) return "Trinket";
  if (slot === "Main hand" || slot === "Off hand") return "Weapon";
  return slot as SetSlot;
}

/** Can this item go in this slot? Two-handed weapons never do: Roland dual wields. */
export function fitsSlot(item: KbItem, slot: DollSlot): boolean {
  switch (slot) {
    case "Main hand": return item.slot === "One-Hand" || item.slot === "Main Hand";
    case "Off hand": return item.slot === "One-Hand" || item.slot === "Off Hand";
    case "Ranged": return item.slot === "Ranged" || item.slot === "Thrown";
    default: return setSlotOf(slot) === item.slot || (slot === "Chest" && item.slot === "Robe");
  }
}

/** What the character wears, as a loadout. Rings and trinkets fill their two slots in order. */
export function loadoutFromEquipment(equipment: { slot: string; id: number }[]): Loadout {
  const out: Loadout = {};
  for (const e of equipment) {
    if (e.slot === "Finger" || e.slot === "Trinket") {
      const key = (out[`${e.slot} 1` as DollSlot] === undefined ? `${e.slot} 1` : `${e.slot} 2`) as DollSlot;
      out[key] = e.id;
    } else if ((DOLL_SLOTS as readonly string[]).includes(e.slot)) out[e.slot as DollSlot] = e.id;
  }
  return out;
}

export interface WowheadSnapshot { fetchedAt: string; items: Record<string, { name: string; quality?: number; icon?: string; tooltip: string }> }

/** Wowhead's Forever tooltips as items, by id. */
export function parseWowhead(snap: WowheadSnapshot | null | undefined): Map<number, TooltipItem> {
  const out = new Map<number, TooltipItem>();
  for (const [id, j] of Object.entries(snap?.items ?? {})) {
    const it = parseItemTooltip(Number(id), j);
    if (it) out.set(it.id, it);
  }
  return out;
}

/**
 * One way to look items up: Wowhead's Forever tooltip first (Forever's own stats), then items the character sync
 * read, then the item database. The item database's source text fills in where Wowhead names no dropper.
 */
export function makeLookup(wowhead: Map<number, TooltipItem>, synced: TooltipItem[] = [], kb?: Map<number, KbItem>): Lookup {
  const extra = new Map(synced.map((i) => [i.id, i as unknown as KbItem]));
  const cache = new Map<number, KbItem | undefined>();
  return (id) => {
    if (cache.has(id)) return cache.get(id);
    const db = kb?.get(id);
    const wh = wowhead.get(id) as unknown as KbItem | undefined;
    const item = wh ? { ...wh, source: wh.source ?? db?.source ?? null, rep: db?.rep ?? null, classMask: db?.classMask ?? 0 } : extra.get(id) ?? db;
    cache.set(id, item);
    return item;
  };
}

export interface Calibration {
  level: number;
  offset: Record<"strength" | "agility" | "stamina" | "intellect" | "spirit" | "meleeAp" | "rangedAp" | "meleeCrit" | "rangedCrit" | "meleeHit" | "rangedHit" | "rangedHaste", number>;
  offHandMult: number;
  anchor: typeof DEFAULT_ANCHOR;
}

const OFFSET_KEYS = ["strength", "agility", "stamina", "intellect", "spirit", "meleeAp", "rangedAp", "meleeCrit", "rangedCrit", "meleeHit", "rangedHit", "rangedHaste"] as const;

export function gearList(loadout: Loadout, lookup: Lookup): { slot: DollSlot; item: KbItem }[] {
  return DOLL_SLOTS.flatMap((slot) => {
    const id = loadout[slot];
    const item = id !== undefined ? lookup(id) : undefined;
    return item ? [{ slot, item }] : [];
  });
}

/** Line the worked-out sheet up with the real one, for the gear worn when the Armory was read. */
export function calibrate(real: CharacterSheet, worn: Loadout, lookup: Lookup, level: number, sheetRanks: Record<string, number> | null): Calibration {
  const anchor = real.base ? { level, base: real.base } : DEFAULT_ANCHOR;
  const offHandMult = 0.5 * (1 + 0.1 * (sheetRanks?.["Predator's Edge"] ?? 0));
  const { sheet } = sheetFromGear(gearList(worn, lookup), level, anchor, offHandMult);
  const offset = Object.fromEntries(OFFSET_KEYS.map((k) => [k, (real[k] ?? 0) - (sheet[k] ?? 0)])) as Calibration["offset"];
  return { level, offset, offHandMult, anchor };
}

export interface Outfit {
  level: number;
  loadout: Loadout;
  sheet: CharacterSheet;
  weapons: Projection["weapons"];
  gear: { slot: DollSlot; item: KbItem }[];
}

/** The character sheet for a loadout at a level, calibrated to the real one. */
export function outfit(loadout: Loadout, lookup: Lookup, level: number, cal: Calibration): Outfit {
  const gear = gearList(loadout, lookup);
  const { sheet: raw, weapons } = sheetFromGear(gear, level, cal.anchor, cal.offHandMult);
  const sheet = { ...raw };
  for (const k of OFFSET_KEYS) sheet[k] = Math.max(0, raw[k] + cal.offset[k]);
  return { level, loadout, gear, weapons, sheet: withWeapons(sheet, weapons, level, cal.offHandMult) };
}

export interface Totals {
  agility: number; strength: number; stamina: number; intellect: number; spirit: number;
  meleeAp: number; rangedAp: number; crit: number; hit: number; armor: number; fireRes: number;
  itemLevel: number | null; mainDps: number | null; offDps: number | null; rangedDps: number | null;
}

export function totals(o: Outfit): Totals {
  const sum = (k: string) => o.gear.reduce((n, g) => n + ((g.item.stats as Record<string, number | undefined>)[k] ?? 0), 0);
  const ilvls = o.gear.map((g) => g.item.itemLevel).filter((n) => n > 0);
  const dps = (slot: DollSlot) => o.gear.find((g) => g.slot === slot)?.item.dps ?? null;
  return {
    agility: o.sheet.agility, strength: o.sheet.strength, stamina: o.sheet.stamina, intellect: o.sheet.intellect, spirit: o.sheet.spirit,
    meleeAp: o.sheet.meleeAp, rangedAp: o.sheet.rangedAp, crit: o.sheet.rangedCrit, hit: o.sheet.rangedHit,
    armor: o.gear.reduce((n, g) => n + (g.item.armor ?? 0), 0) + 2 * o.sheet.agility, fireRes: sum("fire_res"),
    itemLevel: ilvls.length ? Math.round((ilvls.reduce((a, b) => a + b, 0) / ilvls.length) * 10) / 10 : null,
    mainDps: dps("Main hand"), offDps: dps("Off hand"), rangedDps: dps("Ranged"),
  };
}

export interface DpsSetup {
  cls: TalentClass; alloc: Allocation; sheetRanks: Record<string, number> | null; pet: PetChoice | null; playstyle: Playstyle;
  /** Multiplies every estimate, so your gear now gives the same number as the estimate on the real sheet (see dpsScale). */
  scale?: number;
}

export function outfitDps(o: Outfit, d: DpsSetup): DpsResult {
  const r = estimateDps({ cls: d.cls, alloc: d.alloc, level: o.level, sheet: o.sheet, weapons: o.weapons, sheetRanks: d.sheetRanks, pet: d.pet, playstyle: d.playstyle });
  const k = d.scale ?? 1;
  if (k === 1) return r;
  return { ...r, total: r.total * k, you: r.you * k, pet: r.pet * k, lines: r.lines.map((l) => ({ ...l, dps: l.dps * k })) };
}

/**
 * The worked-out weapon lines differ a little from the sheet's (ammo, rounding), so the estimate for your gear now
 * comes out a point or two off the one on the real sheet. This ratio lines them up; it is about 1.
 */
export function dpsScale(real: { sheet: CharacterSheet; weapons: Projection["weapons"] | null | undefined; level: number }, now: Outfit, d: DpsSetup): number {
  const onReal = estimateDps({ cls: d.cls, alloc: d.alloc, level: real.level, sheet: real.sheet, weapons: real.weapons ?? null, sheetRanks: d.sheetRanks, pet: d.pet, playstyle: d.playstyle }).total;
  const onNow = outfitDps(now, { ...d, scale: 1 }).total;
  const k = onNow > 0 ? onReal / onNow : 1;
  return Number.isFinite(k) && k > 0.8 && k < 1.25 ? k : 1;
}

export interface SetFilter {
  crafted: boolean;
  vendor: boolean;
  world: boolean;
  bows: boolean;
  /** Your professions: things you can craft yourself always count. */
  professions: Record<string, number>;
}

/** Items you can make yourself: you have the profession (you'll skill it up by 60). */
export function craftableByYou(c: SetCandidate, professions: Record<string, number>): boolean {
  return !!c.craft && professions[c.craft.profession] !== undefined;
}

export function kindAllowed(c: SetCandidate, f: SetFilter): boolean {
  if (ALWAYS_ON.includes(c.kind)) return true;
  if (c.kind === "crafted") return f.crafted || craftableByYou(c, f.professions);
  if (c.kind === "vendor") return f.vendor;
  if (c.kind === "world") return f.world;
  return false;
}

/** Roland's standing rules: no two-handers, a gun unless bows are switched on, no reputation rewards. */
export function itemAllowed(item: KbItem, f: Pick<SetFilter, "bows">): boolean {
  if (item.slot === "Two-Hand") return false;
  if (item.rep) return false;
  if ((item.slot === "Ranged" || item.slot === "Thrown") && item.itemClass === "Weapon" && !f.bows && item.subclass !== "Gun") return false;
  return true;
}

export interface Option {
  candidate: SetCandidate;
  item: KbItem;
}

/** The candidates a set offers for a doll slot, with their items, that pass the filters. */
export function slotOptions(set: GearSet, slot: DollSlot, lookup: Lookup, f: SetFilter): Option[] {
  const want = setSlotOf(slot);
  return set.candidates.flatMap((c) => {
    if (c.slot !== want || !kindAllowed(c, f)) return [];
    const item = lookup(c.id);
    if (!item || !fitsSlot(item, slot) || !itemAllowed(item, f)) return [];
    return [{ candidate: c, item }];
  });
}

const isArtisan = (set: GearSet, id: number | undefined) => id !== undefined && set.candidates.some((c) => c.id === id && c.artisanTier);

/** Would putting this item in this slot break a rule of the game: the same item twice, or two Artisan's Tier pieces? */
export function conflicts(loadout: Loadout, slot: DollSlot, id: number, set?: GearSet): boolean {
  for (const s of DOLL_SLOTS) {
    if (s === slot) continue;
    if (loadout[s] === id) return true;
    if (set && isArtisan(set, id) && isArtisan(set, loadout[s])) return true;
  }
  return false;
}

/**
 * The strongest loadout a set gives, slot by slot, by the DPS estimate on your character. Slots the set has nothing
 * for keep what you wear. Two passes, so pieces that change the hit or crit picture are weighed against each other.
 * Stamina breaks ties (and decides for slots where no candidate changes DPS).
 */
export function bestLoadout(set: GearSet, start: Loadout, lookup: Lookup, level: number, cal: Calibration, d: DpsSetup, f: SetFilter): Loadout {
  const out: Loadout = { ...start };
  const score = (l: Loadout) => {
    const o = outfit(l, lookup, level, cal);
    return outfitDps(o, d).total + o.sheet.stamina * 0.01 + o.gear.reduce((n, g) => n + g.item.itemLevel, 0) * 0.0001;
  };
  for (let pass = 0; pass < 2; pass++) {
    for (const slot of DOLL_SLOTS) {
      const opts = slotOptions(set, slot, lookup, f);
      if (!opts.length) continue;
      let best: { id: number | undefined; s: number } | null = null;
      for (const o of opts) {
        if (o.candidate.unconfirmed || conflicts(out, slot, o.item.id, set)) continue;
        const s = score({ ...out, [slot]: o.item.id });
        if (!best || s > best.s) best = { id: o.item.id, s };
      }
      if (best) out[slot] = best.id;
    }
  }
  return out;
}

/** Every slot where two loadouts differ. */
export function changedSlots(a: Loadout, b: Loadout): DollSlot[] {
  return DOLL_SLOTS.filter((s) => a[s] !== b[s]);
}

export interface SlotSwap { slot: DollSlot; option: Option; dps: number; delta: number; blocked: boolean }

/** Each option for a slot, with the DPS your loadout would have with it in. */
export function rankSwaps(set: GearSet, slot: DollSlot, loadout: Loadout, lookup: Lookup, level: number, cal: Calibration, d: DpsSetup, f: SetFilter): SlotSwap[] {
  const base = outfitDps(outfit(loadout, lookup, level, cal), d).total;
  return slotOptions(set, slot, lookup, f)
    .map((option) => {
      const dps = outfitDps(outfit({ ...loadout, [slot]: option.item.id }, lookup, level, cal), d).total;
      return { slot, option, dps, delta: dps - base, blocked: conflicts(loadout, slot, option.item.id, set) };
    })
    .sort((a, b) => b.dps - a.dps);
}

/** "Dropped by Thunderhoof (29.6%)" style line from a candidate and its item. */
export function howLine(c: SetCandidate, item?: KbItem & { dropChance?: number | null }): string {
  const chance = item?.dropChance;
  return chance && (c.kind === "dungeon" || c.kind === "rare") && !/\d%/.test(c.how) ? `${c.how} (${chance}% drop chance)` : c.how;
}

export type { GetKind };

/** Hit from gear at or past which more hit stops helping against a raid boss three levels up. */
export const RAID_HIT_CAP = 9;

export const DRESSING_ASSUMPTIONS = [
  "Your sheet now is the real one from the Armory. Every other outfit is your sheet plus what its items change, so talents, buffs and enchants carry over unchanged.",
  "At level 60, base stats follow the same straight line the levelling planner uses, and Aspect of the Hawk moves to its level-60 rank.",
  "Set bonuses, procs (Chance on hit), Use effects and bonuses against one creature type aren't counted: the item cards list them.",
  "Hit and crit from items use Forever's tooltip percentages (Wowhead's WoW Forever data); the item database fills in where Wowhead has nothing.",
  "The DPS estimate is the same open model as the Talents page: good for comparing outfits, rough as an absolute number.",
];

export type { SyncedCharacter };
