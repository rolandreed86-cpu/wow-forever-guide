/**
 * Pulls Blizzard's class buffs, nerfs and fixes for WoW Forever into src/data/balance.json. No keys needed.
 *
 *   npm run sync:balance
 *
 *   Hotfix thread   the living "WoW: Forever Hotfixes" blue post (every change that went live, by date)
 *   Announcements   blue "Class Tuning Incoming" style posts in the WoW Forever forums (changes not live yet)
 *
 * Reads Blizzard's forum JSON (Discourse), which robots.txt allows; its search is disallowed, so new announcements
 * are found by reading the latest pages of the WoW Forever forums for topics opened by Blizzard staff.
 * Writes the file only when something changed, and prints what changed (Hunter first), or "No changes".
 */
import { readFileSync, writeFileSync } from "node:fs";
import {
  balanceFingerprint, describeBalanceChanges, FORUM, HOTFIX_TOPIC_ID, isTuningTitle, keepTrimmed, mergeBalance, parseBalancePost, topicJsonUrl, topicUrl,
  type BalanceEntry, type BalanceFile,
} from "../src/lib/balance.ts";

const OUT = "src/data/balance.json";
const UA = { "User-Agent": "wayfarers-almanac-sync/1.0 (personal game guide)", Accept: "application/json" };
/** WoW Forever forums: General Discussion and Bug Report. */
const FOREVER_CATEGORIES = [347, 352];
/** How many "latest" pages of each forum to scan for new blue tuning posts (30 topics a page). */
const PAGES = 4;
/** Blizzard staff group id on the forums (posters' primary_group_id). */
const BLIZZARD_GROUP = 43;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string, tries = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: UA });
    if (res.ok) return (await res.json()) as T;
    if (attempt >= tries || (res.status < 500 && res.status !== 429)) throw new Error(`${res.status} from ${url}`);
    await sleep(3000 * attempt);
  }
}

interface Topic {
  id: number;
  title: string;
  created_at: string;
  category_id?: number;
  post_stream: { posts: { cooked: string; username: string; staff?: boolean; primary_group_name?: string; created_at: string; updated_at?: string }[] };
}
interface TopicList {
  topic_list: { topics: { id: number; title: string; created_at: string; posters?: { description: string; primary_group_id: number | null }[] }[] };
}

let previous: BalanceFile = { fetchedAt: "", announcements: [], entries: [] };
try { previous = JSON.parse(readFileSync(OUT, "utf8")) as BalanceFile; } catch { /* first run */ }

// 1. Every live change, from the hotfix thread.
const hot = await getJson<Topic>(topicJsonUrl(HOTFIX_TOPIC_ID));
const first = hot.post_stream.posts[0];
if (!first || !first.staff) throw new Error("The hotfix thread's first post isn't a Blizzard post any more; check the topic id.");
const hotfix = parseBalancePost(first.cooked, { kind: "hotfix", title: hot.title, url: topicUrl(HOTFIX_TOPIC_ID) }, hot.created_at.slice(0, 10));
if (!hotfix.length) throw new Error("Read the hotfix thread but found no class changes: Blizzard may have changed its layout.");
console.warn(`Hotfix thread: ${hotfix.length} class changes (${hot.title}).`);

// 2. Blue tuning announcements: the ones we know, plus any new ones in the latest pages of the Forever forums.
/** Blue tuning posts already known when this was written, so a first run has them too. */
const SEED = [
  { id: 2438971, title: "Class Tuning Incoming – December 4, 7", date: "2026-12-04", url: topicUrl(2438971) },
  { id: 2429007, title: "Balance Druid Adjustments - November 25", date: "2026-11-25", url: topicUrl(2429007) },
  { id: 2404092, title: "Class Tuning Incoming - November 10", date: "2026-11-06", url: topicUrl(2404092) },
];
const known = new Map([...SEED, ...previous.announcements].map((a) => [a.id, a]));
for (const cat of FOREVER_CATEGORIES) {
  for (let page = 0; page < PAGES; page++) {
    try {
      const list = await getJson<TopicList>(`${FORUM}/c/${cat}/l/latest.json?page=${page}`, 2);
      for (const t of list.topic_list.topics) {
        const op = t.posters?.find((p) => /original poster/i.test(p.description));
        if (op?.primary_group_id === BLIZZARD_GROUP && isTuningTitle(t.title) && !known.has(t.id)) {
          known.set(t.id, { id: t.id, title: t.title, date: t.created_at.slice(0, 10), url: topicUrl(t.id) });
        }
      }
      if (list.topic_list.topics.length < 30) break;
    } catch (e) {
      console.warn(`Couldn't read forum ${cat} page ${page} (${(e as Error).message})`);
      break;
    }
    await sleep(800);
  }
}

const announced: BalanceEntry[] = [];
const announcements: BalanceFile["announcements"] = [];
for (const a of known.values()) {
  try {
    const t = await getJson<Topic>(topicJsonUrl(a.id), 2);
    const post = t.post_stream.posts[0];
    if (!post?.staff) continue;
    announcements.push({ id: a.id, title: t.title, date: t.created_at.slice(0, 10), url: topicUrl(a.id) });
    announced.push(...parseBalancePost(post.cooked, { kind: "announcement", title: t.title, url: topicUrl(a.id) }, t.created_at.slice(0, 10)));
  } catch (e) {
    console.warn(`Couldn't read announcement ${a.id} (${(e as Error).message}), keeping what we had.`);
    announcements.push(a);
    announced.push(...previous.entries.filter((x) => x.source.url === a.url));
  }
  await sleep(800);
}

// Blizzard trims the oldest dates off the hotfix post as it grows, so keep live changes we already have.
const entries = mergeBalance(keepTrimmed(previous.entries, hotfix), announced);
const next: BalanceFile = { fetchedAt: new Date().toISOString(), announcements: announcements.sort((x, y) => y.date.localeCompare(x.date)), entries };

if (balanceFingerprint(previous) === balanceFingerprint(next)) {
  console.log(`No changes: ${entries.length} class changes on file, newest ${entries[0]?.date ?? "none"}.`);
} else {
  writeFileSync(OUT, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Updated ${OUT}`);
  const lines = describeBalanceChanges(previous.entries, entries);
  const MAX = 40;
  for (const line of lines.slice(0, MAX)) console.log(`- ${line}`);
  if (lines.length > MAX) console.log(`- …and ${lines.length - MAX} more class changes`);
  if (!lines.length) console.log("- Developers' notes updated");
}
