import { describe, expect, it } from "vitest";
import { CLASSES } from "@/data/classes";
import { buildRouteIndex, howToGet, parseQuestSource, reachable, routeText } from "@/lib/acquire";
import { GEAR_ROUTES, dungeonsWorthRunning, equippedPicks, levellingBis, upgradePath, wornSlots } from "@/lib/gear";
import type { KbItem } from "@/lib/kb";
import type { DungeonDetail, Quest } from "@/lib/types";

const item = (p: Partial<KbItem>): KbItem => ({
  id: 1, name: "Item", quality: "uncommon", itemLevel: 30, req: 25, itemClass: "Armor", subclass: "Leather", slot: "Chest",
  classMask: -1, bind: "", unique: false, speed: null, minDmg: null, maxDmg: null, dps: null, armor: 100, stats: { agility: 10 },
  effects: null, set: null, description: null, sellPrice: null, source: null, sourceTypes: [], startsQuest: null, rep: null, ...p,
});

const dungeon = (id: string, name: string, min: number, max: number, loot: [number, string][]): DungeonDetail => ({
  id, name, minLevel: min, maxLevel: max, zone: "", entrance: "", access: "both", isNew: false, status: "launch", betaLocked: false,
  bosses: [], questCount: 0, lootCount: loot.length, url: "", quests: [], notes: null,
  loot: loot.map(([itemId, source]) => ({ itemId, name: "", slot: "", quality: "rare", source })),
} as unknown as DungeonDetail);

const quest = (name: string, level: number, faction: Quest["faction"], ids: number[]): Quest => ({
  questId: level, type: "normal", name, level, minLevel: level - 5, faction, classes: null, xp: null, xpEstimated: false,
  dungeon: null, zone: "Desolace", giver: null, location: null, objective: null, rewards: { items: ids.map((id) => ({ id, name: "" })), choice: true },
  prerequisites: null, confidence: "", verified: null, wowhead: "", url: "",
});

const details = {
  sm: dungeon("sm-graveyard", "Scarlet Monastery: Graveyard", 26, 36, [[10, "Ironspine"], [11, "Trash mobs"]]),
  ul: dungeon("uldaman", "Uldaman", 41, 51, [[12, "Archaedas"]]),
};
const quests = [quest("Khan Hratha", 34, "both", [20]), quest("Horde Only", 30, "horde", [21])];
const index = buildRouteIndex(details, quests);

const items = [
  item({ id: 10, name: "Boss Helm", slot: "Head", req: 30, stats: { agility: 12 } }),
  item({ id: 11, name: "Trash Helm", slot: "Head", req: 30, stats: { agility: 30 } }),
  item({ id: 12, name: "Uldaman Helm", slot: "Head", req: 40, subclass: "Mail", stats: { agility: 25 } }),
  item({ id: 20, name: "Quest Helm", slot: "Head", req: 33, stats: { agility: 18 } }),
  item({ id: 21, name: "Horde Helm", slot: "Head", req: 28, stats: { agility: 40 } }),
  item({ id: 30, name: "Crafted Helm", slot: "Head", req: 25, stats: { agility: 50 }, source: "Crafted: Leatherworking 180", sourceTypes: ["crafted"] }),
  item({ id: 31, name: "Rep Helm", slot: "Head", req: 25, stats: { agility: 60 }, rep: "Timbermaw Hold - Honored", sourceTypes: ["vendor"] }),
  item({ id: 32, name: "Old Quest Gloves", slot: "Hands", req: 20, source: "Quest: The Boar Hunter (lvl 22, Wetlands, Alliance; from X)", sourceTypes: ["quest"] }),
];
const hunter = CLASSES.hunter;

describe("routes", () => {
  it("knows dungeon bosses, trash, quests, crafting and reputation", () => {
    const kind = (id: number) => index.get(items.find((i) => i.id === id)!);
    expect(kind(10)).toMatchObject({ kind: "dungeon", dungeon: "Scarlet Monastery: Graveyard", trash: false });
    expect(kind(11)).toMatchObject({ kind: "dungeon", trash: true });
    expect(kind(20)).toMatchObject({ kind: "quest", quest: "Khan Hratha", level: 34 });
    expect(kind(30).kind).toBe("crafted");
    expect(kind(31).kind).toBe("reputation");
    expect(kind(32)).toMatchObject({ kind: "quest", level: 22, faction: "alliance", zone: "Wetlands" });
  });

  it("parses quest sources from the item database", () => {
    expect(parseQuestSource("Quest: Bounty on Garrick Padfoot (lvl 5, Northshire Valley, Alliance; from Deputy Willem)"))
      .toEqual({ quest: "Bounty on Garrick Padfoot", level: 5, zone: "Northshire Valley", faction: "alliance" });
  });

  it("only counts quests up to two levels above you, and the other faction's never", () => {
    const q = index.get(items[3]);
    expect(reachable(q, 31)).toBe(false);
    expect(reachable(q, 32)).toBe(true);
    expect(reachable(index.get(items[4]), 40, "alliance")).toBe(false);
    expect(routeText(index.get(items[1]))).toContain("Random trash drop");
  });
});

describe("levelling best in slot", () => {
  it("picks quest and dungeon gear and skips crafted, reputation and trash by default", () => {
    const bis = levellingBis(items, hunter, 33, index, { faction: "alliance" });
    const head = bis.slots.find((s) => s.slot === "Head")!.picks.map((p) => p.item.name);
    expect(head).toEqual(["Quest Helm", "Boss Helm"]);
  });

  it("adds other routes when asked", () => {
    const bis = levellingBis(items, hunter, 33, index, { faction: "alliance", routes: ["quest", "dungeon", "reputation"], includeTrash: true });
    expect(bis.slots.find((s) => s.slot === "Head")!.picks[0].item.name).toBe("Rep Helm");
  });

  it("ranks dungeons by how many picks they give", () => {
    const bis = levellingBis(items, hunter, 30, index, { faction: "alliance" });
    expect(dungeonsWorthRunning(bis)[0]).toMatchObject({ dungeon: "Scarlet Monastery: Graveyard", minLevel: 26 });
  });

  it("lists the levels where the best piece changes", () => {
    const path = upgradePath(items, hunter, 30, 41, index, { faction: "alliance" });
    expect(path.filter((u) => u.slot === "Head").map((u) => [u.level, u.pick.item.name, u.replaces?.item.name])).toEqual([
      [33, "Quest Helm", "Boss Helm"],
      [40, "Uldaman Helm", "Quest Helm"],
    ]);
  });
});

describe("gear page: what you wear and what beats it", () => {
  const worn = [
    { slot: "Head", id: 10, name: "Boss Helm" },
    { slot: "Finger", id: 40, name: "Weak Ring" },
    { slot: "Finger", id: 41, name: "Good Ring" },
    { slot: "Back", id: 999, name: "Unknown Cloak" },
    { slot: "Shirt", id: 42, name: "Shirt" },
  ];
  const rings = [
    item({ id: 40, name: "Weak Ring", slot: "Finger", stats: { agility: 2 } }),
    item({ id: 41, name: "Good Ring", slot: "Finger", stats: { agility: 8 } }),
  ];
  const byId = new Map([...items, ...rings].map((i) => [i.id, i]));

  it("keys worn gear like the planner, best ring first, and keeps items without stats", () => {
    const slots = wornSlots(worn, byId, hunter);
    expect(slots.map((s) => [s.key, s.worn.name, s.pick ? "stats" : "none"])).toEqual([
      ["Head", "Boss Helm", "stats"], ["Back", "Unknown Cloak", "none"], ["Finger 1", "Good Ring", "stats"], ["Finger 2", "Weak Ring", "stats"],
    ]);
    expect([...equippedPicks(worn, byId, hunter).keys()]).toEqual(["Head", "Finger 1", "Finger 2"]);
  });

  it("starts the path at what you wear, so only real upgrades show, from your own level on", () => {
    const base = equippedPicks([{ slot: "Head", id: 20, name: "Quest Helm" }], byId, hunter);
    const path = upgradePath(items, hunter, 34, 41, index, { faction: "alliance" }, base).filter((u) => u.slot === "Head");
    expect(path.map((u) => [u.level, u.pick.item.name, u.replaces?.item.name])).toEqual([[40, "Uldaman Helm", "Quest Helm"]]);
    const fresh = upgradePath(items, hunter, 33, 33, index, { faction: "alliance" }, equippedPicks([worn[0]], byId, hunter));
    expect(fresh.find((u) => u.key === "Head")).toMatchObject({ level: 33, pick: { item: { name: "Quest Helm" } } });
  });

  it("leaves reputation rewards out and holds raid loot for level 60", () => {
    expect(GEAR_ROUTES).not.toContain("reputation");
    const bis = levellingBis(items, hunter, 33, index, { faction: "alliance", routes: GEAR_ROUTES });
    expect(bis.slots.find((s) => s.slot === "Head")!.picks.map((p) => p.item.name)).not.toContain("Rep Helm");
    expect(reachable({ kind: "raid" }, 59)).toBe(false);
    expect(reachable({ kind: "raid" }, 60)).toBe(true);
  });
});

describe("dungeons, quests and hunter quests first", () => {
  const classQuests = [
    { id: 1, name: "The Green Drake", level: 52, req: 50, faction: null, classes: ["Hunter"], zone: "Hunter", from: null, to: null, rewards: [50] },
    { id: 2, name: "Paladin Thing", level: 30, req: 30, faction: null, classes: ["Paladin"], zone: "Paladin", from: null, to: null, rewards: [51] },
    { id: 3, name: "Cryptstalker Tunic", level: 60, req: 60, faction: null, classes: ["Hunter"], zone: "Naxxramas", from: null, to: null, rewards: [52] },
  ];
  const ix = buildRouteIndex(details, quests, classQuests);
  const pool = [
    ...items,
    item({ id: 50, name: "Devilsaur Eye", slot: "Trinket", req: 50, stats: { attack_power: 28 } }),
    item({ id: 51, name: "Paladin Helm", slot: "Head", req: 30, stats: { agility: 99 } }),
    item({ id: 52, name: "Cryptstalker Tunic", slot: "Chest", req: 60, stats: { agility: 99 } }),
    item({ id: 60, name: "BoE World Helm", slot: "Head", req: 30, stats: { agility: 20 }, source: "Drop: Random mob (1%)", sourceTypes: ["drop"], bind: "Binds when equipped" }),
    item({ id: 61, name: "BoP World Helm", slot: "Head", req: 30, stats: { agility: 90 }, source: "Drop: Random mob (1%)", sourceTypes: ["drop"], bind: "Binds when picked up" }),
  ];

  it("labels hunter quests, skips other classes' quests and treats raid tier quests as raid loot", () => {
    const r = ix.get(pool.find((i) => i.id === 50)!);
    expect(routeText(r)).toBe("Hunter quest: The Green Drake (level 52)");
    expect(ix.get(pool.find((i) => i.id === 52)!).kind).toBe("raid");
    const heads = levellingBis(pool, hunter, 33, ix, { faction: "alliance", routes: GEAR_ROUTES }).slots.find((s) => s.slot === "Head")!.picks;
    expect(heads.map((p) => p.item.name)).not.toContain("Paladin Helm");
  });

  it("leaves world drops out by default, and ranks bought ones lower when switched on", () => {
    const head = (o: object) => levellingBis(pool, hunter, 33, ix, { faction: "alliance", ...o }).slots.find((s) => s.slot === "Head")!.picks.map((p) => p.item.name);
    expect(head({ routes: GEAR_ROUTES })).toEqual(["Quest Helm", "Boss Helm"]);
    // 20 beats the quest helm's 18 on paper, but at 0.7 it ranks below it; the soulbound one is never offered.
    expect(head({ routes: [...GEAR_ROUTES, "world"], worldWeight: 0.7 })).toEqual(["Quest Helm", "BoE World Helm", "Boss Helm"]);
    expect(head({ routes: [...GEAR_ROUTES, "world"] })[0]).toBe("BoE World Helm");
  });
});

describe("how to get it, dual wield and guns", () => {
  it("spells out the boss and dungeon, or the quest, giver and chain", () => {
    const d = { ...details.ul, zone: "Badlands", entrance: "Badlands" } as typeof details.ul;
    const q = { ...quests[0], giver: "Warug", location: "Desolace", prerequisites: [[{ questId: 1, name: "The Kolkar" }]], wowhead: "https://w/q" };
    const ix = buildRouteIndex({ ul: d }, [q]);
    expect(howToGet(ix.get(items[2]), items[2])).toEqual([
      "Drops from Archaedas in Uldaman.", "Dungeon for levels 41–51; the entrance is in Badlands.",
    ]);
    expect(howToGet(ix.get(items[3]), items[3])).toEqual([
      "Quest reward: Khan Hratha (level 34, can start at 29).", "Starts with Warug in Desolace.", "Do first: The Kolkar.",
    ]);
  });

  it("trusts the item database when a loot table lists a crafted-only item", () => {
    const craftedHelm = item({ id: 70, name: "Brawler's Leather Helm", source: "Crafted: Leatherworking 130", sourceTypes: ["crafted"] });
    const ix = buildRouteIndex({ x: dungeon("bfd", "Blackfathom Deeps", 24, 32, [[70, "Aku'mai"]]) }, []);
    expect(ix.get(craftedHelm).kind).toBe("crafted");
  });

  it("leaves two-handers out and keeps guns only when asked", () => {
    const ix = buildRouteIndex({ ul: dungeon("ul", "Uldaman", 41, 51, [[80, "A"], [81, "B"], [82, "C"], [83, "D"], [84, "E"]]) }, []);
    const w = (id: number, slot: string, subclass: string, dps: number) =>
      item({ id, name: `${subclass} ${id}`, slot, subclass, itemClass: "Weapon", req: 40, dps, stats: {}, armor: null });
    const pool = [w(80, "Two-Hand", "Polearm", 40), w(81, "One-Hand", "One-Handed Axe", 25), w(82, "One-Hand", "One-Handed Sword", 24), w(83, "Ranged", "Bow", 30), w(84, "Ranged", "Gun", 28)];
    const bis = levellingBis(pool, hunter, 42, ix, { faction: "alliance", noTwoHand: true, rangedTypes: ["Gun"] });
    expect(bis.weapons.label).toBe("Dual wield");
    expect(bis.weapons.picks.map((p) => p.item.name)).toEqual(["One-Handed Axe 81", "One-Handed Sword 82"]);
    expect(bis.altWeapons).toBeNull();
    expect(bis.slots.find((s) => s.slot === "Ranged")!.picks.map((p) => p.item.name)).toEqual(["Gun 84"]);
  });
});
