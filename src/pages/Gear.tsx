import { BalanceCallout } from "@/components/BalanceCallout";
import { useMemo, useState } from "react";
import { CLASSES } from "@/data/classes";
import { SYNCED, useCharacter } from "@/lib/character";
import { ROUTE_LABEL, buildRouteIndex, howToGet, routeText, type Route, type RouteKind } from "@/lib/acquire";
import {
  GEAR_ROUTES, SOURCE_LABEL, WORLD_DROP_WEIGHT, bestInSlot, craftInfo, dungeonsWorthRunning, equippedPicks, levellingBis, upgradePath, wornSlots,
  type BisResult, type Pick, type Upgrade, type WornSlot,
} from "@/lib/gear";
import type { KbItem } from "@/lib/kb";
import { useDungeonDetails, useKb, useQuests } from "@/lib/queries";
import { ItemName } from "@/components/ItemTooltip";
import { Loading, LoadError, PageTitle } from "@/components/States";

type Mode = "levelling" | "all";
// Reputation rewards are left out entirely: they take too long to earn while levelling.
const EXTRA_ROUTES: { kind: RouteKind; label: string }[] = [
  { kind: "crafted", label: "Crafted" },
  { kind: "vendor", label: "Vendor gear" },
];

export default function Gear() {
  const { character } = useCharacter();
  const cls = CLASSES[character.classId];
  const kb = useKb();
  const details = useDungeonDetails();
  const quests = useQuests();
  const [mode, setMode] = useState<Mode>("levelling");
  const [level, setLevel] = useState(character.level);
  const [extras, setExtras] = useState<RouteKind[]>([]);
  const [trash, setTrash] = useState(false);
  const [worldDrops, setWorldDrops] = useState(false);
  // Roland dual wields and prefers a gun: two-handers are left out, and bows and crossbows are opt-in.
  const [bows, setBows] = useState(false);
  const rangedTypes = useMemo(() => (cls.id === "hunter" && !bows ? ["Gun"] : undefined), [cls.id, bows]);
  const noTwoHand = cls.canDualWield !== null;
  const [world, setWorld] = useState(false);
  const [raid, setRaid] = useState(false);
  const [crafted, setCrafted] = useState(true);
  const [minQuality, setMinQuality] = useState(2);

  const index = useMemo(
    () => (details.data ? buildRouteIndex(details.data, quests.data, kb.data?.quests) : null),
    [details.data, quests.data, kb.data],
  );
  const planOpts = useMemo(
    () => ({
      routes: [...GEAR_ROUTES, ...(worldDrops ? ["world" as const] : []), ...extras] as RouteKind[],
      faction: character.faction, minQuality, includeTrash: trash, worldWeight: WORLD_DROP_WEIGHT, noTwoHand, rangedTypes,
    }),
    [extras, worldDrops, character.faction, minQuality, trash, noTwoHand, rangedTypes],
  );

  const bis = useMemo(() => {
    if (!kb.data) return null;
    if (mode === "levelling") return index ? levellingBis(kb.data.items, cls, level, index, planOpts) : null;
    return bestInSlot(kb.data.items, cls, level, {
      includeWorldDrops: world, includeRaid: raid, includeCrafted: crafted, excludeReputation: true, minQuality, faction: character.faction,
      noTwoHand, rangedTypes,
    });
  }, [kb.data, index, mode, cls, level, planOpts, world, raid, crafted, minQuality, character.faction, noTwoHand, rangedTypes]);

  // What you're wearing now, from the last character sync. New Forever items the item database lacks come with
  // their tooltip stats from the sync, so they can be compared too.
  const synced = SYNCED.character && character.syncedAt === SYNCED.character.syncedAt ? SYNCED.character : null;
  const byId = useMemo(() => {
    if (!kb.data) return null;
    const extra = (synced?.itemData ?? []) as unknown as KbItem[];
    return extra.length ? new Map([...kb.data.byId, ...extra.filter((i) => !kb.data!.byId.has(i.id)).map((i) => [i.id, i] as const)]) : kb.data.byId;
  }, [kb.data, synced]);
  const worn = useMemo(() => (byId && synced ? wornSlots(synced.equipment, byId, cls) : []), [byId, synced, cls]);
  const baseline = useMemo(() => (byId && synced ? equippedPicks(synced.equipment, byId, cls) : null), [byId, synced, cls]);
  const equipped = useMemo(() => new Map(worn.filter((w) => w.pick).map((w) => [w.key, { name: w.worn.name, score: w.pick!.score }])), [worn]);

  // Level by level to 60. From your own level it starts at what you wear, so every step is an upgrade for you.
  const fromWorn = level === character.level && baseline !== null && baseline.size > 0;
  const path = useMemo(
    () => (kb.data && index && mode === "levelling" && level <= 60
      ? upgradePath(kb.data.items, cls, level, 60, index, planOpts, fromWorn ? baseline! : undefined) : []),
    [kb.data, index, mode, cls, level, planOpts, fromWorn, baseline],
  );
  const nowUps = useMemo(() => {
    const m = new Map<string, Upgrade>();
    if (fromWorn) for (const u of path) if (u.level === level) m.set(u.key, u);
    return m;
  }, [path, level, fromWorn]);
  const laterPath = fromWorn ? path.filter((u) => u.level > level) : path;
  // When the best piece now is a world drop, also show the best you can get for sure from a quest or dungeon.
  const nowSure = useMemo(() => {
    const m = new Map<string, Upgrade>();
    if (!kb.data || !index || !fromWorn || mode !== "levelling") return m;
    const sure = { ...planOpts, routes: planOpts.routes.filter((k) => k !== "world") };
    for (const u of upgradePath(kb.data.items, cls, level, level, index, sure, baseline!)) m.set(u.key, u);
    return m;
  }, [kb.data, index, fromWorn, mode, planOpts, cls, level, baseline]);

  const vsEquipped = (slot: string, p: Pick) => {
    const e = equipped.get(slot);
    if (!e) return undefined;
    if (e.name === p.item.name) return "You're wearing this";
    const gain = Math.round((p.score - e.score) * 10) / 10;
    return gain > 0 ? `+${gain} over your ${e.name}` : undefined;
  };

  const craftNote = (p: Pick) => {
    const c = craftInfo(p.item.source);
    if (c && character.professions[c.profession] !== undefined) {
      const have = character.professions[c.profession];
      return have >= c.skill ? `You can craft this (${c.profession} ${c.skill})` : `Craftable at ${c.profession} ${c.skill} (you have ${have})`;
    }
    return undefined;
  };

  const loading = kb.isLoading || (mode === "levelling" && details.isLoading);
  const levelling = mode === "levelling";

  return (
    <section className="flex flex-col gap-5">
      <PageTitle eyebrow="Gear planner" title={`${levelling ? "Levelling gear" : "Best in slot"} for a level ${level} ${cls.name.toLowerCase()}`}>
        {levelling
          ? `${cls.id === "hunter" ? "Ranked for a full-melee hunter with a pet: melee weapons and melee stats first. " : ""}The strongest dungeon drops, quest rewards and hunter quest items you can get at this level, plus raid loot at 60. Reputation rewards are left out. Auction House world drops, crafted and vendor gear are off unless you add them.`
          : `Every source except reputation rewards, including crafted and vendor gear, ranked with rough ${cls.name.toLowerCase()} stat weights.`}
      </PageTitle>

      <BalanceCallout area="gear" />

      {synced && worn.length > 0 && (
        <WornGear worn={worn} ups={nowUps} sure={nowSure} level={character.level} syncedAt={synced.gearFrom ?? synced.syncedAt}
          ready={fromWorn && mode === "levelling"} onShow={() => { setMode("levelling"); setLevel(character.level); }} />
      )}

      <div className="frame p-5 flex flex-col gap-4">
        <div className="flex gap-2 flex-wrap" role="group" aria-label="Which gear">
          <button type="button" className={`tab ${levelling ? "on" : ""}`} aria-pressed={levelling} onClick={() => setMode("levelling")}>Quests and dungeons</button>
          <button type="button" className={`tab ${!levelling ? "on" : ""}`} aria-pressed={!levelling} onClick={() => setMode("all")}>Every source</button>
        </div>
        <label className="flex flex-col gap-2">
          <span className="flex justify-between"><span className="lbl">Level</span><span className="cinzel font-bold text-gold-bright">{level}</span></span>
          <input type="range" min={1} max={60} value={level} onChange={(e) => setLevel(parseInt(e.target.value, 10))} className="w-full accent-[#c9a24a] h-11" />
        </label>
        <div className="flex gap-2 flex-wrap">
          {[10, 20, 30, 40, 50, 60].map((l) => (
            <button key={l} type="button" className={`tab ${level === l ? "on" : ""}`} onClick={() => setLevel(l)}>{l}</button>
          ))}
          <button type="button" className={`tab ${level === character.level ? "on" : ""}`} onClick={() => setLevel(character.level)}>My level</button>
        </div>
        <div className="flex gap-x-6 gap-y-2 flex-wrap text-[15px]">
          {levelling ? (
            <>
              <Toggle checked={worldDrops} onChange={setWorldDrops} label="Auction House (world drops, ranked lower)" />
              {cls.id === "hunter" && <Toggle checked={bows} onChange={setBows} label="Bows and crossbows too (guns only by default)" />}
              <Toggle checked={trash} onChange={setTrash} label="Random dungeon trash drops" />
              {EXTRA_ROUTES.map((r) => (
                <Toggle key={r.kind} checked={extras.includes(r.kind)} label={r.label}
                  onChange={(on) => setExtras((x) => (on ? [...x, r.kind] : x.filter((k) => k !== r.kind)))} />
              ))}
            </>
          ) : (
            <>
              <Toggle checked={crafted} onChange={setCrafted} label="Crafted items" />
              {cls.id === "hunter" && <Toggle checked={bows} onChange={setBows} label="Bows and crossbows too" />}
              <Toggle checked={world} onChange={setWorld} label="Rare world drops" />
              <Toggle checked={raid} onChange={setRaid} label="Raid loot (not open yet)" />
            </>
          )}
          <label className="flex items-center gap-2 min-h-[44px]">
            <span>Lowest quality</span>
            <select className="field" value={minQuality} onChange={(e) => setMinQuality(parseInt(e.target.value, 10))}>
              <option value={1}>Common</option><option value={2}>Uncommon</option><option value={3}>Rare</option><option value={4}>Epic</option>
            </select>
          </label>
        </div>
      </div>

      {loading && <Loading what="the item database (about 7 MB, first visit only)" />}
      {kb.isError && <LoadError what="the item database" error={kb.error} retry={() => kb.refetch()} />}
      {levelling && details.isError && <LoadError what="dungeon loot tables" error={details.error} retry={() => details.refetch()} />}

      {bis && levelling && <DungeonsToRun bis={bis} level={level} />}

      {bis && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="frame p-5 flex flex-col gap-3">
            <h2 className="heading text-xl m-0">Weapons: {bis.weapons.label}</h2>
            {bis.weapons.picks.slice(0, bis.weapons.label === "Two-handed" ? 1 : 2).map((p, i) => (
              <PickRow key={p.item.id} p={p} note={craftNote(p)} gain={vsEquipped(i ? "Off hand" : "Weapon", p)} top />
            ))}
            {bis.altWeapons && (
              <>
                <div className="lbl mt-2">Alternative: {bis.altWeapons.label}</div>
                {bis.altWeapons.picks.slice(0, bis.altWeapons.label === "Two-handed" ? 1 : 2).map((p) => <PickRow key={p.item.id} p={p} note={craftNote(p)} />)}
              </>
            )}
            {!bis.weapons.picks.length && <p className="m-0 italic text-muted">No weapons found for these filters.</p>}
          </div>
          {bis.slots.map(({ slot, picks }) => {
            const topN = slot === "Finger" || slot === "Trinket" ? 2 : 1;
            return (
              <div key={slot} className="frame p-5 flex flex-col gap-3">
                <h2 className="heading text-xl m-0">{slot === "Finger" ? "Rings" : slot === "Trinket" ? "Trinkets" : slot}</h2>
                {picks.slice(0, topN).map((p) => <PickRow key={p.item.id} p={p} note={craftNote(p)} gain={vsEquipped(slot, p)} top />)}
                {picks.length > topN && <div className="lbl mt-1">Also good</div>}
                {picks.slice(topN).map((p) => <PickRow key={p.item.id} p={p} note={craftNote(p)} />)}
                {!picks.length && <p className="m-0 italic text-muted">Nothing found for this slot with these filters.</p>}
              </div>
            );
          })}
        </div>
      )}

      {levelling && laterPath.length > 0 && <UpgradePath path={laterPath} from={level} mine={fromWorn} />}
    </section>
  );
}

function DungeonsToRun({ bis, level }: { bis: BisResult; level: number }) {
  const runs = dungeonsWorthRunning(bis).slice(0, 4);
  if (!runs.length) return null;
  return (
    <div className="frame p-5 flex flex-col gap-3">
      <h2 className="heading text-xl m-0">Dungeons worth running at {level}</h2>
      <p className="m-0 text-[15px] text-muted">Ranked by how many of the picks below drop there or come from their quests.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {runs.map((d) => (
          <div key={d.dungeon} className="row !min-h-0 flex-col !items-start gap-1">
            <span className="flex justify-between w-full gap-2 items-baseline">
              {d.dungeonId ? <a href={`#dungeon-${d.dungeonId}`} className="font-bold">{d.dungeon}</a> : <span className="font-bold">{d.dungeon}</span>}
              <span className="text-sm text-muted shrink-0">{d.minLevel ? `${d.minLevel}–${d.maxLevel} · ` : ""}{d.picks.length} {d.picks.length === 1 ? "piece" : "pieces"}</span>
            </span>
            <span className="text-sm flex flex-wrap gap-x-2">
              {d.picks.map((p, i) => <span key={p.item.id}><ItemName item={p.item} />{i < d.picks.length - 1 ? "," : ""}</span>)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function WornGear({ worn, ups, sure, level, syncedAt, ready, onShow }: {
  worn: WornSlot[]; ups: Map<string, Upgrade>; sure: Map<string, Upgrade>; level: number; syncedAt: string | null; ready: boolean; onShow: () => void;
}) {
  const date = syncedAt ? new Date(syncedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : null;
  const count = ups.size;
  return (
    <div className="frame p-5 flex flex-col gap-3">
      <div className="flex justify-between items-baseline gap-3 flex-wrap">
        <h2 className="heading text-xl m-0">Equipped now</h2>
        <span className="text-sm text-muted">Level {level}{date ? ` · gear as of ${date}` : ""}</span>
      </div>
      {ready ? (
        <p className="m-0 text-[15px] text-muted">
          {count ? `${count} ${count === 1 ? "slot has" : "slots have"} something better you can get at level ${level}.` : `Nothing better to get at level ${level} with these filters.`}
        </p>
      ) : (
        <p className="m-0 text-[15px] text-muted">
          Upgrades show against your gear on the Quests and dungeons view at your level.{" "}
          <button type="button" className="tab" onClick={onShow}>Show my upgrades</button>
        </p>
      )}
      <ul className="list-none m-0 p-0 grid gap-2 lg:grid-cols-2">
        {worn.map((w) => {
          const up = ready ? ups.get(w.key) : undefined;
          const alt = up?.pick.route?.kind === "world" ? sure.get(w.key) : undefined;
          return (
            <li key={w.key} className={`row !min-h-0 flex-col !items-start gap-1 ${up ? "on" : ""}`}>
              <span className="flex justify-between w-full gap-2 items-baseline">
                <span className="min-w-0">
                  <span className="text-muted text-sm mr-2">{w.key.replace(/ \d$/, "")}</span>
                  <ItemName item={w.pick?.item} fallback={w.worn.name} quality={(w.worn as { quality?: string }).quality} />
                </span>
                <span className="text-sm text-[#d9c79a] shrink-0">{w.pick ? `score ${w.pick.score}` : "no stats"}</span>
              </span>
              {up && <Better u={up} worn={w} />}
              {ready && !up && <span className="text-sm text-muted">Nothing better at level {level} yet</span>}
              {alt && <Better u={alt} worn={w} label="Or for sure from a" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Better({ u, worn, label = "Better" }: { u: Upgrade; worn: WornSlot; label?: string }) {
  const gain = worn.pick ? Math.round((u.pick.score - worn.pick.score) * 10) / 10 : null;
  const kind = u.pick.route ? ROUTE_LABEL[u.pick.route.kind] : "";
  const how = u.pick.route ? howToGet(u.pick.route, u.pick.item) : [];
  return (
    <span className="text-sm flex flex-col">
      <span>
        <span className="text-[#4fd34f]">{label === "Better" ? "Better: " : `${label} ${kind.toLowerCase()}: `}</span><ItemName item={u.pick.item} how={how} />
        <span className="text-[#4fd34f]">{gain !== null && gain > 0 ? ` +${gain}` : worn.pick ? "" : " (your item's stats aren't known)"}</span>
      </span>
      {how.length ? <HowToGet route={u.pick.route!} lines={how} /> : null}
    </span>
  );
}

function UpgradePath({ path, from, mine }: { path: Upgrade[]; from: number; mine: boolean }) {
  const byLevel = new Map<number, Upgrade[]>();
  for (const u of path) byLevel.set(u.level, [...(byLevel.get(u.level) ?? []), u]);
  return (
    <div className="frame p-5 flex flex-col gap-4">
      <h2 className="heading text-xl m-0">Better in slot, level by level from {from} to 60</h2>
      <p className="m-0 text-[15px] text-muted">
        {mine
          ? "Each level where a dungeon, quest or raid gives you something better than what you wear now, or than the upgrade before it."
          : "Each level where a dungeon, quest or raid gives something better than the best piece before it."}
      </p>
      <ol className="list-none m-0 p-0 flex flex-col gap-4">
        {[...byLevel.entries()].map(([level, ups]) => (
          <li key={level} className="flex gap-4">
            <div className="shrink-0 w-14 text-center">
              <div className="lbl">Level</div>
              <div className="cinzel font-black text-2xl text-gold-bright">{level}</div>
            </div>
            <ul className="list-none m-0 p-0 flex flex-col gap-2 flex-1 border-l-2 border-[#4f3814] pl-4 min-w-0">
              {ups.map((u) => (
                <li key={`${u.slot}:${u.pick.item.id}`} className="flex flex-col">
                  <span>
                    <span className="text-muted text-sm mr-2">{u.slot}</span>
                    <ItemName item={u.pick.item} how={u.pick.route ? howToGet(u.pick.route, u.pick.item) : undefined} />
                    {u.replaces ? <span className="text-sm text-muted"> · replaces {u.replaces.item.name}</span> : null}
                  </span>
                  {u.pick.route && <HowToGet route={u.pick.route} lines={howToGet(u.pick.route, u.pick.item)} />}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  );
}

function PickRow({ p, note, gain, top }: { p: Pick; note?: string; gain?: string; top?: boolean }) {
  const where = p.route
    ? `${ROUTE_LABEL[p.route.kind]}: ${routeText(p.route)}`
    : `${SOURCE_LABEL[p.source]}${p.item.source ? `: ${p.item.source.split(/[;|]/)[0].replace(/^(Drop|Quest|Vendor|Crafted): /, "")}` : ""}`;
  const how = p.route ? howToGet(p.route, p.item) : [];
  return (
    <div className={`row !min-h-0 flex-wrap ${top ? "on" : ""}`}>
      <span className="flex-1 min-w-0 flex flex-col">
        <span><ItemName item={p.item} note={note} how={how} /> <span className="text-sm text-muted">{itemKind(p)}</span></span>
        {how.length ? <HowToGet route={p.route!} lines={how} /> : <span className="text-sm text-muted">{where}</span>}
        {note && <span className="text-sm text-[#b9f09a]">{note}</span>}
        {gain && <span className="text-sm text-[#4fd34f]">{gain}</span>}
      </span>
      <span className="text-sm text-[#d9c79a] text-right">req {p.item.req}<br />score {p.score}</span>
    </div>
  );
}

/** "One-hand axe", "Gun", "Mail" — what kind of item it is, at a glance. */
function itemKind(p: Pick): string {
  const { subclass, itemClass } = p.item;
  if (itemClass === "Weapon") return subclass;
  return subclass && subclass !== "Miscellaneous" ? subclass : "";
}

/** How to get an item, as short lines, with links to the dungeon page or the quest on Wowhead. */
function HowToGet({ route, lines }: { route: Route; lines: string[] }) {
  return (
    <span className="text-sm text-muted flex flex-col">
      {lines.map((l, i) => <span key={i}>{l}</span>)}
      {route.kind === "dungeon" && <a href={`#dungeon-${route.dungeonId}`} className="text-muted underline">Open the {route.dungeon} guide</a>}
      {route.kind === "quest" && route.url && <a href={route.url} target="_blank" rel="noreferrer" className="text-muted underline">Quest on Wowhead</a>}
    </span>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer min-h-[44px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-[#c9a24a]" />
      {label}
    </label>
  );
}
