import { useMemo, useState } from "react";
import { CLASSES, type ClassId } from "@/data/classes";
import { HUNTER_BUILDS } from "@/data/talentBuilds";
import { BALANCE_CLASSES, type BalanceClass, type BalanceEntry, type BalanceKind } from "@/lib/balance";
import { AREA_LABEL, hunterImpact, SEVERITY_LABEL, severityAtLeast, YOUR_BUILD_ID, type Impact, type ImpactArea, type Severity } from "@/lib/balanceImpact";
import { BALANCE } from "@/lib/balanceData";
import { SYNCED, useCharacter } from "@/lib/character";
import { Link } from "@/lib/router";
import { PageTitle } from "@/components/States";
import { External } from "@/components/Icons";


const KIND_LABEL: Record<BalanceKind, string> = { buff: "Buff", nerf: "Nerf", fix: "Fix", change: "Change" };
const KIND_PILL: Record<BalanceKind, string> = { buff: "good", nerf: "bad", fix: "muted", change: "" };
const SEV_PILL: Record<Severity, string> = { high: "bad", medium: "warn", low: "", none: "muted" };
const AREA_LINK: Record<ImpactArea, string> = { talents: "talents", rotation: "talents", pet: "pets", gear: "dressing-room" };

const fmtDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" });
const fmtWhen = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const classColor = (c: BalanceClass | null) => (c ? CLASSES[c.toLowerCase() as ClassId]?.color : undefined) ?? "#e0b85c";

export function KindPill({ kind }: { kind: BalanceKind }) {
  return <span className={`pill ${KIND_PILL[kind]}`}>{KIND_LABEL[kind]}</span>;
}

/** One change, with what it means for you when it's a hunter change. */
function ChangeCard({ e, impact, showClass }: { e: BalanceEntry; impact: Impact | null; showClass?: boolean }) {
  const [open, setOpen] = useState(false);
  const mine = impact && impact.severity !== "none";
  return (
    <li className="frame p-4 flex flex-col gap-2 text-[var(--bone)]" style={{ borderLeft: `4px solid ${classColor(e.cls)}` }}>
      <div className="flex flex-wrap items-center gap-2">
        <KindPill kind={impact?.kind ?? e.kind} />
        {showClass && <span className="cinzel font-bold" style={{ color: classColor(e.cls) }}>{e.cls ?? "All classes"}</span>}
        {e.spec && <span className="pill">{e.spec}</span>}
        {e.status === "announced" && <span className="pill new" title="Announced by Blizzard, not in the hotfix notes yet">Announced</span>}
        {mine && <span className={`pill ${SEV_PILL[impact.severity]}`}>{SEVERITY_LABEL[impact.severity]}</span>}
        {mine && impact.areas.map((a) => <Link key={a} to={AREA_LINK[a]} className="pill no-underline">{AREA_LABEL[a]}</Link>)}
      </div>
      <p className="m-0 text-[16px]">{e.text}</p>
      {impact?.forYou && (
        <p className="m-0 text-[15px] text-[#d9c79a]"><span className="font-bold text-gold">For you: </span>{impact.forYou}</p>
      )}
      {(e.notes.length > 0 || (impact && impact.builds.some((b) => b.note && b.buildId !== YOUR_BUILD_ID))) && (
        <button type="button" className="self-start text-sm text-gold underline bg-transparent border-0 p-0 cursor-pointer" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Less" : "Developers' notes and other builds"}
        </button>
      )}
      {open && (
        <div className="flex flex-col gap-2 text-[15px] text-[#d9c79a]">
          {e.notes.map((n, i) => <p key={i} className="m-0 italic">Blizzard: “{n}”</p>)}
          {impact?.builds.filter((b) => b.note && b.buildId !== YOUR_BUILD_ID).map((b) => (
            <p key={b.buildId} className="m-0"><span className="font-bold">{HUNTER_BUILDS.find((x) => x.id === b.buildId)?.name}: </span>{b.note}</p>
          ))}
        </div>
      )}
      <a href={e.source.url} target="_blank" rel="noreferrer" className="text-sm inline-flex items-center gap-1 self-start">
        {e.source.kind === "hotfix" ? "Blizzard hotfix notes" : e.source.title} <External />
      </a>
    </li>
  );
}

/** Per recommended build: how many recent hunter changes cost it, help it, or don't matter. */
function BuildSummary({ entries, synced }: { entries: BalanceEntry[]; synced: Record<string, number> | null }) {
  const rows = HUNTER_BUILDS.map((b) => {
    let nerfs = 0, buffs = 0, big = 0;
    for (const e of entries) {
      const imp = hunterImpact(e, synced, b.id);
      const bi = imp.builds.find((x) => x.buildId === b.id);
      if (!bi || bi.severity === "none") continue;
      if (imp.kind === "nerf") nerfs++;
      if (imp.kind === "buff") buffs++;
      if (bi.severity === "high") big++;
    }
    return { b, nerfs, buffs, big };
  });
  return (
    <div className="frame p-5 flex flex-col gap-3">
      <h2 className="heading text-xl m-0">How each hunter build fared</h2>
      <p className="m-0 text-[15px] text-[#d9c79a]">Changes in the period above that touch each recommended build's talents, rotation or pet.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-[15px] border-collapse">
          <thead>
            <tr className="text-left text-[#bfa978]"><th className="py-1 pr-3">Build</th><th className="py-1 pr-3">Nerfs</th><th className="py-1 pr-3">Buffs</th><th className="py-1">Big hits</th></tr>
          </thead>
          <tbody>
            {rows.map(({ b, nerfs, buffs, big }) => (
              <tr key={b.id} className="border-t border-[#3a2d1c]">
                <td className="py-1.5 pr-3">
                  <Link to="talents">{b.name}</Link> <span className="text-[#bfa978]">{b.split}</span>
                  {b.id === YOUR_BUILD_ID && <span className="pill good ml-2">Your build</span>}
                </td>
                <td className="py-1.5 pr-3">{nerfs}</td>
                <td className="py-1.5 pr-3">{buffs}</td>
                <td className="py-1.5">{big}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ClassChanges() {
  const { character } = useCharacter();
  const myClass = (CLASSES[character.classId]?.name ?? "Hunter") as BalanceClass;
  const synced = SYNCED.character?.talentRanks ?? null;
  const [cls, setCls] = useState<BalanceClass | "all">(myClass);
  const [kind, setKind] = useState<BalanceKind | "all" | "bn">("all");
  const [days, setDays] = useState(30);

  const since = days ? daysAgo(days) : "0000";
  const inPeriod = useMemo(() => BALANCE.entries.filter((e) => e.date >= since), [since]);
  const hunterView = myClass === "Hunter";

  const forYou = useMemo(() => {
    if (!hunterView) return [];
    return inPeriod
      .filter((e) => e.cls === "Hunter" || e.cls === null)
      .map((e) => ({ e, impact: hunterImpact(e, synced) }))
      .filter(({ impact }) => severityAtLeast(impact.severity, "low"))
      .sort((a, b) => ["none", "low", "medium", "high"].indexOf(b.impact.severity) - ["none", "low", "medium", "high"].indexOf(a.impact.severity) || b.e.date.localeCompare(a.e.date));
  }, [inPeriod, synced, hunterView]);

  const shown = inPeriod.filter((e) =>
    (cls === "all" || e.cls === cls || (e.cls === null && cls === myClass)) &&
    (kind === "all" || (kind === "bn" ? e.kind === "buff" || e.kind === "nerf" : e.kind === kind)));
  const byDate = new Map<string, BalanceEntry[]>();
  for (const e of shown) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);

  const counts = (list: BalanceEntry[]) => ({ nerf: list.filter((e) => e.kind === "nerf").length, buff: list.filter((e) => e.kind === "buff").length });
  const tally = BALANCE_CLASSES.map((c) => ({ c, ...counts(inPeriod.filter((e) => e.cls === c)) }));

  return (
    <section className="flex flex-col gap-5">
      <PageTitle eyebrow="Class changes" title="Buffs, nerfs and fixes">
        Every class change Blizzard makes to WoW Forever, read from the official hotfix notes and class tuning posts. The daily sync picks up new ones,
        and {hunterView ? "hunter changes are checked against your full-melee Survival build, your pet and your gear." : `${myClass} changes come first.`}
      </PageTitle>

      {hunterView && (
        <div className="parch p-5 flex flex-col gap-3">
          <div className="lbl">What changed for you</div>
          {forYou.length ? (
            <>
              <p className="m-0 text-[#47331a] text-[15px]">
                {forYou.filter((x) => x.impact.kind === "nerf").length} nerfs and {forYou.filter((x) => x.impact.kind === "buff").length} buffs
                {days ? ` in the last ${days} days` : ""} touch a full-melee Survival hunter with a pet. Worst first.
              </p>
              <ul className="m-0 p-0 list-none flex flex-col gap-3">
                {forYou.filter((x) => x.impact.severity !== "low").map(({ e, impact }) => <ChangeCard key={e.id} e={e} impact={impact} />)}
              </ul>
              {forYou.some((x) => x.impact.severity === "low") && (
                <details className="text-[#47331a]">
                  <summary className="cursor-pointer font-bold">{forYou.filter((x) => x.impact.severity === "low").length} minor changes for you</summary>
                  <ul className="m-0 mt-3 p-0 list-none flex flex-col gap-3">
                    {forYou.filter((x) => x.impact.severity === "low").map(({ e, impact }) => <ChangeCard key={e.id} e={e} impact={impact} />)}
                  </ul>
                </details>
              )}
            </>
          ) : (
            <p className="m-0 text-[#47331a]">No hunter changes{days ? ` in the last ${days} days` : ""} touch your build.</p>
          )}
        </div>
      )}

      {hunterView && <BuildSummary entries={inPeriod.filter((e) => e.cls === "Hunter" || e.cls === null)} synced={synced} />}

      <div className="frame p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3 justify-between">
          <h2 className="heading text-xl m-0">All changes</h2>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm">Class
              <select className="field" value={cls} onChange={(ev) => setCls(ev.target.value as BalanceClass | "all")}>
                <option value="all">Every class</option>
                {BALANCE_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">Type
              <select className="field" value={kind} onChange={(ev) => setKind(ev.target.value as BalanceKind | "all" | "bn")}>
                <option value="all">Everything</option><option value="bn">Buffs and nerfs</option>
                <option value="nerf">Nerfs</option><option value="buff">Buffs</option><option value="fix">Fixes</option><option value="change">Other changes</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">Period
              <select className="field" value={days} onChange={(ev) => setDays(parseInt(ev.target.value, 10))}>
                <option value={7}>Last 7 days</option><option value={14}>Last 14 days</option><option value={30}>Last 30 days</option><option value={0}>Since launch</option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Buffs and nerfs per class in this period">
          {tally.map(({ c, nerf, buff }) => (
            <button key={c} type="button" onClick={() => setCls(c)} className={`pill cursor-pointer ${cls === c ? "new" : ""}`} style={{ color: classColor(c) }}>
              {c} <span className="text-[#ffb0a0]">−{nerf}</span> <span className="text-[#b9f09a]">+{buff}</span>
            </button>
          ))}
        </div>

        {byDate.size === 0 && <p className="m-0 italic text-[#bfa978]">No {cls === "all" ? "" : `${cls} `}changes in this period.</p>}
        {[...byDate.entries()].map(([date, list]) => (
          <div key={date} className="flex flex-col gap-2">
            <h3 className="cinzel text-lg m-0 text-gold">{fmtDay(date)}</h3>
            <ul className="m-0 p-0 list-none flex flex-col gap-2">
              {list.map((e) => (
                <ChangeCard key={e.id} e={e} showClass={cls === "all" || e.cls !== cls}
                  impact={hunterView && (e.cls === "Hunter" || e.cls === null) ? hunterImpact(e, synced) : null} />
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="frame px-5 py-3 text-sm text-[#bfa978] flex flex-col gap-1">
        <div>
          Last checked {BALANCE.fetchedAt ? fmtWhen(BALANCE.fetchedAt) : "never"}. Source: Blizzard's <a href="https://us.forums.blizzard.com/en/wow/t/2403040" target="_blank" rel="noreferrer">WoW Forever hotfix notes</a>
          {BALANCE.announcements.length > 0 && <> and {BALANCE.announcements.map((a, i) => <span key={a.id}>{i ? ", " : ""}<a href={a.url} target="_blank" rel="noreferrer">{a.title}</a></span>)}</>}.
        </div>
        <div>Buff or nerf is read from Blizzard's wording (higher numbers, "reduced", new cooldowns). "For you" notes for the big hunter changes are written by hand; the rest come from matching talent and ability names against your build.</div>
      </div>
    </section>
  );
}
