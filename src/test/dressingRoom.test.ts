import { describe, expect, it } from "vitest";
import type { KbItem } from "@/lib/kb";
import type { CharacterSheet, TooltipItem } from "@/lib/characterSync";
import type { TalentClass } from "@/lib/talents";
import { GEAR_SETS, GEAR_SET_IDS, type GearSet } from "@/data/gearSets";
import {
  bestLoadout, calibrate, changedSlots, conflicts, fitsSlot, itemAllowed, kindAllowed, loadoutFromEquipment, makeLookup, outfit, outfitDps,
  rankSwaps, slotOptions, totals, type DpsSetup, type Loadout, type SetFilter,
} from "@/lib/dressingRoom";

const item = (id: number, slot: string, stats: KbItem["stats"], extra: Partial<KbItem> = {}): KbItem => ({
  id, name: `Item ${id}`, quality: "rare", itemLevel: 60, req: 58, itemClass: "Armor", subclass: "Mail", slot, classMask: 0,
  bind: "", unique: false, speed: null, minDmg: null, maxDmg: null, dps: null, armor: 100, stats, effects: null, set: null,
  description: null, sellPrice: null, source: null, sourceTypes: [], rep: null, startsQuest: null, ...extra,
});
const weapon = (id: number, slot: string, min: number, max: number, speed: number, stats: KbItem["stats"] = {}, subclass = "Sword") =>
  item(id, slot, stats, { itemClass: "Weapon", subclass, minDmg: min, maxDmg: max, speed, dps: (min + max) / 2 / speed, armor: null });

const ITEMS = [
  item(1, "Head", { agility: 10 }), item(2, "Head", { agility: 25 }), item(3, "Head", { stamina: 30 }),
  item(10, "Finger", { agility: 5 }), item(11, "Finger", { agility: 12 }), item(12, "Finger", { agility: 14 }),
  weapon(20, "One-Hand", 40, 80, 2.5), weapon(21, "One-Hand", 50, 95, 2.4, { agility: 10 }), weapon(22, "Two-Hand", 150, 220, 3.5, { agility: 30 }, "Polearm"),
  weapon(23, "Main Hand", 30, 60, 2.6),
  weapon(30, "Ranged", 40, 80, 2.8, {}, "Gun"), weapon(31, "Ranged", 70, 130, 3.0, { agility: 10 }, "Bow"), weapon(32, "Ranged", 60, 110, 3.0, { attack_power: 14 }, "Gun"),
  item(40, "Legs", { agility: 20 }), item(41, "Legs", { agility: 22 }),
];
const byId = new Map(ITEMS.map((i) => [i.id, i]));
const lookup = makeLookup(new Map(), [], byId);

const SET: GearSet = {
  id: "pre-raid", title: "Test set", short: "Test", summary: "", craftedByDefault: false,
  candidates: [
    { id: 2, name: "Item 2", slot: "Head", kind: "dungeon", how: "Boss A" },
    { id: 3, name: "Item 3", slot: "Head", kind: "quest", how: "Quest B" },
    { id: 11, name: "Item 11", slot: "Finger", kind: "dungeon", how: "Boss C" },
    { id: 12, name: "Item 12", slot: "Finger", kind: "vendor", how: "Vendor D" },
    { id: 21, name: "Item 21", slot: "Weapon", kind: "dungeon", how: "Boss E" },
    { id: 22, name: "Item 22", slot: "Weapon", kind: "dungeon", how: "Boss F (two-hander)" },
    { id: 31, name: "Item 31", slot: "Ranged", kind: "dungeon", how: "Boss G (bow)" },
    { id: 32, name: "Item 32", slot: "Ranged", kind: "crafted", how: "Engineering", craft: { profession: "Engineering", skill: 300 } },
    { id: 40, name: "Item 40", slot: "Legs", kind: "crafted", how: "Leatherworking", artisanTier: true, craft: { profession: "Leatherworking", skill: 300 } },
    { id: 41, name: "Item 41", slot: "Legs", kind: "crafted", how: "Leatherworking", artisanTier: true, craft: { profession: "Leatherworking", skill: 300 } },
  ],
};

const WORN: Loadout = { Head: 1, "Finger 1": 10, "Main hand": 20, "Off hand": 23, Ranged: 30 };
const SHEET: CharacterSheet = {
  strength: 70, agility: 130, stamina: 160, intellect: 60, spirit: 80, base: { strength: 43, agility: 89, stamina: 69, intellect: 48, spirit: 54 },
  health: null, mana: null, meleeAp: 400, mainHand: { min: 110, max: 150, speed: 2.5 }, offHand: { min: 40, max: 60, speed: 2.6 },
  meleeCrit: 9, meleeHit: 3, rangedAp: 520, ranged: { min: 120, max: 160, speed: 2.8 }, rangedCrit: 9, rangedHit: 3, rangedHaste: 13,
  armor: null, dodge: null, parry: null,
};
const CLS = { class: "hunter", name: "Hunter", trees: [] } as unknown as TalentClass;
const D: DpsSetup = { cls: CLS, alloc: {}, sheetRanks: {}, pet: null, playstyle: "weave" };
const OFF: SetFilter = { crafted: false, vendor: false, world: false, bows: false, professions: { Engineering: 175, Mining: 185 } };

describe("dressing room slots and rules", () => {
  it("never puts a two-hander in a hand, and keeps main-hand-only weapons out of the off hand", () => {
    expect(fitsSlot(byId.get(22)!, "Main hand")).toBe(false);
    expect(fitsSlot(byId.get(21)!, "Off hand")).toBe(true);
    expect(fitsSlot(byId.get(23)!, "Off hand")).toBe(false);
    expect(itemAllowed(byId.get(22)!, OFF)).toBe(false);
  });
  it("allows guns, and bows only when switched on", () => {
    expect(itemAllowed(byId.get(31)!, OFF)).toBe(false);
    expect(itemAllowed(byId.get(31)!, { bows: true })).toBe(true);
    expect(itemAllowed(byId.get(30)!, OFF)).toBe(true);
  });
  it("leaves out reputation rewards", () => {
    expect(itemAllowed(item(99, "Head", {}, { rep: "Timbermaw Hold - Revered" }), OFF)).toBe(false);
  });
  it("counts crafted gear you can make yourself even with crafted switched off", () => {
    expect(kindAllowed(SET.candidates.find((c) => c.id === 32)!, OFF)).toBe(true);
    expect(kindAllowed(SET.candidates.find((c) => c.id === 40)!, OFF)).toBe(false);
    expect(kindAllowed(SET.candidates.find((c) => c.id === 12)!, OFF)).toBe(false);
    expect(kindAllowed(SET.candidates.find((c) => c.id === 12)!, { ...OFF, vendor: true })).toBe(true);
  });
  it("offers only what passes the filters for a slot", () => {
    expect(slotOptions(SET, "Head", lookup, OFF).map((o) => o.item.id)).toEqual([2, 3]);
    expect(slotOptions(SET, "Main hand", lookup, OFF).map((o) => o.item.id)).toEqual([21]);
    expect(slotOptions(SET, "Ranged", lookup, OFF).map((o) => o.item.id)).toEqual([32]);
  });
  it("won't wear the same item twice, or two Artisan's Tier pieces", () => {
    expect(conflicts({ "Finger 1": 11 }, "Finger 2", 11)).toBe(true);
    expect(conflicts({ Legs: 40 }, "Legs", 41, SET)).toBe(false);
    expect(conflicts({ Legs: 40, Head: 2 }, "Head", 41, SET)).toBe(true);
  });
  it("reads what you wear into two ring and trinket slots", () => {
    expect(loadoutFromEquipment([{ slot: "Finger", id: 10 }, { slot: "Finger", id: 11 }, { slot: "Main hand", id: 20 }, { slot: "Shirt", id: 5 }]))
      .toEqual({ "Finger 1": 10, "Finger 2": 11, "Main hand": 20 });
  });
});

describe("dressing room sheets and DPS", () => {
  const cal = calibrate(SHEET, WORN, lookup, 45, {});

  it("matches the real sheet for what you wear now", () => {
    const now = outfit(WORN, lookup, 45, cal);
    expect(now.sheet.agility).toBeCloseTo(SHEET.agility, 6);
    expect(now.sheet.rangedAp).toBeCloseTo(SHEET.rangedAp, 6);
    expect(now.sheet.rangedCrit).toBeCloseTo(SHEET.rangedCrit, 6);
    expect(now.sheet.rangedHit).toBeCloseTo(SHEET.rangedHit, 6);
  });
  it("adds only what the new items change", () => {
    const tried = outfit({ ...WORN, Head: 2 }, lookup, 45, cal);
    expect(tried.sheet.agility - SHEET.agility).toBeCloseTo(15, 6);
    expect(tried.sheet.rangedAp - SHEET.rangedAp).toBeCloseTo(30, 6);
    expect(totals(tried).agility - totals(outfit(WORN, lookup, 45, cal)).agility).toBeCloseTo(15, 6);
    expect(outfitDps(tried, D).total).toBeGreaterThan(outfitDps(outfit(WORN, lookup, 45, cal), D).total);
  });
  it("grows base stats at level 60", () => {
    expect(outfit(WORN, lookup, 60, cal).sheet.agility).toBeGreaterThan(SHEET.agility);
  });
  it("puts on the strongest allowed piece per slot", () => {
    const best = bestLoadout(SET, WORN, lookup, 45, cal, D, OFF);
    expect(best.Head).toBe(2);
    expect(best.Ranged).toBe(32);
    expect(best["Main hand"]).toBe(21);
    expect([best["Finger 1"], best["Finger 2"]]).toContain(11);
    expect(Object.values(best)).not.toContain(22);
    expect(changedSlots(WORN, best)).toContain("Head");
  });
  it("keeps to one Artisan's Tier piece and skips unconfirmed sources", () => {
    const set: GearSet = { ...SET, candidates: [...SET.candidates, { id: 30, name: "x", slot: "Ranged", kind: "dungeon", how: "?", unconfirmed: true }] };
    const best = bestLoadout(set, WORN, lookup, 45, cal, D, { ...OFF, crafted: true });
    expect(best.Legs).toBe(41);
    expect(best.Ranged).toBe(32);
  });
  it("ranks each option for a slot by the DPS it gives", () => {
    const swaps = rankSwaps(SET, "Head", WORN, lookup, 45, cal, D, OFF);
    expect(swaps[0].option.item.id).toBe(2);
    expect(swaps[0].delta).toBeGreaterThan(0);
  });
  it("prefers Wowhead's Forever stats over the item database", () => {
    const wh = new Map([[2, { ...byId.get(2)!, stats: { agility: 40 }, source: null } as unknown as TooltipItem]]);
    const l = makeLookup(wh, [], new Map([[2, { ...byId.get(2)!, source: "Drop: Boss A" }]]));
    expect(l(2)?.stats.agility).toBe(40);
    expect(l(2)?.source).toBe("Drop: Boss A");
  });
});

describe("gear sets", () => {
  it("never lists a two-hander, reputation reward or non-gun ranged weapon by name", () => {
    for (const s of GEAR_SETS) {
      expect(s.candidates.some((c) => /Trident|Glaive|Harpoon|Peacemaker|Bow\b|Crossbow/.test(c.name))).toBe(false);
      expect(s.candidates.some((c) => /Theramore|Darkspear|Don Julio|Highlander|Defiler|Bagh Nakh/.test(c.name))).toBe(false);
    }
  });
  it("says how to get every piece", () => {
    for (const s of GEAR_SETS) for (const c of s.candidates) expect(c.how.length).toBeGreaterThan(5);
  });
  it("has the raid set include every pre-raid piece", () => {
    const pre = GEAR_SETS.find((s) => s.id === "pre-raid")!, raid = GEAR_SETS.find((s) => s.id === "raid")!;
    for (const c of pre.candidates) expect(raid.candidates.some((r) => r.id === c.id)).toBe(true);
    expect(new Set(GEAR_SET_IDS).size).toBe(GEAR_SET_IDS.length);
  });
});
