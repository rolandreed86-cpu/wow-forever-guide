import { describe, expect, it } from "vitest";
import {
  appendHistory, armoryRenderUrl, averageItemLevel, battlePostUrl, buildCharacter, parseBattlePost, parseBattlePostGear, parseBattlePostSheet, parseBattlePostTalents, parseItemTooltip, parseWeaponTooltip, describeChanges, fingerprint, foreverDbLinks, parseForeverDbProfessions,
  parseRaiderIo, pickForeverDbLink, raiderIoUrl, type SyncedCharacter,
} from "@/lib/characterSync";
import { applySync, DEFAULT_CHARACTER } from "@/lib/character";

// Trimmed from a real forever.raider.io profile response.
const rio = {
  name: "Hunt Anasie", race: "Troll", class: "Hunter", level: 35, faction: "horde", region: "eu", realm: "Normal",
  last_crawled_at: "2026-11-21T03:35:31.038Z", profile_url: "https://forever.raider.io/characters/eu/normal/Hunt%20Anasie",
  guild: { name: "Wayfarers" },
  gear: {
    item_level_equipped: 27,
    items: {
      head: { item_id: 6720, item_quality: 2, name: "Spirit Hunter Headdress" },
      chest: { item_id: 270043, item_quality: 3, name: "Dreamer's Chestguard" },
      mainhand: { item_id: 0, item_quality: 1, name: "" },
    },
  },
  talentLoadout: { spec: { id: 1485, slug: "hunter", name: "Hunter", pointAllocation: [26, 0, 0] } },
};

// Trimmed from a real foreverdb.net armory page.
const fdbPage = `<h2>Gear</h2><ul class="ssr-list"><li>Head: <a href="/item/3732">Hooded Cowl</a> (item level 30)</li></ul>
        <h2>Professions</h2><ul class="ssr-list"><li>Engineering 182/225</li><li>Mining 190/225</li><li>First Aid 20/75</li></ul>`;
const fdbSearch = `<a href="/armory/us/pve/Hunt-Anasie">x</a><a href="/armory/eu/camwow-eu4-realm-8-pvp/Hunt%20Anasie">y</a><a href="/armory/eu/pve/Other">z</a>`;

describe("Raider.IO profile", () => {
  const r = parseRaiderIo(rio);

  it("reads level, class, faction and guild", () => {
    expect(r).toMatchObject({ name: "Hunt Anasie", level: 35, classId: "hunter", race: "Troll", faction: "horde", guild: "Wayfarers", itemLevel: 27 });
  });

  it("names talent trees from the point allocation", () => {
    expect(r.talents).toEqual({ "Beast Mastery": 26, Marksmanship: 0, Survival: 0 });
  });

  it("labels gear slots and qualities and drops empty slots", () => {
    expect(r.equipment).toEqual([
      { slot: "Head", id: 6720, name: "Spirit Hunter Headdress", quality: "uncommon" },
      { slot: "Chest", id: 270043, name: "Dreamer's Chestguard", quality: "rare" },
    ]);
  });

  it("builds the API URL with the ruleset as realm", () => {
    expect(raiderIoUrl("EU", "Normal", "Hunt Anasie")).toBe(
      "https://forever.raider.io/api/v1/characters/profile?region=eu&realm=normal&name=Hunt+Anasie&fields=gear%2Ctalents%2Cguild");
  });
});

describe("ForeverDB page", () => {
  it("reads professions with their caps", () => {
    expect(parseForeverDbProfessions(fdbPage)).toEqual({
      professions: { Engineering: 182, Mining: 190, "First Aid": 20 },
      professionMax: { Engineering: 225, Mining: 225, "First Aid": 75 },
    });
    expect(parseForeverDbProfessions("<h1>No such character</h1>").professions).toEqual({});
  });

  it("finds the right character in search results", () => {
    const links = foreverDbLinks(fdbSearch);
    expect(links).toHaveLength(3);
    expect(pickForeverDbLink(links, "eu", "Hunt Anasie")).toBe("/armory/eu/camwow-eu4-realm-8-pvp/Hunt%20Anasie");
    expect(pickForeverDbLink(links, "us", "hunt anasie")).toBe("/armory/us/pve/Hunt-Anasie");
    expect(pickForeverDbLink(links, "eu", "Nobody")).toBeNull();
  });
});

describe("building the record", () => {
  const now = new Date("2026-11-21T08:00:00Z");
  const full = buildCharacter({ raiderIo: rio, foreverDb: { html: fdbPage, url: "https://foreverdb.net/x" }, region: "eu", now });

  it("joins both sources", () => {
    expect(full.professions.Mining).toBe(190);
    expect(full.professionsFrom).toBe(now.toISOString());
    expect(full.links.map((l) => l.label)).toEqual(["Raider.IO", "ForeverDB"]);
    expect(full.region).toBe("EU");
  });

  it("keeps the last professions when ForeverDB has none", () => {
    const next = buildCharacter({ raiderIo: { ...rio, level: 36 }, foreverDb: null, region: "eu", previous: full, now: new Date("2026-11-22T08:00:00Z") });
    expect(next.professions).toEqual(full.professions);
    expect(next.professionsFrom).toBe(full.professionsFrom);
    expect(next.level).toBe(36);
  });

  it("ignores timestamps when deciding whether anything changed", () => {
    const again = buildCharacter({ raiderIo: { ...rio, last_crawled_at: "2026-11-22T01:00:00Z" }, foreverDb: { html: fdbPage, url: "https://foreverdb.net/x" }, region: "eu", now: new Date("2026-11-22T08:00:00Z") });
    expect(fingerprint(again)).toBe(fingerprint(full));
  });
});

describe("history and change notes", () => {
  const base: SyncedCharacter = buildCharacter({ raiderIo: rio, foreverDb: { html: fdbPage, url: "u" }, region: "eu", now: new Date("2026-11-20T08:00:00Z") });
  const later: SyncedCharacter = { ...base, level: 37, professions: { ...base.professions, Mining: 205 }, syncedAt: "2026-11-21T08:00:00.000Z" };

  it("adds a point only when something moved, one per day", () => {
    const h1 = appendHistory([], base);
    expect(appendHistory(h1, { ...base, syncedAt: "2026-11-21T08:00:00.000Z" })).toBe(h1);
    const h2 = appendHistory(h1, later);
    expect(h2.map((p) => p.level)).toEqual([35, 37]);
    expect(appendHistory(h2, { ...later, level: 38 }).map((p) => p.level)).toEqual([35, 38]);
  });

  it("describes level, profession and gear changes", () => {
    const after = { ...later, equipment: [...later.equipment, { slot: "Legs", id: 10410, name: "Leggings of the Fang", quality: "rare" }] };
    expect(describeChanges(base, after)).toEqual(["Level 35 → 37", "Mining 190 → 205", "New legs: Leggings of the Fang"]);
    expect(describeChanges(null, base)[0]).toContain("First sync");
  });
});

describe("applying a sync to the app's character", () => {
  const synced = buildCharacter({ raiderIo: rio, foreverDb: { html: fdbPage, url: "u" }, region: "eu", now: new Date("2026-11-21T08:00:00Z") });

  it("takes level, class, faction and professions from a new sync", () => {
    const c = applySync({ ...DEFAULT_CHARACTER, classId: "mage", level: 12 }, synced);
    expect(c).toMatchObject({ classId: "hunter", level: 35, faction: "horde", syncedAt: synced.syncedAt });
    expect(c.professions.Engineering).toBe(182);
  });

  it("keeps manual edits made after that sync", () => {
    const edited = { ...applySync(DEFAULT_CHARACTER, synced), level: 45 };
    expect(applySync(edited, synced).level).toBe(45);
  });

  it("does nothing without a sync", () => {
    expect(applySync(DEFAULT_CHARACTER, null)).toBe(DEFAULT_CHARACTER);
  });
});

// Trimmed from a real battlepost.net character page.
const bpPage = `<h1>Kurt Barren</h1><span>37</span><div>Kurt Barren</div><div>Lv 37 Human</div><div>Survival Hunter</div>
<div>Checked just now</div><div>· last seen 16h ago</div><b>34</b><span>Avg iLvl</span><b>0</b><span>Achievements</span>
<dt>Class</dt><dd>Hunter</dd><dt>Spec</dt><dd>Survival</dd><dd>28 pts</dd><dt>Realm type</dt><dd>PvP</dd>
<dt>Last seen</dt><dd>16h ago</dd><dt>Updated</dt><dd>just now</dd><script>var x = "<div>Lv 99 Fake</div>";</script>`;

describe("BattlePost page", () => {
  const now = new Date("2026-11-23T10:00:00Z");

  it("reads level, item level, main tree and last logout", () => {
    expect(parseBattlePost(bpPage, now)).toEqual({
      level: 37, itemLevel: 34, spec: { name: "Survival", points: 28 }, lastSeen: "2026-11-22T18:00:00.000Z",
    });
    expect(parseBattlePost("<p>Not found</p>")).toBeNull();
    expect(battlePostUrl("EU", "Kurt Barren")).toBe("https://battlepost.net/en/eu/armory/kurt-barren");
  });

  it("wins over a staler Raider.IO level but keeps Raider.IO's gear", () => {
    const c = buildCharacter({ raiderIo: rio, battlePost: { html: bpPage, url: "bp" }, region: "eu", now });
    expect(c).toMatchObject({ level: 37, itemLevel: 34, spec: { name: "Survival", points: 28 }, gearFrom: rio.last_crawled_at });
    expect(c.equipment).toHaveLength(2);
    expect(c.links.map((l) => l.label)).toContain("BattlePost");
  });

  it("is ignored when it's behind Raider.IO", () => {
    const c = buildCharacter({ raiderIo: { ...rio, level: 40 }, battlePost: { html: bpPage, url: "bp" }, region: "eu", now });
    expect(c.level).toBe(40);
  });
});

describe("BattlePost gear, talents and sheet", () => {
  const page = `<a class="pd-s" href="https://www.wowhead.com/forever/item=274598"><span class="pd-t"><b class="q3">Bloodslash Axe</b><small>Main hand · iLvl 39</small></span></a>
<a class="pd-s" href="https://www.wowhead.com/forever/item=270032?ench=8"><span class="pd-t"><b class="q3">Cultist&#039;s Armguards</b><small>Wrist · iLvl 29</small></span></a>
<nav><a>Talents</a></nav><h3>Talents</h3><div>Beast Mastery</div><b>7</b><div>Marksmanship</div><b>10</b><div>Survival</div><b>11</b><span>Spent</span><b>28</b>
<b>5/5</b><b>Lethal Attacks</b><span>Rank 5/5</span><b>0/5</b><b>Efficiency</b><span>Rank 0/5</span>
<h3>Stats</h3><p>As of last logout, with gear and buffs</p><dt>Strength</dt><dd>46 (base 38)</dd><dt>Agility</dt><dd>145 (base 74)</dd>
<dt>Stamina</dt><dd>119</dd><dt>Intellect</dt><dd>69</dd><dt>Spirit</dt><dd>67</dd><h4>Melee</h4><dt>Attack power</dt><dd>382</dd>
<dt>Main hand</dt><dd>114–155 · speed 2.5 · 53.9 DPS</dd><dt>Crit</dt><dd>7.58%</dd><dt>Hit</dt><dd>1%</dd>
<h4>Ranged</h4><dt>Ranged attack power</dt><dd>481</dd><dt>Ranged weapon</dt><dd>159–196</dd><dt>Crit</dt><dd>11.06%</dd><dt>Hit</dt><dd>1%</dd><dt>Haste</dt><dd>10%</dd>
<h4>Defense</h4><dt>Armor</dt><dd>1,007 (base 56)</dd>`;
  const text = page.split(/<[^>]+>/).map((s) => s.trim()).filter(Boolean);

  it("reads equipped gear with quality and decoded names", () => {
    expect(parseBattlePostGear(page)).toEqual([
      { slot: "Main hand", id: 274598, name: "Bloodslash Axe", quality: "rare" },
      { slot: "Wrist", id: 270032, name: "Cultist's Armguards", quality: "rare" },
    ]);
  });
  it("reads talent ranks and tree points, skipping the site menu", () => {
    expect(parseBattlePostTalents(text)).toEqual({ ranks: { "Lethal Attacks": 5 }, trees: { "Beast Mastery": 7, Marksmanship: 10, Survival: 11 } });
  });
  it("reads the character sheet", () => {
    expect(parseBattlePostSheet(text)).toMatchObject({
      agility: 145, meleeAp: 382, mainHand: { min: 114, max: 155, speed: 2.5 }, offHand: null, meleeCrit: 7.58,
      rangedAp: 481, ranged: { min: 159, max: 196, speed: null }, rangedCrit: 11.06, rangedHaste: 10, armor: 1007,
    });
    expect(parseBattlePostSheet(["nothing"])).toBeNull();
  });
  it("reads a weapon's speed from its tooltip", () => {
    expect(parseWeaponTooltip(1, "Gun", "<td>41 - 78 Damage</td><th>Speed 2.80</th>")).toEqual({ id: 1, name: "Gun", min: 41, max: 78, speed: 2.8 });
  });
});

describe("BattlePost markup without item levels (26 Nov 2026)", () => {
  // Trimmed from a real battlepost.net page: the slot label no longer carries "· item level".
  const page = `<a class="pd-s pd-l" href="https://www.wowhead.com/forever/item=6422" target="_blank"><span class="pd-ic"></span><span class="pd-t"><b class="q2">Glyphed Helm</b><small>Head</small><em class="no-ench">No enchant</em></span></a>
<a class="pd-s pd-l" href="https://www.wowhead.com/forever/item=279879" target="_blank"><span class="pd-t"><b class="q3">Rune-Etched Epaulets</b><small>Shoulder</small></span></a>
<a class="pd-s pd-l" href="https://www.wowhead.com/forever/item=45" target="_blank"><span class="pd-t"><b class="q1">Bold Yellow Shirt</b><small>Shirt · 1</small></span></a>`;

  it("still reads the gear, old and new slot labels alike", () => {
    expect(parseBattlePostGear(page)).toEqual([
      { slot: "Head", id: 6422, name: "Glyphed Helm", quality: "uncommon" },
      { slot: "Shoulder", id: 279879, name: "Rune-Etched Epaulets", quality: "rare" },
      { slot: "Shirt", id: 45, name: "Bold Yellow Shirt", quality: "common" },
    ]);
  });

  it("averages item level from known items, leaving out the shirt", () => {
    const levels = new Map([[6422, 36], [279879, 39], [45, 1]]);
    expect(averageItemLevel(parseBattlePostGear(page), levels)).toBe(38);
    expect(averageItemLevel([], levels)).toBeNull();
  });

  it("keeps the last sync's gear when BattlePost has none and Raider.IO is older", () => {
    const now = new Date("2026-11-26T04:00:00Z");
    const prev = buildCharacter({ raiderIo: rio, region: "eu", now: new Date("2026-11-25T04:00:00Z") });
    const previous = { ...prev, gearFrom: "2026-11-24T21:39:58.974Z", itemLevel: 36, equipment: [{ slot: "Wrist", id: 1, name: "Branded Leather Bracers", quality: "uncommon" }] };
    const c = buildCharacter({ raiderIo: rio, region: "eu", previous, now });
    expect(c.equipment).toEqual(previous.equipment);
    expect(c.itemLevel).toBe(36);
    expect(c.gearFrom).toBe(previous.gearFrom);
  });
});

describe("BattlePost showing stored data while the Armory is down (30 Nov 2026)", () => {
  const stored = `<title>Kurt Barren - Lv 40 Human Survival Hunter</title><p>Lv 40 Human Survival Hunter</p>
<p>Checked 1d ago · last seen 1d ago</p><p>The Blizzard Armory is not responding. Showing stored data; try again shortly.</p>`;
  const now = new Date("2026-11-30T03:40:00Z");
  const base = buildCharacter({ raiderIo: { ...rio, level: 40 }, region: "eu", now });
  const weapons = { ranged: { id: 1, name: "Gun", min: 41, max: 78, speed: 2.8 } };
  const previous = { ...base, talentRanks: { "Lethal Attacks": 5 }, weapons, sheet: { agility: 117 } as never };

  it("keeps the last talent ranks, sheet and weapon stats instead of blanking them", () => {
    const c = buildCharacter({ raiderIo: { ...rio, level: 40 }, battlePost: { html: stored, url: "bp" }, region: "eu", previous, now });
    expect(c.talentRanks).toEqual({ "Lethal Attacks": 5 });
    expect(c.weapons).toEqual(weapons);
    expect(c.sheet).toEqual({ agility: 117 });
  });
  it("drops them once the talent split has changed", () => {
    const moved = { ...previous, talents: { "Beast Mastery": 99 } };
    const c = buildCharacter({ raiderIo: { ...rio, level: 40 }, battlePost: { html: stored, url: "bp" }, region: "eu", previous: moved, now });
    expect(c.talentRanks).toBeNull();
    expect(c.sheet).toBeNull();
  });
});

describe("item tooltips for gear the item database lacks", () => {
  // Trimmed from Wowhead's Forever tooltip service.
  const gun = { name: "Frosty Blunderbuss", quality: 3, tooltip: `<table><tr><td><b class="q3">Frosty Blunderbuss</b><span class="q"><br>Item Level <!--ilvl-->40</span><br>Binds when picked up<table width="100%"><tr><td>Ranged</td><th><!--scstart2:3--><span class="q1">Gun</span><!--scend--></th></tr></table><table width="100%"><tr>
    <td><span><!--dmg-->41 - 78 Damage</span></td>
    <th>Speed <!--spd-->2.80</th>
</tr></table><!--dps-->(21.25 damage per second)<br><span><!--stat7-->+4 Stamina</span><br>Durability 75 / 75</td></tr></table><table><tr><td>Requires Level <!--rlvl-->35<br><span class="q2">Equip: +<!--rtg38-->10 Attack Power.</span></td></tr></table>` };
  const shoulders = { name: "Rune-Etched Epaulets", quality: 3, tooltip: `<table><tr><td><b class="q3">Rune-Etched Epaulets</b><span class="q"><br>Item Level <!--ilvl-->41</span><table width="100%"><tr><td>Shoulder</td><th><!--scstart4:2--><span class="q1">Leather</span><!--scend--></th></tr></table><span><!--amr-->93 Armor</span><br><span><!--stat3-->+11 Agility</span><br><span><!--stat7-->+12 Stamina</span></td></tr></table><table><tr><td><span class="q2">Equip: Increased Defense +<!--rtg12-->4.</span></td></tr></table>` };

  it("reads a weapon's slot, damage, stats and equip bonuses", () => {
    expect(parseItemTooltip(274604, gun)).toMatchObject({
      name: "Frosty Blunderbuss", quality: "rare", itemLevel: 40, req: 35, itemClass: "Weapon", slot: "Ranged", subclass: "Gun",
      minDmg: 41, maxDmg: 78, speed: 2.8, dps: 21.25, stats: { stamina: 4, attack_power: 10 }, effects: "Equip: +10 Attack Power.",
    });
  });
  it("reads armour, and uses the item level when no level is required", () => {
    expect(parseItemTooltip(279879, shoulders)).toMatchObject({
      itemClass: "Armor", slot: "Shoulder", subclass: "Leather", armor: 93, req: 41, stats: { agility: 11, stamina: 12, defense: 4 },
    });
    expect(parseItemTooltip(1, {})).toBeNull();
  });
});

describe("Wowhead Forever tooltips: ratings, drops and the Armory render", () => {
  const rifle = { name: "Deep Jungle Rifle", quality: 3, icon: "inv_weapon_rifle_04", tooltip: `<table><tr><td><b class="q3">Deep Jungle Rifle</b><span class="q"><br>Item Level <!--ilvl-->63</span><br>Binds when picked up<table width="100%"><tr><td>Ranged</td><th><!--scstart2:3--><span class="q1">Gun</span><!--scend--></th></tr></table><table width="100%"><tr>
    <td><span><!--dmg-->70 - 130 Damage</span></td>
    <th>Speed <!--spd-->3.10</th>
</tr></table><!--dps-->(32.26 damage per second)<br><span><!--stat7-->+5 Stamina</span></td></tr></table><table><tr><td>Requires Level <!--rlvl-->58<br><span class="q2">Equip: Improves your chance to hit by 0.5%.</span><br><span class="q2">Equip: +<!--rtg38-->14 Attack Power.</span><div class="whtt-extra whtt-droppedby">Dropped by: Thunderhoof</div><div class="whtt-extra whtt-dropchance">Drop Chance: 29.63%</div></td></tr></table>` };
  const cape = { name: "Cape of the Black Baron", quality: 3, tooltip: `<table><tr><td><b class="q3">Cape of the Black Baron</b><span class="q"><br>Item Level <!--ilvl-->63</span><br>Binds when picked up<table width="100%"><tr><td>Back</td></tr></table><span><!--amr-->45 Armor</span><br><span><!--stat3-->+15 Agility</span></td></tr></table><table><tr><td>Requires Level <!--rlvl-->58<br><span class="q2">Equip: +<!--rtg38-->20 Attack Power.</span></td></tr></table>` };
  const breadth = { name: "Blackhand's Breadth", quality: 3, tooltip: `<table><tr><td><b class="q3">Blackhand's Breadth</b><span class="q"><br>Item Level <!--ilvl-->63</span><table width="100%"><tr><td>Trinket</td><th><span class="q1"></span></th></tr></table></td></tr></table><table><tr><td><span class="q2">Equip: Improves your chance to get a Critical Strike with Melee and Ranged attacks by 1.0%.</span><br><span class="q2">Use: Marks your target.</span></td></tr></table>` };

  it("keeps hit and crit as item-database ratings (10 and 14 per 1%)", () => {
    expect(parseItemTooltip(280020, rifle)).toMatchObject({ stats: { stamina: 5, attack_power: 14, hit: 5 }, minDmg: 70, maxDmg: 130, speed: 3.1, req: 58, icon: "inv_weapon_rifle_04" });
    expect(parseItemTooltip(13965, breadth)?.stats).toEqual({ crit: 14 });
  });
  it("reads who drops it and how often", () => {
    expect(parseItemTooltip(280020, rifle)).toMatchObject({ droppedBy: "Thunderhoof", dropChance: 29.63, source: "Drop: Thunderhoof (29.63%)", sourceTypes: ["drop"] });
  });
  it("reads slots that have no subtype, like cloaks", () => {
    expect(parseItemTooltip(13340, cape)).toMatchObject({ slot: "Back", armor: 45, stats: { agility: 15, attack_power: 20 } });
  });
  it("caps the missing required level at 60", () => {
    expect(parseItemTooltip(13965, breadth)?.req).toBe(60);
  });
  it("finds the Armory's full-body render from the avatar BattlePost shows", () => {
    const html = `<img src="https://render.worldofwarcraft.com/forever-eu/character/6938/212/6120916-avatar.jpg">`;
    expect(armoryRenderUrl(html)).toBe("https://render.worldofwarcraft.com/forever-eu/character/6938/212/6120916-main-raw.png");
    expect(armoryRenderUrl("<p>no avatar</p>")).toBeNull();
  });
});
