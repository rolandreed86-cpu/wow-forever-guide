/**
 * What a balance change means for you: which of your talents, rotation, pet and gear it touches.
 *
 * Two layers:
 *  - Automatic: talent and spell names in the change are matched against each recommended build (talents and
 *    rotation), your synced talents, and pet and gear keywords. New changes get flagged without any curation.
 *  - Curated: hand-written notes for changes that need judgement, written for a full-melee Survival hunter with
 *    a pet who dual wields (Roland's playstyle since 5 Dec 2026), with a line per recommended build.
 */
import type { BalanceEntry, BalanceKind } from "./balance";
import { HUNTER_BUILDS, type RecommendedBuild } from "@/data/talentBuilds";

export type ImpactArea = "talents" | "rotation" | "pet" | "gear";
export const AREA_LABEL: Record<ImpactArea, string> = { talents: "Talents", rotation: "Rotation", pet: "Pet", gear: "Gear" };

/** high: you'll feel it. medium: worth knowing. low: touches something you use a little. none: not your build. */
export type Severity = "high" | "medium" | "low" | "none";
const RANK: Record<Severity, number> = { none: 0, low: 1, medium: 2, high: 3 };

/** The build the app treats as yours: full melee Survival with a pet, dual wielding. */
export const YOUR_BUILD_ID = "sv-melee";

interface CuratedImpact {
  match: RegExp;
  areas: ImpactArea[];
  /** Severity per build id; builds not listed use `other`. */
  severity: Partial<Record<string, Severity>> & { other: Severity };
  /** What it means for full melee with a pet. */
  forYou: string;
  /** Short notes for the other recommended builds. */
  byBuild?: Partial<Record<string, string>>;
  /** Overrides the direction read from the wording, when it's misleading. */
  kind?: BalanceKind;
}

const CURATED: CuratedImpact[] = [
  {
    match: /Strider Kick now shares a cooldown with Aimed Shot and Multi-Shot/i,
    areas: ["talents", "rotation"],
    severity: { "sv-melee": "low", "sv-weave": "medium", "mm-weave": "high", other: "none" },
    forYou: "You never cast Aimed Shot in melee, so on a single target Strider Kick still goes off every 8 seconds. On packs, a Multi-Shot now costs you a Strider Kick: in melee, keep pressing Strider Kick and skip Multi-Shot.",
    byBuild: {
      "sv-weave": "Weaving loses the free kick between shots: Strider Kick, Aimed Shot and Multi-Shot now take turns on one cooldown. Use Strider Kick on single targets, Multi-Shot only on packs.",
      "mm-weave": "Aimed Shot and Multi-Shot are core to this build, so weaving Strider Kick now costs you a shot. Treat Strider Kick as a filler for when you're already in melee.",
    },
  },
  {
    match: /Arcane Shot reduced by approximately 30%/i,
    areas: ["rotation"],
    severity: { "sv-melee": "low", bm: "low", "sv-weave": "medium", "mm-weave": "high", other: "low" },
    forYou: "Arcane Shot isn't in your melee rotation: Summon Hawk takes its cooldown, and the hawk is a separate line. Little change for you.",
    byBuild: {
      "sv-weave": "Arcane Shot is your opener and ranged filler with Improved Arcane Shot: about 30% less from it.",
      "mm-weave": "Arcane Shot on cooldown is a big part of this build's damage, so this is its largest single loss.",
      bm: "You mostly spend Arcane Shot's cooldown on Summon Hawk, so this barely touches you.",
    },
  },
  {
    match: /Hunter's Mark now grants 90 Ranged Attack Power/i,
    areas: ["rotation"],
    severity: { "sv-melee": "low", other: "medium" },
    forYou: "Only ranged attack power was cut, so your melee hits are unchanged. Keep Hunter's Mark up anyway: Expose Prey needs it for Mongoose Bite. Your hawks, which scale with ranged attack power, lose a little.",
    byBuild: { "sv-weave": "Your Auto Shots and Arcane Shot lose up to 53 ranged attack power on marked targets.", "mm-weave": "Less ranged attack power on every shot at a marked target.", bm: "Less ranged attack power for you and your hawks." },
  },
  {
    match: /Trueshot Aura now grants 90/i,
    areas: ["talents"],
    severity: { "sv-melee": "none", other: "low" },
    forYou: "Not in your build. Ranged hunters in your group give a little less ranged attack power.",
    byBuild: { "sv-weave": "10 less ranged attack power for you and your party.", "mm-weave": "10 less ranged attack power for you and your party.", bm: "10 less ranged attack power for you and your party." },
  },
  {
    match: /Lone Wolf now increases damage/i,
    areas: ["talents"],
    severity: { other: "none" },
    forYou: "You fight with a pet, so Lone Wolf isn't for you. The petless Marksmanship build loses about 4% damage.",
  },
  {
    match: /Volley now has a 30 second cooldown/i,
    areas: ["rotation"],
    severity: { "sv-melee": "low", other: "low" },
    forYou: "Only matters on big trash pulls: Volley can't be chained any more, so it's one Volley, then back to melee.",
  },
  {
    match: /Summon Hawk damage reduced by approximately 25%/i,
    areas: ["talents", "rotation"],
    severity: { "sv-melee": "medium", bm: "medium", other: "none" },
    forYou: "Your build takes Summon Hawk with 5 points of Unleashed Fury, so your hawks hit about 25% softer. On 8 Dec Blizzard said this cut went too far and walked part of it back, without saying by how much.",
  },
  {
    match: /Summon Hawk's damage was previously reduced by too much/i,
    areas: ["talents"],
    severity: { "sv-melee": "medium", bm: "medium", other: "none" },
    forYou: "Part of the 4 Dec hawk nerf undone. Your hawks end up somewhere between the old damage and 25% less.",
  },
  {
    match: /Pet auto attack damage reduced by 20%/i,
    areas: ["pet"],
    severity: { "sv-melee": "high", bm: "high", "sv-weave": "medium", other: "medium" },
    forYou: "The change that hits you most. Your pet's white hits are most of its damage, so expect up to 20% less pet damage. Blizzard calls it a bug fix: pets had been getting more damage than intended. Your gear and talents don't need to change.",
    byBuild: { bm: "The biggest loss for Beast Mastery, where the pet does a large share of the damage." },
  },
  {
    match: /Pet Base Health increased|Pet Health Scaling increased/i,
    areas: ["pet"],
    severity: { "sv-melee": "medium", other: "low" },
    forYou: "Your pet gets 25% more health. Good for you: you and the pet stand in melee together, so it takes the same cleaves you do.",
  },
  {
    match: /Mend Pet healing increased/i,
    areas: ["pet"],
    severity: { "sv-melee": "low", other: "low" },
    forYou: "Mend Pet heals 25% more, matching the extra pet health.",
  },
  {
    match: /Hunter pets were not gaining the correct amount of hit/i,
    areas: ["pet", "gear"],
    severity: { "sv-melee": "medium", other: "low" },
    forYou: "Your pet's hit chance now comes from your Ranged Hit, so it will miss more than before. Hit on gear raises ranged hit too, so +Hit gear now also helps your pet: the gear picks already weight Hit highly, so nothing to change there.",
  },
  {
    match: /Priest and Hunter talents from the early development of Forever were unintentionally accessible/i,
    areas: ["talents"],
    severity: { other: "medium" },
    forYou: "Blizzard refunded points spent on leftover early-beta talents. If you log in with unspent points, re-spend them: the Talents tab has your build.",
  },
];

/** Talent and ability names to look for in a change's text, per build. */
function buildNames(b: RecommendedBuild): { talents: Set<string>; rotation: string } {
  return { talents: new Set([...b.order, ...b.legacy].map((s) => s.talent)), rotation: b.rotation.join(" ") };
}
const BUILD_NAMES = new Map(HUNTER_BUILDS.map((b) => [b.id, buildNames(b)]));

/** Words that point at the pet, and at stats that change how gear is valued. */
const PET = /\bpets?\b|mend pet|beast|hawk/i;
const GEAR = /\b(hit|crit(?:ical)?|agility|strength|stamina|intellect|attack power|weapon damage|dual wield|off[- ]hand|main[- ]hand|weapon speed|haste|armor|set bonus|tier \d|-piece|\d-pc)\b/i;
const ABILITIES = ["Raptor Strike", "Mongoose Bite", "Serpent Sting", "Arcane Shot", "Multi-Shot", "Aimed Shot", "Auto Shot", "Rapid Fire", "Hunter's Mark", "Volley", "Wing Clip", "Counterattack", "Strider Kick", "Summon Hawk", "Aspect of the Beast", "Aspect of the Hawk", "Bestial Wrath", "Intimidation"];

export interface BuildImpact {
  buildId: string;
  severity: Severity;
  note: string | null;
  /** Talents of this build named in the change. */
  talents: string[];
}

export interface Impact {
  severity: Severity;
  areas: ImpactArea[];
  /** What it means for you (full melee + pet). */
  forYou: string | null;
  /** Talents of yours (your build or synced talents) the change names. */
  yourTalents: string[];
  builds: BuildImpact[];
  kind: BalanceKind;
}

const contains = (text: string, name: string) => new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\']/g, (c) => (c === "'" ? "['’]" : `\\${c}`))}\\b`, "i").test(text);

/**
 * How a change affects a hunter. `synced` is the character's own talent ranks, if any, so a talent you have
 * but the recommended build doesn't still counts. Non-hunter changes return "none".
 */
export function hunterImpact(e: BalanceEntry, synced?: Record<string, number> | null, yourBuild = YOUR_BUILD_ID): Impact {
  const none: Impact = { severity: "none", areas: [], forYou: null, yourTalents: [], builds: [], kind: e.kind };
  if (e.cls !== "Hunter" && e.cls !== null) return none;
  const text = e.text;
  const curated = CURATED.find((c) => c.match.test(text));

  const builds: BuildImpact[] = HUNTER_BUILDS.map((b) => {
    const names = BUILD_NAMES.get(b.id)!;
    const talents = [...names.talents].filter((t) => contains(text, t));
    const inRotation = ABILITIES.some((a) => contains(text, a) && contains(names.rotation, a));
    let severity: Severity;
    let note: string | null = null;
    if (curated) {
      severity = curated.severity[b.id] ?? curated.severity.other;
      note = b.id === yourBuild ? curated.forYou : curated.byBuild?.[b.id] ?? null;
    } else {
      severity = talents.length || inRotation ? (e.kind === "fix" || e.kind === "change" ? "low" : "medium") : PET.test(text) && !talents.includes("Lone Wolf") ? "low" : "none";
      if (e.cls === null) severity = severity === "none" && GEAR.test(text) ? "low" : severity;
    }
    return { buildId: b.id, severity, note, talents };
  });

  const mine = builds.find((b) => b.buildId === yourBuild) ?? builds[0];
  const yourTalents = new Set(mine.talents);
  for (const [t, r] of Object.entries(synced ?? {})) if (r > 0 && contains(text, t)) yourTalents.add(t);

  const areas = new Set<ImpactArea>(curated?.areas ?? []);
  if (!curated) {
    if (yourTalents.size) areas.add("talents");
    if (ABILITIES.some((a) => contains(text, a))) areas.add("rotation");
    if (PET.test(text)) areas.add("pet");
    if (GEAR.test(text)) areas.add("gear");
  }
  let severity = mine.severity;
  // A talent you actually have that the recommended build doesn't: still yours.
  if (!curated && severity === "none" && yourTalents.size) severity = "low";

  let forYou = mine.note;
  if (!forYou && !curated && severity !== "none") {
    const bits: string[] = [];
    if (yourTalents.size) bits.push(`Touches ${[...yourTalents].join(", ")}, which ${yourTalents.size > 1 ? "are" : "is"} in your build.`);
    else if (areas.has("pet")) bits.push("Touches your pet.");
    if (areas.has("gear")) bits.push("Changes a stat your gear picks weigh; the app's gear weights don't change yet.");
    forYou = bits.join(" ") || null;
  }
  return { severity, areas: [...areas], forYou, yourTalents: [...yourTalents], builds, kind: curated?.kind ?? e.kind };
}

export const severityAtLeast = (s: Severity, min: Severity) => RANK[s] >= RANK[min];
export const SEVERITY_LABEL: Record<Severity, string> = { high: "Big for you", medium: "Affects you", low: "Minor for you", none: "Not your build" };

/** Hunter changes since a date that touch your build, worst first: for callouts on other pages. */
export function yourRecentChanges(entries: BalanceEntry[], opts: { since: string; area?: ImpactArea; synced?: Record<string, number> | null; min?: Severity }) {
  return entries
    .filter((e) => e.date >= opts.since && (e.cls === "Hunter" || e.cls === null))
    .map((e) => ({ entry: e, impact: hunterImpact(e, opts.synced) }))
    .filter(({ impact }) => severityAtLeast(impact.severity, opts.min ?? "low") && (!opts.area || impact.areas.includes(opts.area)))
    .sort((a, b) => RANK[b.impact.severity] - RANK[a.impact.severity] || b.entry.date.localeCompare(a.entry.date));
}
