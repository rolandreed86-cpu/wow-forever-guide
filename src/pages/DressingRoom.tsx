import { BalanceCallout } from "@/components/BalanceCallout";
/**
 * Dressing room: your character as the Armory renders it, a paper doll of what you wear, and any recommended item
 * to try on, with what it does to your stats and estimated DPS. Presets put on a whole set at once.
 */
import { useEffect, useMemo, useState } from "react";
import { CLASSES } from "@/data/classes";
import { SYNCED, useCharacter } from "@/lib/character";
import { useDungeonDetails, useKb, useQuests, useRenderInfo, useTalents, useWowhead } from "@/lib/queries";
import { buildRouteIndex, routeText, type Route } from "@/lib/acquire";
import { GEAR_ROUTES, WORLD_DROP_WEIGHT, equippedPicks, upgradePath } from "@/lib/gear";
import { allocFromNames } from "@/lib/talents";
import { PLAYSTYLE_LABEL, suggestedPlaystyle, type Playstyle } from "@/lib/dps";
import { defaultPet, petChoice } from "@/components/PetDps";
import {
  DOLL_BOTTOM, DOLL_LEFT, DOLL_RIGHT, DOLL_SLOTS, DRESSING_ASSUMPTIONS, RAID_HIT_CAP,
  bestLoadout, calibrate, changedSlots, dpsScale, howLine, loadoutFromEquipment, makeLookup, outfit, outfitDps,
  parseWowhead, rankSwaps, totals, type DollSlot, type DpsSetup, type Loadout, type Lookup, type SetFilter, type Totals,
} from "@/lib/dressingRoom";
import { GEAR_SETS, GET_LABEL, RAID_CHECKLIST, RAID_PLANS, type GearSet, type GetKind, type SetCandidate } from "@/data/gearSets";
import type { KbItem } from "@/lib/kb";
import { ItemName } from "@/components/ItemTooltip";
import { LoadError, Loading, PageTitle } from "@/components/States";

type Preset = "worn" | "next" | "pre-raid" | "raid" | "custom";
const RAID_SET = GEAR_SETS.find((s) => s.id === "raid")!;
const WOWHEAD_DRESSING_ROOM = "https://www.wowhead.com/forever/dressing-room";

const ROUTE_KIND: Partial<Record<Route["kind"], GetKind>> = { dungeon: "dungeon", quest: "quest", crafted: "crafted", vendor: "vendor", world: "world", raid: "raid" };

export default function DressingRoom() {
  const { character } = useCharacter();
  const live = SYNCED.character && SYNCED.character.classId === "hunter" ? SYNCED.character : null;
  const wowhead = useWowhead();
  const talents = useTalents("hunter");
  const kb = useKb();
  const details = useDungeonDetails();
  const quests = useQuests();

  const [preset, setPreset] = useState<Preset>("worn");
  const [level, setLevel] = useState<number>(live?.level ?? character.level);
  const [crafted, setCrafted] = useState(false);
  const [vendor, setVendor] = useState(false);
  const [world, setWorld] = useState(false);
  const [bows, setBows] = useState(false);
  // Roland plays full melee with a pet.
  const [style, setStyle] = useState<Playstyle | "auto">("melee");
  const [picking, setPicking] = useState<DollSlot | null>(null);

  const worn = useMemo(() => (live ? loadoutFromEquipment(live.equipment) : {}), [live]);
  const [tryOn, setTryOn] = useState<Loadout>(worn);

  const whItems = useMemo(() => parseWowhead(wowhead.data), [wowhead.data]);
  const lookup = useMemo<Lookup>(() => makeLookup(whItems, live?.itemData ?? [], kb.data?.byId), [whItems, live, kb.data]);

  const filter: SetFilter = useMemo(() => ({ crafted, vendor, world, bows, professions: character.professions }), [crafted, vendor, world, bows, character.professions]);

  const setup = useMemo(() => {
    if (!live?.sheet || !talents.data || !wowhead.data) return null;
    const cls = talents.data;
    const alloc = allocFromNames(cls, live.talentRanks ?? {}).alloc;
    const playstyle = style === "auto" ? suggestedPlaystyle(cls, alloc) : style;
    const pet = petChoice(defaultPet(cls, alloc, live.level, character.faction));
    const cal = calibrate(live.sheet, worn, lookup, live.level, live.talentRanks ?? null);
    const d: DpsSetup = { cls, alloc, sheetRanks: live.talentRanks ?? null, pet, playstyle };
    d.scale = dpsScale({ sheet: live.sheet, weapons: live.weapons, level: live.level }, outfit(worn, lookup, live.level, cal), d);
    return { cal, d, playstyle, pet };
  }, [live, talents.data, wowhead.data, style, character.faction, worn, lookup]);

  // Next upgrades: the gear planner's quest and dungeon upgrades over what you wear, at your level.
  const index = useMemo(() => (details.data ? buildRouteIndex(details.data, quests.data, kb.data?.quests) : null), [details.data, quests.data, kb.data]);
  const nextUps = useMemo(() => {
    if (!kb.data || !index || !live) return null;
    const cls = CLASSES.hunter;
    const baseline = equippedPicks(live.equipment, lookupMap(kb.data.byId, live.itemData ?? []), cls);
    const opts = {
      routes: [...GEAR_ROUTES, ...(world ? ["world" as const] : []), ...(crafted ? ["crafted" as const] : []), ...(vendor ? ["vendor" as const] : [])],
      faction: character.faction, worldWeight: WORLD_DROP_WEIGHT, noTwoHand: true, rangedTypes: bows ? undefined : ["Gun"],
    };
    const ups = upgradePath(kb.data.items, cls, live.level, live.level, index, opts, baseline);
    const loadout: Loadout = { ...worn };
    const candidates: (SetCandidate & { dollSlot: DollSlot })[] = [];
    for (const u of ups) {
      const slot = (u.key === "Weapon" ? "Main hand" : u.key) as DollSlot;
      if (!(DOLL_SLOTS as readonly string[]).includes(slot)) continue;
      loadout[slot] = u.pick.item.id;
      const r = u.pick.route;
      candidates.push({
        id: u.pick.item.id, name: u.pick.item.name, slot: slot.startsWith("Finger") ? "Finger" : slot.startsWith("Trinket") ? "Trinket" : slot === "Main hand" || slot === "Off hand" ? "Weapon" : slot as SetCandidate["slot"],
        kind: (r && ROUTE_KIND[r.kind]) ?? "dungeon", how: r ? routeText(r) : u.pick.item.source ?? "", dollSlot: slot,
      });
    }
    return { loadout, candidates };
  }, [kb.data, index, live, worn, world, crafted, vendor, bows, character.faction]);

  const activeSet: GearSet | null = preset === "pre-raid" || preset === "raid" ? GEAR_SETS.find((s) => s.id === preset)! : null;

  // Put on a preset when it's chosen (or its inputs change).
  useEffect(() => {
    if (preset === "worn") setTryOn(worn);
    else if (preset === "next") { if (nextUps) setTryOn(nextUps.loadout); }
    else if (setup && activeSet) setTryOn(bestLoadout(activeSet, worn, lookup, level, setup.cal, setup.d, filter));
  }, [preset, worn, nextUps, setup, activeSet, lookup, level, filter]);

  // The candidates a slot can take: the raid set holds every pre-raid piece too, plus the planner's next upgrades.
  const pickerSet: GearSet = useMemoSet(nextUps?.candidates);

  const choosePreset = (p: Preset) => {
    setPreset(p);
    setPicking(null);
    const set = GEAR_SETS.find((s) => s.id === p);
    if (set) { setCrafted(set.craftedByDefault); setLevel(60); }
    else if (live) setLevel(live.level);
  };

  if (!live?.sheet) {
    return (
      <section className="flex flex-col gap-5">
        <PageTitle eyebrow="Dressing room" title="Try gear on your character" />
        <div className="frame p-5">The dressing room needs a synced hunter with a character sheet. Run the character sync, then come back.</div>
      </section>
    );
  }

  const ready = setup && wowhead.data;
  const now = ready ? outfit(worn, lookup, level, setup.cal) : null;
  const tried = ready ? outfit(tryOn, lookup, level, setup.cal) : null;
  const dNow = now && setup ? outfitDps(now, setup.d) : null;
  const dTry = tried && setup ? outfitDps(tried, setup.d) : null;
  const changed = changedSlots(worn, tryOn);

  return (
    <section className="flex flex-col gap-5">
      <PageTitle eyebrow="Dressing room" title={`Try gear on ${live.name}`}>
        Your character as the Armory renders it, in the gear you wear now. Put on a recommended set or any single piece and see what it does to your stats and estimated DPS.
        Everything is ranked for a full-melee hunter with a pet: two one-handers, melee stats first. Two-handers are never offered, the gun is judged by its stats, and reputation rewards are left out.
      </PageTitle>

      <BalanceCallout area="gear" />

      <div className="frame p-5 flex flex-col gap-4">
        <div className="flex gap-2 flex-wrap" role="group" aria-label="Outfit">
          <PresetButton on={preset === "worn"} onClick={() => choosePreset("worn")}>What you wear</PresetButton>
          <PresetButton on={preset === "next"} onClick={() => choosePreset("next")}>Next upgrades (level {live.level})</PresetButton>
          {GEAR_SETS.map((s) => <PresetButton key={s.id} on={preset === s.id} onClick={() => choosePreset(s.id)}>{s.title}</PresetButton>)}
          {preset === "custom" && <PresetButton on onClick={() => undefined}>Your own picks</PresetButton>}
        </div>
        {activeSet && <p className="m-0 text-[15px] text-[#d9c79a] max-w-3xl">{activeSet.summary}</p>}
        {preset === "next" && <p className="m-0 text-[15px] text-[#d9c79a] max-w-3xl">The gear planner's quest and dungeon upgrades over what you wear, that you can get at level {live.level}.</p>}
        <div className="flex gap-x-6 gap-y-2 flex-wrap items-center text-[15px]">
          <div className="flex gap-2 items-center" role="group" aria-label="Compare at level">
            <span className="lbl">Compare at</span>
            <button type="button" className={`tab ${level === live.level ? "on" : ""}`} aria-pressed={level === live.level} onClick={() => setLevel(live.level)}>Level {live.level} (now)</button>
            {live.level < 60 && <button type="button" className={`tab ${level === 60 ? "on" : ""}`} aria-pressed={level === 60} onClick={() => setLevel(60)}>Level 60</button>}
          </div>
          <label className="flex items-center gap-2 min-h-[44px]">
            <span>Playstyle</span>
            <select className="field" value={style} onChange={(e) => setStyle(e.target.value as Playstyle | "auto")}>
              <option value="auto">Suggested{setup ? ` (${PLAYSTYLE_LABEL[setup.playstyle].toLowerCase()})` : ""}</option>
              {(Object.keys(PLAYSTYLE_LABEL) as Playstyle[]).map((p) => <option key={p} value={p}>{PLAYSTYLE_LABEL[p]}</option>)}
            </select>
          </label>
        </div>
        <div className="flex gap-x-6 gap-y-1 flex-wrap text-[15px]">
          <Toggle checked={crafted} onChange={setCrafted} label="Crafted gear (yours always counts)" />
          <Toggle checked={vendor} onChange={setVendor} label="Vendor gear" />
          <Toggle checked={world} onChange={setWorld} label="Auction House world drops" />
          <Toggle checked={bows} onChange={setBows} label="Bows and crossbows too" />
        </div>
      </div>

      {(wowhead.isLoading || talents.isLoading) && <Loading what="item details and talents" />}
      {wowhead.isError && <LoadError what="item details from Wowhead's Forever data" error={wowhead.error} retry={() => wowhead.refetch()} />}

      {ready && now && tried && dNow && dTry && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <PaperDoll worn={worn} tryOn={tryOn} lookup={lookup} level={level} picking={picking} onPick={(s) => setPicking((p) => (p === s ? null : s))} />
          <Results now={totals(now)} tried={totals(tried)} dpsNow={dNow.total} dpsTry={dTry.total} level={level} changed={changed.length}
            petName={setup.pet?.beast?.name ?? setup.pet?.family.name ?? null} playstyle={setup.playstyle}
            onReset={() => { setPreset("worn"); setTryOn(worn); }} />
        </div>
      )}

      {ready && picking && setup && (
        <SlotPicker slot={picking} set={pickerSet} loadout={tryOn} worn={worn} lookup={lookup} level={level} filter={filter}
          rank={(slot, l) => rankSwaps(pickerSet, slot, l, lookup, level, setup.cal, setup.d, filter)}
          onWear={(id) => { setTryOn((l) => ({ ...l, [picking]: id })); setPreset("custom"); }}
          onClose={() => setPicking(null)} />
      )}

      {ready && setup && changed.length > 0 && (
        <ShoppingList slots={changed} worn={worn} tryOn={tryOn} lookup={lookup} level={level} set={pickerSet}
          gain={(slot) => {
            const base = outfitDps(outfit(worn, lookup, level, setup.cal), setup.d).total;
            return outfitDps(outfit({ ...worn, [slot]: tryOn[slot] }, lookup, level, setup.cal), setup.d).total - base;
          }} />
      )}

      {preset === "raid" && <RaidPrep />}

      <div className="frame p-5 flex flex-col gap-2 text-[15px]">
        <h2 className="heading text-xl m-0">How the numbers work</h2>
        <ul className="m-0 pl-5 flex flex-col gap-1 text-[#d9c79a]">
          {DRESSING_ASSUMPTIONS.map((a) => <li key={a}>{a}</li>)}
        </ul>
        <p className="m-0 text-muted">
          A true 3D try-on isn't possible inside the Almanac: the hosted page can't load Wowhead's or Blizzard's model viewer, and the game's models can't be shipped with it.
          The picture is the Armory's own render of {live.name} from the last sync. To spin a piece in 3D, use the "3D on Wowhead" link on any item, or <a href={WOWHEAD_DRESSING_ROOM} target="_blank" rel="noreferrer">Wowhead's WoW Forever dressing room</a>.
        </p>
      </div>
    </section>
  );
}

function lookupMap(byId: Map<number, KbItem>, extra: unknown[]): Map<number, KbItem> {
  const m = new Map(byId);
  for (const i of extra as KbItem[]) if (!m.has(i.id)) m.set(i.id, i);
  return m;
}

/** The raid set plus the planner's next upgrades, as one set the slot picker can rank. */
function useMemoSet(extra: SetCandidate[] | undefined): GearSet {
  return useMemo(() => {
    const ids = new Set(RAID_SET.candidates.map((c) => c.id));
    return { ...RAID_SET, candidates: [...RAID_SET.candidates, ...(extra ?? []).filter((c) => !ids.has(c.id))] };
  }, [extra]);
}

function PresetButton({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" className={`tab ${on ? "on" : ""}`} aria-pressed={on} onClick={onClick}>{children}</button>;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer min-h-[44px]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-[#c9a24a]" />
      {label}
    </label>
  );
}

function PaperDoll({ worn, tryOn, lookup, level, picking, onPick }: {
  worn: Loadout; tryOn: Loadout; lookup: Lookup; level: number; picking: DollSlot | null; onPick: (s: DollSlot) => void;
}) {
  const render = useRenderInfo();
  const [imgOk, setImgOk] = useState(true);
  const slot = (s: DollSlot) => (
    <SlotButton key={s} slot={s} item={tryOn[s] !== undefined ? lookup(tryOn[s]!) : undefined} changed={worn[s] !== tryOn[s]}
      level={level} on={picking === s} onClick={() => onPick(s)} />
  );
  const changedCount = DOLL_SLOTS.filter((s) => worn[s] !== tryOn[s]).length;
  return (
    <div className="frame p-4 flex flex-col gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)] gap-2 items-start">
        <div className="flex flex-col gap-2">{DOLL_LEFT.map(slot)}</div>
        <figure className="m-0 flex flex-col items-center justify-start gap-2 relative min-h-[320px]">
          <div className="w-full flex-1 flex items-end justify-center rounded-md" style={{ background: "radial-gradient(ellipse at 50% 85%, #3a2c16 0%, #1a130b 55%, transparent 75%)" }}>
            {imgOk ? (
              <img src="character/render.png" alt="Your character as the Armory renders it, in the gear you wear now"
                className="max-h-[420px] w-auto max-w-full object-contain drop-shadow-[0_8px_12px_rgba(0,0,0,0.8)]" onError={() => setImgOk(false)} />
            ) : <Silhouette />}
          </div>
          <figcaption className="text-xs text-muted text-center">
            {imgOk ? <>Armory render{render.data ? `, ${new Date(render.data.fetchedAt).toLocaleDateString()}` : ""}. Shows what you wear now{changedCount ? `; ${changedCount} slot${changedCount > 1 ? "s" : ""} tried on are marked in gold` : ""}.</> : "No Armory render yet: it arrives with the next character sync."}
          </figcaption>
        </figure>
        <div className="flex flex-col gap-2">{DOLL_RIGHT.map(slot)}</div>
      </div>
      <div className="grid grid-cols-3 gap-2">{DOLL_BOTTOM.map(slot)}</div>
      <p className="m-0 text-sm text-muted">Pick a slot to see every recommended piece for it, ranked by what it does to your DPS.</p>
    </div>
  );
}

function SlotButton({ slot, item, changed, level, on, onClick }: { slot: DollSlot; item?: KbItem; changed: boolean; level: number; on: boolean; onClick: () => void }) {
  // Something you already wear is fine at your level, whatever the tooltip says.
  const tooLow = item && changed && item.req > level;
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`row !min-h-[52px] !py-1.5 !px-2 flex-col !items-start !gap-0 text-left ${on ? "on" : ""}`}
      style={changed ? { borderColor: "#f0cf7a", boxShadow: "inset 0 0 0 1px #f0cf7a, 0 0 10px rgba(240,207,122,0.25)" } : undefined}>
      <span className="text-[11px] uppercase tracking-wide text-muted flex gap-1 items-center w-full">
        <span className="flex-1">{slot}</span>
        {changed && <span className="text-[#f0cf7a] normal-case tracking-normal">new</span>}
      </span>
      <span className={`text-[13px] leading-tight font-bold q-${item?.quality ?? "poor"} break-words w-full`}>{item?.name ?? "Empty"}</span>
      {tooLow && <span className="text-[11px] text-[#ffc48a]">Needs level {item.req}</span>}
    </button>
  );
}

function Silhouette() {
  // An original stand-in figure for when no render has been synced yet.
  return (
    <svg viewBox="0 0 120 260" className="h-[320px] w-auto" role="img" aria-label="Character silhouette">
      <defs><linearGradient id="sil" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4a3a22" /><stop offset="1" stopColor="#21180d" /></linearGradient></defs>
      <circle cx="60" cy="28" r="18" fill="url(#sil)" />
      <path d="M30 56 Q60 44 90 56 L98 130 L84 132 L80 96 L78 150 L86 248 L66 248 L60 166 L54 248 L34 248 L42 150 L40 96 L36 132 L22 130 Z" fill="url(#sil)" />
    </svg>
  );
}

const ROWS: { key: keyof Totals; label: string; dp?: number; pct?: boolean }[] = [
  { key: "agility", label: "Agility" }, { key: "strength", label: "Strength" }, { key: "stamina", label: "Stamina" },
  { key: "meleeAp", label: "Melee attack power" }, { key: "rangedAp", label: "Ranged attack power" },
  { key: "crit", label: "Crit chance", dp: 2, pct: true }, { key: "hit", label: "Hit from gear", dp: 1, pct: true },
  { key: "armor", label: "Armour" }, { key: "fireRes", label: "Fire resistance" }, { key: "itemLevel", label: "Average item level", dp: 1 },
  { key: "mainDps", label: "Main-hand weapon DPS", dp: 1 }, { key: "offDps", label: "Off-hand weapon DPS", dp: 1 }, { key: "rangedDps", label: "Gun DPS", dp: 1 },
];

function fmt(v: number | null, dp = 0, pct = false) {
  if (v === null || !Number.isFinite(v)) return "–";
  return `${v.toFixed(dp)}${pct ? "%" : ""}`;
}

function Results({ now, tried, dpsNow, dpsTry, level, changed, petName, playstyle, onReset }: {
  now: Totals; tried: Totals; dpsNow: number; dpsTry: number; level: number; changed: number; petName: string | null; playstyle: Playstyle; onReset: () => void;
}) {
  const delta = dpsTry - dpsNow;
  const pct = dpsNow > 0 ? (delta / dpsNow) * 100 : 0;
  return (
    <div className="frame p-5 flex flex-col gap-4">
      <div>
        <div className="lbl">Estimated DPS at level {level}</div>
        <div className="flex items-baseline gap-3 flex-wrap mt-1">
          <span className="cinzel font-bold text-[clamp(36px,6vw,52px)] leading-none text-gold-bright">{Math.round(dpsTry)}</span>
          {changed > 0 && (
            <span className={`text-xl font-bold ${delta >= 0 ? "text-[#7fe36a]" : "text-[#ff8a6a]"}`}>
              {delta >= 0 ? "+" : ""}{Math.round(delta)} ({delta >= 0 ? "+" : ""}{pct.toFixed(1)}%)
            </span>
          )}
        </div>
        <div className="text-sm text-muted mt-1">
          {changed > 0 ? `${Math.round(dpsNow)} in what you wear now. ` : "What you wear now. "}
          {PLAYSTYLE_LABEL[playstyle]}, your current talents{petName ? `, ${petName} as pet` : ", no pet"}.
        </div>
      </div>
      <table className="w-full text-[15px] border-collapse">
        <thead>
          <tr className="text-left text-muted text-sm"><th className="font-normal pb-1">Stat</th><th className="font-normal pb-1 text-right">Now</th><th className="font-normal pb-1 text-right">Trying on</th><th className="font-normal pb-1 text-right">Change</th></tr>
        </thead>
        <tbody>
          {ROWS.map(({ key, label, dp = 0, pct: isPct }) => {
            const a = now[key], b = tried[key];
            const d = a !== null && b !== null ? (b as number) - (a as number) : null;
            const show = d !== null && Math.abs(d) >= (dp ? 0.05 : 0.5);
            return (
              <tr key={key} className="border-t border-[#2a2116]">
                <td className="py-1">{label}{key === "hit" && <span className="text-xs text-muted"> (raid cap {RAID_HIT_CAP}%)</span>}</td>
                <td className="py-1 text-right tabular-nums">{fmt(a as number | null, dp, isPct)}</td>
                <td className="py-1 text-right tabular-nums font-bold">{fmt(b as number | null, dp, isPct)}</td>
                <td className={`py-1 text-right tabular-nums ${show ? (d! > 0 ? "text-[#7fe36a]" : "text-[#ff8a6a]") : "text-muted"}`}>{show ? `${d! > 0 ? "+" : ""}${fmt(d, dp, isPct)}` : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {changed > 0 && <div><button type="button" className="btn ghost" onClick={onReset}>Take it all off</button></div>}
    </div>
  );
}

function SlotPicker({ slot, set, loadout, worn, lookup, level, filter, rank, onWear, onClose }: {
  slot: DollSlot; set: GearSet; loadout: Loadout; worn: Loadout; lookup: Lookup; level: number; filter: SetFilter;
  rank: (slot: DollSlot, l: Loadout) => ReturnType<typeof rankSwaps>; onWear: (id: number) => void; onClose: () => void;
}) {
  const swaps = useMemo(() => rank(slot, loadout), [rank, slot, loadout]);
  const wornItem = worn[slot] !== undefined ? lookup(worn[slot]!) : undefined;
  const hidden = set.candidates.filter((c) => c.slot === swaps[0]?.option.candidate.slot && !swaps.some((s) => s.option.candidate.id === c.id)).length;
  return (
    <div className="frame p-5 flex flex-col gap-3" aria-live="polite">
      <div className="flex items-center gap-3 flex-wrap">
        <h2 className="heading text-xl m-0 flex-1">{slot}: recommended pieces</h2>
        <button type="button" className="btn ghost" onClick={onClose}>Close</button>
      </div>
      {wornItem && (
        <div className="row !min-h-0 flex-wrap">
          <span className="flex-1 min-w-0 flex flex-col">
            <span><ItemName item={wornItem} /> <span className="text-sm text-muted">what you wear</span></span>
          </span>
          {loadout[slot] !== worn[slot] && <button type="button" className="btn ghost" onClick={() => onWear(worn[slot]!)}>Put it back</button>}
        </div>
      )}
      {swaps.map(({ option: { candidate: c, item }, delta, blocked }) => {
        const wearing = loadout[slot] === item.id;
        const mine = !!c.craft && filter.professions[c.craft.profession] !== undefined;
        return (
          <div key={c.id} className={`row !min-h-0 flex-wrap ${wearing ? "on" : ""}`}>
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="flex flex-wrap items-baseline gap-2">
                <ItemName item={item} how={[howLine(c, item)]} />
                <span className="pill">{GET_LABEL[c.kind]}</span>
                {mine && <span className="pill good">You can craft this</span>}
                {c.artisanTier && <span className="pill new">Artisan's Tier: one only</span>}
                {item.req > level && <span className="pill warn">Needs level {item.req}</span>}
              </span>
              <span className="text-sm text-muted">{howLine(c, item)}</span>
              {c.craft?.reagents && <span className="text-sm text-muted">Needs {c.craft.reagents}</span>}
              {c.note && <span className="text-sm text-[#ffd27a]">{c.note}</span>}
              {item.effects && /Chance on hit|Use:|against/.test(item.effects) && <span className="text-sm text-[#9fd99f]">Not in the estimate: {item.effects}</span>}
              <a className="text-sm" href={`https://www.wowhead.com/forever/item=${item.id}`} target="_blank" rel="noreferrer">3D on Wowhead</a>
            </span>
            <span className="flex flex-col items-end gap-1">
              <span className={`font-bold tabular-nums ${delta > 0.5 ? "text-[#7fe36a]" : delta < -0.5 ? "text-[#ff8a6a]" : "text-muted"}`}>
                {Math.abs(delta) < 0.5 ? "±0" : `${delta > 0 ? "+" : ""}${Math.round(delta)}`} DPS
              </span>
              {wearing ? <span className="text-sm text-muted">Trying on</span>
                : blocked ? <span className="text-sm text-muted" title="Already in another slot, or a second Artisan's Tier piece">Can't add twice</span>
                  : <button type="button" className="btn" onClick={() => onWear(item.id)}>Try on</button>}
            </span>
          </div>
        );
      })}
      {!swaps.length && <p className="m-0 italic text-muted">Nothing recommended for this slot with these filters.</p>}
      {hidden > 0 && <p className="m-0 text-sm text-muted">{hidden} more hidden by the filters above (crafted, vendor, Auction House or bows).</p>}
    </div>
  );
}

function ShoppingList({ slots, worn, tryOn, lookup, level, set, gain }: {
  slots: DollSlot[]; worn: Loadout; tryOn: Loadout; lookup: Lookup; level: number; set: GearSet; gain: (s: DollSlot) => number;
}) {
  const rows = slots
    .map((slot) => {
      const id = tryOn[slot];
      const item = id !== undefined ? lookup(id) : undefined;
      const c = set.candidates.find((x) => x.id === id);
      return { slot, item, c, from: worn[slot] !== undefined ? lookup(worn[slot]!) : undefined, gain: gain(slot) };
    })
    .filter((r) => r.item)
    .sort((a, b) => b.gain - a.gain);
  return (
    <div className="frame p-5 flex flex-col gap-3">
      <h2 className="heading text-xl m-0">Where to get it, biggest upgrade first</h2>
      <p className="m-0 text-sm text-muted">Each gain is that one piece on its own, on top of what you wear now, at level {level}.</p>
      {rows.map(({ slot, item, c, from, gain: g }) => (
        <div key={slot} className="row !min-h-0 flex-wrap">
          <span className="w-full sm:w-24 text-sm text-muted">{slot}</span>
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="flex flex-wrap items-baseline gap-2">
              <ItemName item={item!} how={c ? [howLine(c, item)] : undefined} />
              {c && <span className="pill">{GET_LABEL[c.kind]}</span>}
              {item!.req > level && <span className="pill warn">Needs level {item!.req}</span>}
            </span>
            <span className="text-sm text-muted">{c ? howLine(c, item) : item!.source ?? "Source unknown"}</span>
            {from && <span className="text-xs text-muted">Replaces {from.name}</span>}
          </span>
          <span className={`font-bold tabular-nums ${g > 0.5 ? "text-[#7fe36a]" : g < -0.5 ? "text-[#ff8a6a]" : "text-muted"}`}>{Math.abs(g) < 0.5 ? "±0" : `${g > 0 ? "+" : ""}${Math.round(g)}`} DPS</span>
        </div>
      ))}
    </div>
  );
}

function RaidPrep() {
  return (
    <div className="frame p-5 flex flex-col gap-4">
      <h2 className="heading text-xl m-0">Raids open 9 December</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {RAID_PLANS.map((r) => (
          <div key={r.id} className="row !min-h-0 flex-col !items-start">
            <span className="cinzel font-bold text-gold-bright">{r.name}</span>
            <span className="text-sm text-muted">{r.size} players, {r.bosses} boss{r.bosses > 1 ? "es" : ""}</span>
            <span className="text-sm">{r.note}</span>
          </div>
        ))}
      </div>
      <div>
        <div className="lbl mb-1">Before your first raid</div>
        <ul className="m-0 pl-5 flex flex-col gap-1 text-[15px]">{RAID_CHECKLIST.map((c) => <li key={c}>{c}</li>)}</ul>
      </div>
      <p className="m-0 text-sm text-muted">Boss loot tables for Barrow Deeps, Hyjal Summit and Onyxia aren't public yet. Tier 1 Wildstalker Armor (6 pieces, item level 65) drops in the first two; it joins this set once it's datamined.</p>
    </div>
  );
}
