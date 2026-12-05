/**
 * Snapshot step "wowhead": Wowhead's WoW Forever item tooltips for every item the gear sets and the dressing room
 * use, plus whatever the character wears. Wowhead's Forever data is read from the Forever game client, so stats,
 * drop chances and crafting details are Forever's own (the item database is partly Classic-derived).
 *
 * Writes public/data/wowhead.json: { fetchedAt, items: { [id]: { name, quality, icon, tooltip } } }.
 * Run on its own with: npm run snapshot -- wowhead
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { GEAR_SET_IDS } from "../src/data/gearSets.ts";

const OUT = path.resolve("public/data/wowhead.json");
const UA = { "User-Agent": "wayfarers-almanac-snapshot (personal fan tool)" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function wowheadSnapshot(): Promise<void> {
  console.log("Wowhead (WoW Forever tooltips)");
  const ids = new Set<number>(GEAR_SET_IDS);
  try {
    const c = JSON.parse(await readFile("src/data/character.json", "utf8")) as { character?: { equipment?: { id: number; slot: string }[] } };
    for (const e of c.character?.equipment ?? []) if (!["Shirt", "Tabard", "Ammo"].includes(e.slot)) ids.add(e.id);
  } catch {
    // no synced character: gear sets only
  }
  const items: Record<number, unknown> = {};
  let missing = 0;
  for (const id of [...ids].sort((a, b) => a - b)) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`, { headers: UA });
        if (res.status === 404) { missing++; break; }
        if (!res.ok) throw new Error(String(res.status));
        const j = (await res.json()) as { name?: string; quality?: number; icon?: string; tooltip?: string };
        if (j.name && j.tooltip) items[id] = { name: j.name, quality: j.quality, icon: j.icon, tooltip: j.tooltip };
        break;
      } catch (e) {
        if (attempt === 3) console.warn(`  item ${id}: ${(e as Error).message}`);
        else await sleep(2000 * attempt);
      }
    }
    await sleep(250);
  }
  await mkdir(path.dirname(OUT), { recursive: true });
  const text = JSON.stringify({ fetchedAt: new Date().toISOString(), items });
  await writeFile(OUT, text);
  console.log(`  wowhead.json ${Object.keys(items).length} items, ${missing} not in Forever, ${(text.length / 1024).toFixed(0)} KB`);
}

if (import.meta.url === `file://${process.argv[1]}`) await wowheadSnapshot();
