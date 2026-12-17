/**
 * Class balance changes (buffs, nerfs and fixes) for WoW Forever, read from Blizzard's own posts.
 * No imports, so the Node sync script (scripts/sync-balance.ts) can load this file directly.
 *
 * Sources, both official and keyless (Discourse JSON on Blizzard's forums, which robots.txt allows):
 *   Hotfix thread   us.forums.blizzard.com/en/wow/t/2403040.json
 *                   One living blue post that Blizzard updates with every hotfix, newest date first. Its title
 *                   changes with the date ("WoW: Forever Hotfixes - December 8, 2026"), the topic id does not.
 *   Announcements   Blue "Class Tuning Incoming" style topics in the WoW Forever forums. Changes in them show
 *                   as "announced" until the same line turns up in the hotfix thread.
 */

export type BalanceClass = "Druid" | "Hunter" | "Mage" | "Paladin" | "Priest" | "Rogue" | "Shaman" | "Warlock" | "Warrior";
export const BALANCE_CLASSES: BalanceClass[] = ["Druid", "Hunter", "Mage", "Paladin", "Priest", "Rogue", "Shaman", "Warlock", "Warrior"];

export const SPECS: Record<BalanceClass, string[]> = {
  Druid: ["Balance", "Feral", "Feral Combat", "Restoration", "Guardian"],
  Hunter: ["Beast Mastery", "Marksmanship", "Survival"],
  Mage: ["Arcane", "Fire", "Frost"],
  Paladin: ["Holy", "Protection", "Retribution"],
  Priest: ["Discipline", "Holy", "Shadow"],
  Rogue: ["Assassination", "Combat", "Subtlety"],
  Shaman: ["Elemental", "Enhancement", "Restoration"],
  Warlock: ["Affliction", "Demonology", "Destruction"],
  Warrior: ["Arms", "Fury", "Protection"],
};

/** buff / nerf: a number moved. fix: a bug fix with no clear direction. change: anything else (reworks, mixed). */
export type BalanceKind = "buff" | "nerf" | "fix" | "change";

export interface BalanceSource {
  /** "hotfix" for the living hotfix thread, "announcement" for a blue tuning post. */
  kind: "hotfix" | "announcement";
  title: string;
  url: string;
}

export interface BalanceEntry {
  /** Stable id: date + class + a hash of the text, so the same line is recognised across syncs. */
  id: string;
  /** ISO date (YYYY-MM-DD) the change went live, or the announcement date. */
  date: string;
  /** "live" once it is in the hotfix thread, "announced" while it's only in a tuning post. */
  status: "live" | "announced";
  /** Null for changes to every class (e.g. Stamina). */
  cls: BalanceClass | null;
  spec: string | null;
  /** Section of the post: "Classes", "Races" or "Items and Spells" (only class items are kept). */
  section: string;
  kind: BalanceKind;
  text: string;
  /** Developers' notes that go with this change. */
  notes: string[];
  source: BalanceSource;
}

export interface BalanceFile {
  fetchedAt: string;
  /** Announcement topic ids already seen, so the sync re-reads them directly. */
  announcements: { id: number; title: string; date: string; url: string }[];
  entries: BalanceEntry[];
}

export const HOTFIX_TOPIC_ID = 2403040;
export const FORUM = "https://us.forums.blizzard.com/en/wow";
export const topicUrl = (id: number) => `${FORUM}/t/${id}`;
export const topicJsonUrl = (id: number) => `${FORUM}/t/${id}.json`;

// ── A tiny HTML reader for Discourse's "cooked" post HTML (well formed: p, ul, li, strong, em, hr, a, br).

interface El {
  tag: string;
  children: Node[];
}
type Node = El | string;

const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "wbr"]);

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&(rsquo|lsquo);/g, "'").replace(/&(rdquo|ldquo);/g, '"').replace(/&ndash;/g, "–").replace(/&mdash;/g, "—").replace(/&hellip;/g, "…")
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function parseHtml(html: string): El {
  const root: El = { tag: "root", children: [] };
  const stack: El[] = [root];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>|([^<]+)|(<)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined || m[5] !== undefined) {
      top.children.push(decodeEntities(m[4] ?? m[5]));
      continue;
    }
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const at = stack.map((e) => e.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const el: El = { tag, children: [] };
    top.children.push(el);
    if (!VOID.has(tag) && !m[3]) stack.push(el);
  }
  return root;
}

const isEl = (n: Node): n is El => typeof n !== "string";
const clean = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

function textOf(n: Node, skip?: (e: El) => boolean): string {
  if (!isEl(n)) return n;
  if (skip?.(n)) return "";
  return n.children.map((c) => textOf(c, skip)).join("");
}

/** A list item's own text, without its nested lists. */
const ownText = (li: El) => clean(textOf(li, (e) => e.tag === "ul" || e.tag === "ol"));
const subList = (li: El) => li.children.find((c): c is El => isEl(c) && (c.tag === "ul" || c.tag === "ol"));
const items = (ul: El) => ul.children.filter((c): c is El => isEl(c) && c.tag === "li");
/** "<li><strong>Hunter</strong><ul>…" → "Hunter": the item is only a bold label. */
function label(li: El): string | null {
  const own = li.children.filter((c) => !(isEl(c) && (c.tag === "ul" || c.tag === "ol")) && !(typeof c === "string" && !c.trim()));
  if (own.length !== 1 || !isEl(own[0])) return null;
  const only = own[0];
  if (only.tag === "strong" || only.tag === "b") return clean(textOf(only));
  // "<li><p><strong>Hunter</strong></p><ul>…": the same label wrapped in a paragraph.
  if (only.tag === "p") {
    const inner = only.children.filter((c) => !(typeof c === "string" && !c.trim()));
    if (inner.length === 1 && isEl(inner[0]) && (inner[0].tag === "strong" || inner[0].tag === "b")) return clean(textOf(inner[0]));
  }
  return null;
}
const isDevNote = (s: string) => /^developers'? notes?:/i.test(s);

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** "December 8, 2026" → "2026-12-08". */
export function parseDate(s: string): string | null {
  const m = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(clean(s));
  if (!m) return null;
  const mo = MONTHS.indexOf(m[1].toLowerCase());
  if (mo < 0) return null;
  return `${m[3]}-${String(mo + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

// ── Buff or nerf?

const LOWER_IS_BETTER = /cool ?down|\bcost\b|mana cost|cast(ing)? time|energy|rage cost|global cooldown|\bdelay\b|recharge/i;

/** The last number in a run like "2/4/6/8/10%" or "1.2". */
function lastNumber(s: string): number | null {
  const nums = s.match(/\d+(?:\.\d+)?/g);
  return nums ? Number(nums[nums.length - 1]) : null;
}

/**
 * Reads the direction of a change from Blizzard's wording. "(was X)" comparisons win, because a line like
 * "Lone Wolf now increases damage by 15% (was 20%)" is a nerf despite the word "increases".
 */
export function classify(text: string): BalanceKind {
  const t = clean(text);
  if (/^fixed\b|^corrected\b/i.test(t)) {
    if (/reduced by too much|lower than intended|too little/i.test(t)) return "buff";
    if (/\btoo much\b|more than intended|higher than intended|unintentionally (?:receive|gain)/i.test(t)) return "nerf";
    return "fix";
  }
  const was = /(\d+(?:[./]\d+)*%?)[^()\d]*\((?:was|from)\s+([^)]*)\)/i.exec(t);
  if (was) {
    const before = t.slice(0, was.index + was[0].length);
    const now = lastNumber(was[1]);
    const old = lastNumber(was[2]);
    if (now !== null && old !== null && now !== old) {
      const lowerBetter = LOWER_IS_BETTER.test(before) && !/damage taken|reduces damage|refund|restor|return/i.test(before);
      return (now > old) !== lowerBetter ? "buff" : "nerf";
    }
  }
  if (/now (?:has|have) an? \d+[ -]second cooldown|now shares? (?:a|its) cooldown|no longer (?:benefits|stacks|affects|grants|increases|works|triggers)/i.test(t)) return "nerf";
  const cdDown = /(cool ?down|cost|cast(?:ing)? time)[^.]*\b(reduced|decreased|lowered)\b|\b(reduces|decreases|lowers) the (?:mana |energy |rage )?(cost|cool ?down|cast(?:ing)? time)/i.test(t);
  const cdUp = /(cool ?down|cost|cast(?:ing)? time)[^.]*\bincreased\b/i.test(t);
  if (cdDown) return "buff";
  if (cdUp) return "nerf";
  if (/\b(reduced|decreased|lowered|weakened)\b/i.test(t)) return "nerf";
  if (/\b(increased|increases|improved|now also|additionally)\b/i.test(t)) return "buff";
  return "change";
}

// ── Reading a post.

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
/** Text used to match the same line across the hotfix thread and an announcement. */
export const normalise = (s: string) => clean(s).toLowerCase().replace(/[^a-z0-9%./]+/g, " ").trim();
const makeId = (date: string, cls: string | null, text: string) => `${date}-${(cls ?? "all").toLowerCase()}-${hash(normalise(text))}`;

const CLASS_SET = new Set<string>(BALANCE_CLASSES);
const asClass = (s: string | null): BalanceClass | null => (s && CLASS_SET.has(s) ? (s as BalanceClass) : null);

/** Sections worth keeping. Item and race sections only keep lines that name a class. */
const SECTIONS = /^(classes|class changes|races|items and spells|items|spells|player versus player)$/i;
const mentionsClass = (t: string) => BALANCE_CLASSES.find((c) => new RegExp(`\\b${c}s?\\b`).test(t)) ?? null;

interface Ctx {
  date: string;
  section: string;
  status: BalanceEntry["status"];
  source: BalanceSource;
  out: BalanceEntry[];
}

function push(ctx: Ctx, cls: BalanceClass | null, spec: string | null, text: string): BalanceEntry {
  const e: BalanceEntry = {
    id: makeId(ctx.date, cls, text), date: ctx.date, status: ctx.status, cls, spec, section: ctx.section,
    kind: classify(text), text, notes: [], source: ctx.source,
  };
  ctx.out.push(e);
  return e;
}

/** Walks one list. `cls`/`spec` say where we are; notes attach to the next change (or the last one, if nested). */
function walk(ul: El, ctx: Ctx, cls: BalanceClass | null, spec: string | null, sectionClassOnly: boolean) {
  let pending: string[] = [];
  let curSpec = spec;
  let last: BalanceEntry | null = null;
  const added: BalanceEntry[] = [];
  for (const li of items(ul)) {
    const lab = label(li);
    const own = ownText(li);
    const sub = subList(li);
    // A class heading: <li><strong>Hunter</strong><ul>…</ul></li>
    const labClass = asClass(lab);
    if (labClass && sub && !cls) {
      // A note right before the class groups introduces the whole round, not the line above it.
      pending = [];
      walk(sub, ctx, labClass, null, false);
      continue;
    }
    // A spec heading, bold or (Blizzard's slip) plain: "Combat" on its own line.
    const specName = cls ? SPECS[cls].find((s) => s.toLowerCase() === (lab ?? own).toLowerCase()) : undefined;
    if (specName && sub) {
      walk(sub, ctx, cls, specName, false);
      continue;
    }
    if (specName && !sub) {
      curSpec = specName;
      continue;
    }
    if (lab && sub) {
      // Another bold group (a dungeon, a profession): only keep class lines inside it.
      if (cls || sectionClassOnly) walk(sub, ctx, cls, curSpec, !cls);
      continue;
    }
    if (!own) continue;
    if (isDevNote(own)) {
      pending.push(own.replace(/^developers'? notes?:\s*/i, ""));
      continue;
    }
    const lineClass = cls ?? (sectionClassOnly ? asClass(mentionsClass(own)) : null);
    if (sectionClassOnly && !lineClass) continue;
    // "Fixed an issue where some Priest and Hunter talents…": a class-wide line under no class heading.
    const named = cls ? [cls] : BALANCE_CLASSES.filter((c) => new RegExp(`\\b${c}s?\\b`).test(own));
    const targets: (BalanceClass | null)[] = named.length ? named : [null];
    for (const t of targets) {
      const e = push(ctx, t, curSpec, own);
      e.notes.push(...pending);
      added.push(e);
      last = e;
    }
    pending = [];
    // Notes nested under a change belong to it.
    if (sub) {
      for (const n of items(sub)) {
        const t = ownText(n);
        if (isDevNote(t)) added.slice(-targets.length).forEach((e) => e.notes.push(t.replace(/^developers'? notes?:\s*/i, "")));
        else if (t) for (const tc of targets) push(ctx, tc, curSpec, t);
      }
    }
  }
  // Notes after the last change in a group (Blizzard puts some at the end): attach to the group.
  if (pending.length && last) added.forEach((e) => e.notes.push(...pending.filter((p) => !e.notes.includes(p))));
}

/** A heading paragraph: <p><strong>December 8, 2026</strong></p> or <p><strong>Classes</strong></p>. */
function headingText(n: Node): string | null {
  if (!isEl(n)) return null;
  if (/^h[1-6]$/.test(n.tag)) return clean(textOf(n));
  if (n.tag !== "p") return null;
  const kids = n.children.filter((c) => !(typeof c === "string" && !c.trim()));
  if (kids.length === 1 && isEl(kids[0]) && (kids[0].tag === "strong" || kids[0].tag === "b")) return clean(textOf(kids[0]));
  return null;
}

/**
 * Reads the class changes from a blue post. Dated headings ("December 8, 2026") split a hotfix post;
 * an announcement has none, so everything gets `fallbackDate`.
 */
export function parseBalancePost(html: string, source: BalanceSource, fallbackDate: string): BalanceEntry[] {
  const root = parseHtml(html);
  const out: BalanceEntry[] = [];
  const status = source.kind === "hotfix" ? "live" : "announced";
  let date = fallbackDate;
  let section = "";
  const flat: Node[] = [];
  // Discourse sometimes wraps everything in a div; flatten one level of wrappers.
  for (const c of root.children) {
    if (isEl(c) && (c.tag === "div" || c.tag === "section")) flat.push(...c.children);
    else flat.push(c);
  }
  for (const n of flat) {
    const h = headingText(n);
    if (h !== null) {
      const d = parseDate(h);
      if (d) {
        date = d;
        section = "";
      } else {
        section = h;
      }
      continue;
    }
    if (!isEl(n) || n.tag !== "ul" || !SECTIONS.test(section)) continue;
    const classSection = /^class/i.test(section);
    walk(n, { date, section: classSection ? "Classes" : section, status, source, out }, null, null, !classSection);
  }
  // The same line can appear twice in one post (Blizzard repeats some); keep the first.
  const seen = new Set<string>();
  return out.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

/**
 * Hotfix entries plus the announced lines the hotfix thread doesn't have yet. Once Blizzard puts a line in
 * the hotfix thread, the announced copy is dropped and the live one gets the announcement's notes too.
 */
export function mergeBalance(hotfix: BalanceEntry[], announced: BalanceEntry[]): BalanceEntry[] {
  const live = new Map<string, BalanceEntry>();
  for (const e of hotfix) live.set(`${e.cls}|${normalise(e.text)}`, e);
  const out = [...hotfix];
  for (const a of announced) {
    const match = live.get(`${a.cls}|${normalise(a.text)}`);
    if (match) {
      for (const n of a.notes) if (!match.notes.includes(n)) match.notes.push(n);
      continue;
    }
    out.push(a);
  }
  return sortEntries(out);
}

/**
 * The hotfix post plus live changes from earlier syncs that Blizzard has since trimmed off the post (it drops its
 * oldest dates as it grows). Only dates older than the post's oldest are kept, so a line Blizzard reworded stays single.
 */
export function keepTrimmed(previous: BalanceEntry[], hotfix: BalanceEntry[]): BalanceEntry[] {
  if (!hotfix.length) return previous.filter((e) => e.status === "live");
  const oldest = hotfix.reduce((m, e) => (e.date < m ? e.date : m), hotfix[0].date);
  return [...hotfix, ...previous.filter((e) => e.status === "live" && e.source.kind === "hotfix" && e.date < oldest)];
}

const CLASS_ORDER = (c: BalanceClass | null) => (c ? BALANCE_CLASSES.indexOf(c) + 1 : 0);
export function sortEntries(list: BalanceEntry[]): BalanceEntry[] {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || CLASS_ORDER(a.cls) - CLASS_ORDER(b.cls));
}

/** Is this topic a blue class-tuning post worth reading? */
export function isTuningTitle(title: string): boolean {
  return /tuning|class (?:changes|adjustments)|(?:druid|hunter|mage|paladin|priest|rogue|shaman|warlock|warrior)s? (?:adjustments|changes|updates)|patch notes/i.test(title) &&
    !/raid tuning|dungeon|midnight|retail|season \d|hotfixes/i.test(title);
}

/** "Sync" lines for the commit and PR: what's new since the last file, the chosen class first. */
export function describeBalanceChanges(before: BalanceEntry[], after: BalanceEntry[], highlight: BalanceClass = "Hunter"): string[] {
  const old = new Map(before.map((e) => [e.id, e]));
  const fresh = after.filter((e) => !old.has(e.id) || old.get(e.id)!.status !== e.status);
  const order = (e: BalanceEntry) => (e.cls === highlight ? 0 : e.cls === null ? 1 : 2);
  return [...fresh]
    .sort((a, b) => order(a) - order(b) || b.date.localeCompare(a.date) || CLASS_ORDER(a.cls) - CLASS_ORDER(b.cls))
    .map((e) => {
      const was = old.get(e.id);
      const tag = was ? "now live" : e.status === "announced" ? "announced" : e.kind;
      return `${e.cls ?? "All classes"}${e.spec ? ` (${e.spec})` : ""} ${tag}, ${e.date}: ${e.text}`;
    });
}

export function balanceFingerprint(f: Pick<BalanceFile, "entries">): string {
  return JSON.stringify(f.entries.map((e) => [e.id, e.status, e.notes.length]));
}
