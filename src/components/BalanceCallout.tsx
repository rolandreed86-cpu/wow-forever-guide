import { BALANCE } from "@/lib/balanceData";
import { yourRecentChanges, type ImpactArea } from "@/lib/balanceImpact";
import { SYNCED, useCharacter } from "@/lib/character";
import { Link } from "@/lib/router";

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

/**
 * "Recent class changes that affect this page": the hunter buffs and nerfs from the last few weeks that touch
 * your talents, pet or gear, with a link to the Class changes page. Renders nothing when there are none.
 */
export function BalanceCallout({ area, days = 21, max = 3 }: { area?: ImpactArea; days?: number; max?: number }) {
  const { character } = useCharacter();
  if (character.classId !== "hunter") return null;
  const list = yourRecentChanges(BALANCE.entries, { since: daysAgo(days), area, synced: SYNCED.character?.talentRanks ?? null, min: "medium" });
  if (!list.length) return null;
  const nerfs = list.filter((x) => x.impact.kind === "nerf").length;
  const buffs = list.filter((x) => x.impact.kind === "buff").length;
  const what = area === "pet" ? "your pet" : area === "gear" ? "your gear" : area === "talents" ? "your talents" : "your build";
  return (
    <div className="frame p-4 flex flex-col gap-2" style={{ borderLeft: "4px solid #ABD473" }} role="note">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-bold text-gold-bright">
          Recent hunter changes that touch {what}: {[nerfs && `${nerfs} nerf${nerfs > 1 ? "s" : ""}`, buffs && `${buffs} buff${buffs > 1 ? "s" : ""}`].filter(Boolean).join(", ") || `${list.length} changes`}
        </span>
        <Link to="changes" className="text-sm">All class changes</Link>
      </div>
      <ul className="m-0 pl-5 flex flex-col gap-1 text-[15px]">
        {list.slice(0, max).map(({ entry, impact }) => (
          <li key={entry.id}>
            <span className={impact.kind === "nerf" ? "text-[#ffb0a0]" : impact.kind === "buff" ? "text-[#b9f09a]" : ""}>{entry.text}</span>
            {impact.forYou && <span className="text-[#d9c79a]"> {impact.forYou}</span>}
          </li>
        ))}
      </ul>
      {list.length > max && <Link to="changes" className="text-sm">{list.length - max} more</Link>}
    </div>
  );
}
