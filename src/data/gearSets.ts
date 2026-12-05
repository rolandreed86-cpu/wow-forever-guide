/**
 * Hand-picked level-60 gear for a full-melee Survival hunter who dual wields, fights with a pet and carries a gun: the pre-raid set (dungeons and
 * quests you can farm at 58–60) and the raid-ready set (what to aim for once raids open on 9 December 2026).
 *
 * Every candidate says how to get it. The dressing room ranks the candidates for each slot on your own character
 * with the DPS model, so the order here doesn't matter. Item stats come from Wowhead's WoW Forever tooltips
 * (snapshot step "wowhead"), falling back to the item database.
 *
 * Roland plays full melee with a pet (5 Dec 2026): melee weapons and melee stats (agility, strength, attack power,
 * hit, crit) matter most; ranged attack power does nothing for him, so a gun is judged by its stats, not its damage.
 * Rules (Roland, Nov 2026): never two-handed weapons, ranged ideally a gun, never reputation rewards, dungeons and
 * quests first; crafted, vendor and open-world gear only when switched on.
 *
 * Sources checked 5 Dec 2026:
 *  - Wowhead, Marksmanship Hunter pre-raid BiS for WoW Forever: https://www.wowhead.com/forever/guide/classes/hunter/marksmanship/bis-gear
 *  - Timesaver, Survival Hunter pre-raid BiS: https://timesaver.gg/tools/wow-forever/bis/hunter/survival
 *  - Timesaver, pre-raid BiS for Barrow Deeps, Hyjal and Onyxia: https://timesaver.gg/blog/wow-forever-pre-raid-bis
 *  - Wowhead WoW Forever item tooltips (drop chances, crafting reagents, Artisan's Tier).
 * No file in this folder may import with the "@/" alias: the snapshot script reads it with plain Node.
 */

export type SetSlot =
  | "Head" | "Neck" | "Shoulder" | "Back" | "Chest" | "Wrist" | "Hands" | "Waist" | "Legs" | "Feet"
  | "Finger" | "Trinket" | "Weapon" | "Ranged";

/** How you get a piece. Dungeon, quest and class-quest gear is always on; the rest is opt-in. */
export type GetKind = "dungeon" | "quest" | "class-quest" | "rare" | "crafted" | "vendor" | "world" | "raid";

export const GET_LABEL: Record<GetKind, string> = {
  dungeon: "Dungeon drop",
  quest: "Quest reward",
  "class-quest": "Hunter quest",
  rare: "Named rare elite",
  crafted: "Crafted",
  vendor: "Vendor",
  world: "World drop (Auction House)",
  raid: "Raid",
};

/** Kinds that count without any toggle: you can farm them with a group. */
export const ALWAYS_ON: GetKind[] = ["dungeon", "quest", "class-quest", "rare", "raid"];

export interface SetCandidate {
  id: number;
  name: string;
  slot: SetSlot;
  kind: GetKind;
  /** Where to get it, in one line. Drop chances come from the tooltip when it has them. */
  how: string;
  /** The profession and skill that make it. */
  craft?: { profession: string; skill: number; reagents?: string };
  /** Only one piece with "Unique-Equipped: Artisan's Tier" can be worn. */
  artisanTier?: boolean;
  /** How to get it in Forever isn't confirmed: you can try it on, but the best-set picker skips it. */
  unconfirmed?: boolean;
  note?: string;
}

export interface RaidPlan {
  id: string;
  name: string;
  size: number;
  bosses: number;
  note: string;
}

export interface GearSet {
  id: "pre-raid" | "raid";
  title: string;
  short: string;
  summary: string;
  /** Crafted gear counts by default (the raid set is mostly crafted epics). */
  craftedByDefault: boolean;
  candidates: SetCandidate[];
}

const PRE_RAID: SetCandidate[] = [
  // Head
  { id: 13404, name: "Mask of the Unforgiven", slot: "Head", kind: "dungeon", how: "The Unforgiven, Stratholme (Live side)" },
  { id: 280019, name: "Dinofrill Casque", slot: "Head", kind: "dungeon", how: "Thunderhoof, The Shaper's Terrace" },
  { id: 18421, name: "Backwood Helm", slot: "Head", kind: "quest", how: "Quest: The Treasure of the Shen'dralar, Dire Maul (pick the helm)" },
  { id: 226887, name: "Beastmaster's Cap", slot: "Head", kind: "class-quest", how: "Hunter quest chain to \"Saving the Best for Last\", Ironforge (Dungeon Set 2)" },
  { id: 252605, name: "Black Dragonscale Helm", slot: "Head", kind: "crafted", how: "Leatherworking 320, bind on equip (Auction House)", craft: { profession: "Leatherworking", skill: 320 } },
  // Neck
  { id: 22340, name: "Pendant of Celerity", slot: "Neck", kind: "dungeon", how: "Lord Valthalak, Upper Blackrock Spire (summoned)" },
  { id: 15411, name: "Mark of Fordring", slot: "Neck", kind: "quest", how: "Quest: In Dreams, Western Plaguelands (end of the Scholomance chain)" },
  { id: 22150, name: "Beads of Ogre Might", slot: "Neck", kind: "quest", how: "Quest: Falrin's Vendetta, Dire Maul" },
  // Shoulder
  { id: 12927, name: "Truestrike Shoulders", slot: "Shoulder", kind: "dungeon", how: "Pyroguard Emberseer, Upper Blackrock Spire" },
  { id: 18686, name: "Bone Golem Shoulders", slot: "Shoulder", kind: "dungeon", how: "Rattlegore, Scholomance" },
  { id: 226899, name: "Beastmaster's Shoulders", slot: "Shoulder", kind: "class-quest", how: "Hunter Dungeon Set 2 quest chain (Ironforge)" },
  // Back
  { id: 13340, name: "Cape of the Black Baron", slot: "Back", kind: "dungeon", how: "Baron Rivendare, Stratholme (Undead side)" },
  { id: 22269, name: "Shadow Prowler's Cloak", slot: "Back", kind: "dungeon", how: "General Drakkisath, Upper Blackrock Spire" },
  // Chest
  { id: 14637, name: "Cadaverous Armor", slot: "Chest", kind: "dungeon", how: "Random drop from the Barovs and Instructor Malicia, Scholomance (low chance)" },
  { id: 226886, name: "Beastmaster's Tunic", slot: "Chest", kind: "class-quest", how: "Hunter quest chain to \"Saving the Best for Last\", Ironforge (Dungeon Set 2)" },
  { id: 11726, name: "Savage Gladiator Chain", slot: "Chest", kind: "dungeon", how: "Gorosh the Dervish, Blackrock Depths (Ring of Law)" },
  { id: 252483, name: "Dawn Armor", slot: "Chest", kind: "crafted", how: "Leatherworking 320, bind on equip (Auction House)", craft: { profession: "Leatherworking", skill: 320 } },
  // Wrist
  { id: 22011, name: "Beastmaster's Bindings", slot: "Wrist", kind: "class-quest", how: "Quest: An Earnest Proposition, Deliana in Ironforge (hunter only)" },
  { id: 13211, name: "Slashclaw Bracers", slot: "Wrist", kind: "dungeon", how: "Halycon, Lower Blackrock Spire" },
  { id: 270125, name: "Satyrhide Armbands", slot: "Wrist", kind: "quest", how: "Dire Maul quest reward" },
  { id: 18375, name: "Bracers of the Eclipse", slot: "Wrist", kind: "dungeon", how: "Prince Tortheldrin, Dire Maul West" },
  // Hands
  { id: 13963, name: "Voone's Vice Grips", slot: "Hands", kind: "quest", how: "Quest: Maxwell's Mission, Marshal Maxwell in Burning Steppes (Lower Blackrock Spire)" },
  { id: 18349, name: "Gauntlets of Accuracy", slot: "Hands", kind: "dungeon", how: "Illyanna Ravenoak, Dire Maul West" },
  { id: 18368, name: "Gordok's Gloves", slot: "Hands", kind: "quest", how: "Quest: Unfinished Gordok Business, Dire Maul North (tribute run)" },
  { id: 15063, name: "Devilsaur Gauntlets", slot: "Hands", kind: "crafted", how: "Leatherworking 285, bind on equip (Auction House)", craft: { profession: "Leatherworking", skill: 285 } },
  // Waist
  { id: 13252, name: "Cloudrunner Girdle", slot: "Waist", kind: "dungeon", how: "Quartermaster Zigris, Lower Blackrock Spire" },
  { id: 22232, name: "Marksman's Girdle", slot: "Waist", kind: "dungeon", how: "Urok Doomhowl, Lower Blackrock Spire (summoned)" },
  { id: 18393, name: "Warpwood Binding", slot: "Waist", kind: "dungeon", how: "Tendris Warpwood, Dire Maul East" },
  { id: 22325, name: "Belt of the Trickster", slot: "Waist", kind: "dungeon", how: "Mor Grayhoof, Upper Blackrock Spire (summoned)" },
  { id: 272397, name: "Ranger's Belt", slot: "Waist", kind: "vendor", how: "Pix Xizzix, Stranglethorn Vale (vendor)" },
  // Legs
  { id: 226882, name: "Beastmaster's Pants", slot: "Legs", kind: "class-quest", how: "Quest: Anthion's Parting Words, Ironforge (Dungeon Set 2 chain)" },
  { id: 12903, name: "Legguards of the Chromatic Defier", slot: "Legs", kind: "quest", how: "Quest: Legplates of the Chromatic Defier, Western Plaguelands (Blackrock Spire materials)" },
  { id: 18524, name: "Leggings of Destruction", slot: "Legs", kind: "dungeon", how: "King Gordok, Dire Maul North" },
  { id: 18736, name: "Plaguehound Leggings", slot: "Legs", kind: "world", how: "Bind on equip from Stratholme's Crypt Beasts: usually bought on the Auction House" },
  // Feet
  { id: 18379, name: "Odious Greaves", slot: "Feet", kind: "dungeon", how: "Immol'thar, Dire Maul West" },
  { id: 13967, name: "Windreaver Greaves", slot: "Feet", kind: "dungeon", how: "Kirtonos the Herald, Scholomance (summoned)" },
  { id: 226881, name: "Beastmaster's Treads", slot: "Feet", kind: "class-quest", how: "Hunter Dungeon Set 2 quest chain (Ironforge)" },
  { id: 13402, name: "Timmy's Galoshes", slot: "Feet", kind: "dungeon", how: "Timmy the Cruel, Stratholme (Live side)" },
  { id: 14616, name: "Bloodmail Boots", slot: "Feet", kind: "dungeon", how: "Random drop in Scholomance" },
  // Rings
  { id: 260217, name: "Eagle's Head Signet", slot: "Finger", kind: "quest", how: "Quest: Blackmaw Reclamation, Blackmaw Hold" },
  { id: 18500, name: "Tarnished Elven Ring", slot: "Finger", kind: "dungeon", how: "Gordok Tribute chest, Dire Maul North" },
  { id: 17713, name: "Blackstone Ring", slot: "Finger", kind: "dungeon", how: "Princess Theradras, Maraudon" },
  { id: 13098, name: "Painweaver Band", slot: "Finger", kind: "dungeon", how: "General Drakkisath, Upper Blackrock Spire" },
  { id: 18314, name: "Ring of Demonic Guile", slot: "Finger", kind: "dungeon", how: "Alzzin the Wildshaper, Dire Maul East" },
  { id: 272408, name: "Cutthroat's Signet", slot: "Finger", kind: "vendor", how: "Pix Xizzix, Stranglethorn Vale (vendor)" },
  // Trinkets
  { id: 11815, name: "Hand of Justice", slot: "Trinket", kind: "dungeon", how: "Emperor Dagran Thaurissan, Blackrock Depths", note: "Its extra-attack proc isn't in the estimate, so it's worth more for melee than its DPS number shows." },
  { id: 13965, name: "Blackhand's Breadth", slot: "Trinket", kind: "quest", how: "Quest: General Drakkisath's Demise, Marshal Maxwell in Burning Steppes" },
  { id: 280065, name: "Behemoth Bones", slot: "Trinket", kind: "dungeon", how: "Blackmaw Behemoth, Blackmaw Hold" },
  { id: 22321, name: "Heart of Wyrmthalak", slot: "Trinket", kind: "dungeon", how: "Overlord Wyrmthalak, Lower Blackrock Spire" },
  { id: 280071, name: "Flamebreak Talisman", slot: "Trinket", kind: "dungeon", how: "Unbound Spirit, Blackmaw Hold" },
  { id: 18473, name: "Royal Seal of Eldre'Thalas", slot: "Trinket", kind: "class-quest", how: "Quest: The Greatest Race of Hunters, Dire Maul (hunter only)" },
  { id: 260205, name: "Highborne Research Tablet", slot: "Trinket", kind: "quest", how: "Quest: Your Final Reward, Azshara" },
  { id: 13213, name: "Smolderweb's Eye", slot: "Trinket", kind: "dungeon", how: "Mother Smolderweb, Lower Blackrock Spire" },
  // One-handed weapons (main or off hand): what a full-melee hunter fights with
  { id: 22378, name: "Ravenholdt Slicer", slot: "Weapon", kind: "quest", how: "Quest: The Perfect Poison, Dirk Thunderwood in Silithus (pick the sword)" },
  { id: 22377, name: "The Thunderwood Poker", slot: "Weapon", kind: "quest", how: "Quest: The Perfect Poison, Dirk Thunderwood in Silithus (pick the dagger)" },
  { id: 12940, name: "Dal'Rend's Sacred Charge", slot: "Weapon", kind: "dungeon", how: "Warchief Rend Blackhand, Upper Blackrock Spire (main hand only)" },
  { id: 18737, name: "Bone Slicing Hatchet", slot: "Weapon", kind: "dungeon", how: "Maleki the Pallid, Stratholme (Undead side)" },
  { id: 13368, name: "Bonescraper", slot: "Weapon", kind: "dungeon", how: "Baron Rivendare, Stratholme (Undead side)" },
  { id: 15806, name: "Mirah's Song", slot: "Weapon", kind: "quest", how: "Quest: Kirtonos the Herald, Eva Sarkhoff in Western Plaguelands (Scholomance)" },
  { id: 18484, name: "Cho'Rush's Blade", slot: "Weapon", kind: "dungeon", how: "Cho'Rush the Observer, Dire Maul North" },
  { id: 13246, name: "Argent Avenger", slot: "Weapon", kind: "quest", how: "Quest: The Argent Hold, Lord Maxwell Tyrosus in Eastern Plaguelands" },
  { id: 22404, name: "Willey's Back Scratcher", slot: "Weapon", kind: "dungeon", how: "Cannon Master Willey, Stratholme (Live side, main hand only)" },
  { id: 22322, name: "The Jaw Breaker", slot: "Weapon", kind: "dungeon", how: "Mor Grayhoof, Upper Blackrock Spire (summoned)" },
  { id: 12590, name: "Felstriker", slot: "Weapon", kind: "dungeon", how: "Warchief Rend Blackhand, Upper Blackrock Spire (rare drop)", note: "Its proc (every attack hits and crits for 3 sec) isn't in the estimate." },
  { id: 11684, name: "Ironfoe", slot: "Weapon", kind: "dungeon", how: "Emperor Dagran Thaurissan, Blackrock Depths (rare drop, main hand only)", note: "Its extra-attack proc isn't in the estimate." },
  { id: 280021, name: "Tooth of the Matriarch", slot: "Weapon", kind: "dungeon", how: "Direhorn Matriarch, The Shaper's Terrace" },
  { id: 286613, name: "King Mosh's Tooth", slot: "Weapon", kind: "rare", how: "King Mosh, Un'Goro Crater (rare elite)" },
  { id: 12783, name: "Heartseeker", slot: "Weapon", kind: "crafted", how: "Blacksmithing 320, bind on equip (Auction House)", craft: { profession: "Blacksmithing", skill: 320 } },
  { id: 2163, name: "Shadowblade", slot: "Weapon", kind: "world", how: "Rare world drop: Auction House" },
  // Ranged
  { id: 280020, name: "Deep Jungle Rifle", slot: "Ranged", kind: "dungeon", how: "Thunderhoof, The Shaper's Terrace" },
  { id: 2099, name: "Dwarven Hand Cannon", slot: "Ranged", kind: "world", how: "Rare world drop: Auction House" },
];

/** Raid-tier gear you can make or buy once raids open: crafted from Malleable Essence of Nature (disenchanted raid loot). */
const RAID_TIER: SetCandidate[] = [
  {
    id: 279273, name: "Hyper Deluxe Sniper Rifle Mk XVII", slot: "Ranged", kind: "crafted",
    how: "Engineering 300: you can make this yourself with Malleable Essence of Nature from Barrow Deeps or Hyjal Summit",
    craft: { profession: "Engineering", skill: 300, reagents: "Malleable Essence of Nature" },
  },
  {
    id: 18282, name: "Core Marksman Rifle", slot: "Ranged", kind: "crafted", how: "Engineering 300 (schematic source in Forever not confirmed yet)",
    craft: { profession: "Engineering", skill: 300 }, unconfirmed: true,
    note: "Its schematic dropped in Molten Core in Classic, which isn't in Forever yet, so the best-set picker leaves it out.",
  },
  {
    id: 279259, name: "Ironwood Blade", slot: "Weapon", kind: "crafted", how: "Blacksmithing 300 with Malleable Essence of Nature, bind on equip",
    craft: { profession: "Blacksmithing", skill: 300, reagents: "Malleable Essence of Nature" },
  },
  {
    id: 279261, name: "Greenhammer", slot: "Weapon", kind: "crafted", how: "Blacksmithing 300 with Malleable Essence of Nature, bind on equip",
    craft: { profession: "Blacksmithing", skill: 300, reagents: "Malleable Essence of Nature" },
  },
  {
    id: 279257, name: "Mourning Handguards", slot: "Hands", kind: "crafted", how: "Leatherworking 300 with 2 Malleable Essence of Nature, bind on equip",
    craft: { profession: "Leatherworking", skill: 300, reagents: "Malleable Essence of Nature ×2, Fel Hide, Fel Leather ×12" },
  },
  {
    id: 273900, name: "Wildstalker's Legguards", slot: "Legs", kind: "crafted", artisanTier: true,
    how: "Leatherworking 300, bind on equip: buy it or bring the materials to a leatherworker",
    craft: { profession: "Leatherworking", skill: 300, reagents: "Malleable Essence of Nature" },
    note: "The crafter needs the pattern from Guardians of Hyjal; you don't. Only one Artisan's Tier piece can be worn.",
  },
  {
    id: 273901, name: "Wildstalker's Gauntlets", slot: "Hands", kind: "crafted", artisanTier: true,
    how: "Leatherworking 300, bind on equip: buy it or bring the materials to a leatherworker",
    craft: { profession: "Leatherworking", skill: 300, reagents: "Malleable Essence of Nature" },
    note: "Only one Artisan's Tier piece can be worn.",
  },
  {
    id: 273902, name: "Wildstalker's Spaulders", slot: "Shoulder", kind: "crafted", artisanTier: true,
    how: "Leatherworking 300, bind on equip: buy it or bring the materials to a leatherworker",
    craft: { profession: "Leatherworking", skill: 300, reagents: "Malleable Essence of Nature" },
    note: "Only one Artisan's Tier piece can be worn.",
  },
  {
    id: 273903, name: "Wildstalker's Greaves", slot: "Feet", kind: "crafted", artisanTier: true,
    how: "Leatherworking 300, bind on equip: buy it or bring the materials to a leatherworker",
    craft: { profession: "Leatherworking", skill: 300, reagents: "Malleable Essence of Nature" },
    note: "Only one Artisan's Tier piece can be worn.",
  },
];

export const RAID_PLANS: RaidPlan[] = [
  { id: "barrow-deeps", name: "Barrow Deeps", size: 10, bosses: 8, note: "Under Mount Hyjal, no attunement. Tier 1 Wildstalker Armor drops here and in Hyjal Summit." },
  { id: "hyjal-summit", name: "Hyjal Summit", size: 20, bosses: 13, note: "Peak of Mount Hyjal, no attunement. Disenchanted loot gives Malleable Essence of Nature for the crafted epics." },
  { id: "onyxias-lair", name: "Onyxia's Lair", size: 40, bosses: 1, note: "Needs the Drakefire Amulet in your bags: Alliance start \"Dragonkin Menace\" from Helendis Riverhorn, finish at General Drakkisath in UBRS. Bring fire resistance." },
];

/** What raid-ready means beyond gear: the parts the dressing room can't check for you. */
export const RAID_CHECKLIST = [
  "Hit: about 9% so specials and shots don't miss a raid boss (level 63). The dressing room adds up your hit from gear.",
  "Drakefire Amulet attunement for Onyxia's Lair (UBRS chain). Keep it in your bags.",
  "Fire resistance for Onyxia: Pendant of Celerity, Heart of Wyrmthalak and Flamebreak Talisman carry some.",
  "As full melee, your gun matters for its stats only: one with attack power (Deep Jungle Rifle) helps your melee, ranged attack power doesn't. Engineering 300 still lets you craft the raid-tier rifle for pulls.",
];

export const GEAR_SETS: GearSet[] = [
  {
    id: "pre-raid",
    title: "Pre-raid best in slot",
    short: "Pre-raid",
    summary: "Dungeon drops and quest rewards you can farm at 58–60 before raids open: Stratholme, Scholomance, Blackrock Spire, Dire Maul, Blackmaw Hold and The Shaper's Terrace.",
    craftedByDefault: false,
    candidates: PRE_RAID,
  },
  {
    id: "raid",
    title: "Raid ready at level 60",
    short: "Raid ready",
    summary: "The pre-raid set plus the raid-tier epics you can craft or buy once Malleable Essence of Nature comes out of Barrow Deeps and Hyjal Summit. Raid boss loot tables aren't public yet: they'll be added once they're datamined after 9 December.",
    craftedByDefault: true,
    candidates: [...PRE_RAID, ...RAID_TIER],
  },
];

/** Every item id the gear sets mention, for the snapshot to fetch tooltips for. */
export const GEAR_SET_IDS: number[] = [...new Set([...PRE_RAID, ...RAID_TIER].map((c) => c.id))];
