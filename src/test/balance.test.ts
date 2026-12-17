import { describe, expect, it } from "vitest";
import {
  classify, describeBalanceChanges, isTuningTitle, keepTrimmed, mergeBalance, parseBalancePost, parseDate, type BalanceSource,
} from "@/lib/balance";
import { hunterImpact, yourRecentChanges, YOUR_BUILD_ID } from "@/lib/balanceImpact";

// Trimmed from the real "WoW: Forever Hotfixes" blue post (us.forums.blizzard.com/en/wow/t/2403040), keeping its quirks:
// a plain "Combat" line where a bold spec heading should be, <p>-wrapped class labels, notes before the class groups.
const HOTFIX = `<h2><a name="p-1-hotfixes-1" class="anchor" href="#p-1-hotfixes-1"></a><strong>Hotfixes</strong></h2>
<hr>
<p><strong>December 8, 2026</strong></p>
<p><strong>Classes</strong></p>
<ul>
<li><strong>Hunter</strong>
<ul>
<li>Fixed an issue where Hunter pets were not gaining the correct amount of hit from their master. Hunter pets were gaining too much hit chance, and now they gain hit chance from the Hunter&rsquo;s Ranged Hit Chance.</li>
<li>Fixed an issue where Summon Hawk’s damage was previously reduced by too much.</li>
<li><em>Developers’ notes: The following spells have been updated to reflect the impact of the previously implemented increase in player stamina.</em></li>
<li>All Pet Base Health increased by 25%.</li>
<li>Pet auto attack damage reduced by 20%. This is a fix to a bug that caused pets to unintentionally receive an increase to the damage they dealt.</li>
<li>Mend Pet healing increased by 25%.</li>
</ul>
</li>
</ul>
<p><strong>Items and Spells</strong></p>
<ul>
<li>Fixed a bug where Iceblade Hacker could be incorrectly activated by non-damaging attacks.</li>
<li>Gnomish Harm Prevention Belt absorb increased by 25%.</li>
</ul>
<hr>
<p><strong>December 7, 2026</strong></p>
<p><strong>Classes</strong></p>
<ul>
<li>Fixed an issue where some Priest and Hunter talents from the early development of Forever were unintentionally accessible. Talent points spent on these talents have been refunded.</li>
<li><em>Developers’ notes: We’ve come to the conclusion that a round of class tuning is in order.</em></li>
<li><strong>Paladin</strong>
<ul>
<li>Righteous Fury bonus to all threat generated increased to 80% (was 33%).</li>
<li><strong>Holy</strong>
<ul>
<li>Holy Shock base healing value before modifiers increased by 20%.</li>
</ul>
</li>
</ul>
</li>
<li><strong>Rogue</strong>
<ul>
<li><strong>Assassination</strong>
<ul>
<li>Mutilate damage increased to 100% weapon damage (was 90%) and now deals 50% increased damage to Poisoned targets (was 20%).</li>
<li>Combat</li>
<li>Aggression now increases Eviscerate and Sinister Strike damage by 10/20/30% (was 5/10/15%).</li>
</ul>
</li>
</ul>
</li>
</ul>
<p><strong>Dungeons</strong></p>
<ul>
<li>Bind-on-Pickup rewards from encounters are now restricted to players that were present when the boss was defeated.</li>
</ul>
<hr>
<p><strong>December 4, 2026</strong></p>
<p><strong>Classes</strong></p>
<ul>
<li><strong>Hunter</strong>
<ul>
<li><em>Developers’ notes: We’re reducing the damage done by all Hunter specs.</em></li>
<li>Strider Kick now shares a cooldown with Aimed Shot and Multi-Shot. The tooltip for these will be updated in a future hotfix.</li>
<li>Damage on all ranks of Arcane Shot reduced by approximately 30%.</li>
<li>Hunter’s Mark now grants 90 Ranged Attack Power at max rank (was 143), with lower ranks reduced proportionately.</li>
<li>Trueshot Aura now grants 90 Ranged Attack Power at max rank (was 100), with lower ranks reduced proportionately.</li>
<li>Lone Wolf now increases damage done while the Hunter has no pet by 15% (was 20%).</li>
<li>Volley now has a 30 second cooldown.</li>
<li>Summon Hawk damage reduced by approximately 25%.
<ul>
<li><em>Developers’ notes: This change accounts for an unintended increase to pet damage that was part of a previous fix.</em></li>
</ul>
</li>
</ul>
</li>
</ul>
<hr>
<p><strong>November 10, 2026</strong></p>
<p><strong>Classes</strong></p>
<ul>
<li>
<p><strong>Shaman</strong></p>
<ul>
<li><strong>Enhancement</strong>
<ul>
<li>Stormstrike damage reduced to 100% weapon damage (was 150%), and cooldown increased to 8 seconds (was 6 seconds).</li>
</ul>
</li>
</ul>
</li>
</ul>`;

const HOTFIX_SRC: BalanceSource = { kind: "hotfix", title: "WoW: Forever Hotfixes - December 8, 2026", url: "https://us.forums.blizzard.com/en/wow/t/2403040" };
const entries = parseBalancePost(HOTFIX, HOTFIX_SRC, "2026-11-06");
const find = (re: RegExp) => entries.find((e) => re.test(e.text))!;

describe("reading the hotfix post", () => {
  it("dates each change by its heading", () => {
    expect(find(/Pet auto attack/).date).toBe("2026-12-08");
    expect(find(/Strider Kick/).date).toBe("2026-12-04");
    expect(find(/Stormstrike/).date).toBe("2026-11-10");
    expect(parseDate("December 8, 2026")).toBe("2026-12-08");
  });

  it("files changes under class and spec, including Blizzard's plain spec lines and <p>-wrapped class labels", () => {
    expect(find(/Holy Shock/)).toMatchObject({ cls: "Paladin", spec: "Holy" });
    expect(find(/Righteous Fury/)).toMatchObject({ cls: "Paladin", spec: null });
    expect(find(/Aggression/)).toMatchObject({ cls: "Rogue", spec: "Combat" });
    expect(find(/Stormstrike/)).toMatchObject({ cls: "Shaman", spec: "Enhancement" });
    expect(entries.some((e) => e.text === "Combat" || e.text === "Shaman")).toBe(false);
  });

  it("files a class-wide line under each class it names", () => {
    const refunds = entries.filter((e) => /early development/.test(e.text));
    expect(refunds.map((e) => e.cls).sort()).toEqual(["Hunter", "Priest"]);
  });

  it("keeps only class lines from other sections and skips dungeons", () => {
    expect(entries.some((e) => /Iceblade|Gnomish|Bind-on-Pickup/.test(e.text))).toBe(false);
  });

  it("attaches developers' notes to the changes they explain, not to the line before the class groups", () => {
    expect(find(/Strider Kick/).notes[0]).toMatch(/reducing the damage done by all Hunter specs/);
    expect(find(/Summon Hawk damage reduced/).notes.join(" ")).toMatch(/unintended increase to pet damage/);
    expect(find(/All Pet Base Health/).notes[0]).toMatch(/increase in player stamina/);
    expect(entries.find((e) => /early development/.test(e.text))!.notes).toEqual([]);
    expect(entries.some((e) => /Developers/.test(e.text))).toBe(false);
  });

  it("decodes entities and curly quotes", () => {
    expect(find(/Hunter's Mark/).text).toContain("Hunter's Mark");
    expect(find(/gaining too much hit/).text).toContain("Hunter's Ranged Hit Chance");
  });
});

describe("buff or nerf", () => {
  it("reads the hunter nerfs as nerfs", () => {
    for (const re of [/Strider Kick/, /Arcane Shot/, /Hunter's Mark/, /Trueshot Aura/, /Lone Wolf/, /Volley/, /Summon Hawk damage reduced/, /Pet auto attack/, /gaining too much hit/]) {
      expect(find(re).kind, String(re)).toBe("nerf");
    }
  });
  it("reads buffs, including a fix that undoes too much of a nerf", () => {
    for (const re of [/reduced by too much/, /All Pet Base Health/, /Mend Pet/, /Righteous Fury/, /Holy Shock/, /Mutilate/, /Aggression/]) {
      expect(find(re).kind, String(re)).toBe("buff");
    }
  });
  it("treats a lower cooldown or cost as a buff and a plain fix as a fix", () => {
    expect(classify("Lightning Mastery cooldown reduced to 2 minutes (was 3 minutes).")).toBe("buff");
    expect(classify("Call of Thunder talent now also reduces the mana cost of Lightning Bolt and Chain Lightning by 50%.")).toBe("buff");
    expect(classify("Maul threat generated is now on a multiplier of 1.2 (was 1.75).")).toBe("nerf");
    expect(classify("Improved Righteous Fury now reduces damage taken while Righteous Fury is active by 4/8/12% (was 3/6/9%).")).toBe("buff");
    expect(classify("Fixed an issue where Volley was activating procs.")).toBe("fix");
    expect(find(/Stormstrike/).kind).toBe("nerf");
    expect(classify("Illumination: Percentage of base mana cost refunded by this talent increased to 70% (was 50%).")).toBe("buff");
  });
});

describe("announcements", () => {
  const ANNOUNCE = `<p>With a series of hotfixes…</p><p><strong>Classes</strong></p><ul>
<li><strong>Hunter</strong><ul><li>Damage on all ranks of Arcane Shot reduced by approximately 30%.</li><li>Raptor Strike damage increased by 10%.</li></ul></li></ul>`;
  const ann = parseBalancePost(ANNOUNCE, { kind: "announcement", title: "Class Tuning Incoming", url: "https://x/t/1" }, "2026-12-10");

  it("drops announced lines once they are live and keeps the rest as announced", () => {
    const merged = mergeBalance(entries, ann);
    expect(merged.filter((e) => /Arcane Shot reduced/.test(e.text))).toHaveLength(1);
    expect(merged.find((e) => /Arcane Shot reduced/.test(e.text))!.status).toBe("live");
    expect(merged.find((e) => /Raptor Strike/.test(e.text))).toMatchObject({ status: "announced", date: "2026-12-10" });
    expect(merged[0].date).toBe("2026-12-10");
  });

  it("keeps changes Blizzard trimmed off the hotfix post, but not reworded lines still in range", () => {
    const old = parseBalancePost(`<p><strong>November 5, 2026</strong></p><p><strong>Classes</strong></p><ul><li><strong>Mage</strong><ul><li>Frostbolt damage increased by 5%.</li></ul></li></ul>`, HOTFIX_SRC, "2026-11-05");
    const reworded = { ...find(/Mend Pet/), id: "x", text: "Mend Pet heals more." };
    const kept = keepTrimmed([...old, reworded], entries);
    expect(kept).toHaveLength(entries.length + 1);
    expect(kept.some((e) => /Frostbolt/.test(e.text))).toBe(true);
  });

  it("recognises blue tuning post titles", () => {
    expect(isTuningTitle("Class Tuning Incoming – December 4, 7")).toBe(true);
    expect(isTuningTitle("Balance Druid Adjustments - November 25")).toBe(true);
    expect(isTuningTitle("Raid Tuning Incoming - May 19")).toBe(false);
    expect(isTuningTitle("The WoW Forever Podcast: Episode 8 - Catching Up On Classes")).toBe(false);
  });

  it("lists new changes for the sync, hunter first, and marks announced lines that went live", () => {
    const before = mergeBalance(entries.filter((e) => e.date < "2026-12-08"), ann);
    const after = mergeBalance(entries, ann.map((a) => (/Raptor/.test(a.text) ? a : a)));
    const lines = describeBalanceChanges(before, after);
    expect(lines.length).toBe(entries.filter((e) => e.date >= "2026-12-08").length);
    expect(lines[0]).toMatch(/^Hunter /);
    expect(describeBalanceChanges(after, after)).toEqual([]);
  });
});

describe("what it means for a full-melee Survival hunter with a pet", () => {
  const imp = (re: RegExp) => hunterImpact(find(re));

  it("rates the pet auto attack nerf as the big one for you", () => {
    const i = imp(/Pet auto attack/);
    expect(i.severity).toBe("high");
    expect(i.areas).toContain("pet");
    expect(i.forYou).toMatch(/20% less pet damage/);
  });

  it("knows Strider Kick's shared cooldown barely touches full melee but hurts the Marksmanship weave", () => {
    const i = imp(/Strider Kick/);
    expect(i.severity).toBe("low");
    expect(i.builds.find((b) => b.buildId === "mm-weave")!.severity).toBe("high");
    expect(i.yourTalents).toContain("Strider Kick");
  });

  it("ignores Lone Wolf and Trueshot Aura for your build but flags Summon Hawk", () => {
    expect(imp(/Lone Wolf/).severity).toBe("none");
    expect(imp(/Trueshot Aura/).severity).toBe("none");
    expect(imp(/Summon Hawk damage reduced/).severity).toBe("medium");
  });

  it("flags pet hit as a gear and pet change", () => {
    expect(imp(/gaining too much hit/).areas).toEqual(expect.arrayContaining(["pet", "gear"]));
  });

  it("flags a new, uncurated change by matching your build's talents and rotation", () => {
    const [e] = parseBalancePost(`<p><strong>December 20, 2026</strong></p><p><strong>Classes</strong></p><ul><li><strong>Hunter</strong><ul><li>Lightning Reflexes now grants 4/8/12/16/20% Agility (was 3/6/9/12/15%).</li></ul></li></ul>`, HOTFIX_SRC, "2026-12-20");
    const i = hunterImpact(e);
    expect(e.kind).toBe("buff");
    expect(i.severity).toBe("medium");
    expect(i.yourTalents).toEqual(["Lightning Reflexes"]);
    expect(i.areas).toEqual(expect.arrayContaining(["talents", "gear"]));
    expect(i.forYou).toMatch(/Lightning Reflexes/);
  });

  it("counts a talent you have even when the recommended build skips it", () => {
    const [e] = parseBalancePost(`<p><strong>December 20, 2026</strong></p><p><strong>Classes</strong></p><ul><li><strong>Hunter</strong><ul><li>Clever Traps now increases trap duration by 20% (was 15%).</li></ul></li></ul>`, HOTFIX_SRC, "2026-12-20");
    expect(hunterImpact(e).severity).toBe("none");
    expect(hunterImpact(e, { "Clever Traps": 1 }).severity).toBe("low");
  });

  it("leaves other classes alone and lists your recent changes worst first", () => {
    expect(hunterImpact(find(/Holy Shock/)).severity).toBe("none");
    const recent = yourRecentChanges(entries, { since: "2026-12-01", min: "medium" });
    expect(recent[0].entry.text).toMatch(/Pet auto attack/);
    expect(recent.every((r) => r.entry.cls === "Hunter")).toBe(true);
    expect(yourRecentChanges(entries, { since: "2026-12-01", area: "pet", min: "medium" }).length).toBeGreaterThan(0);
    expect(YOUR_BUILD_ID).toBe("sv-melee");
  });
});
