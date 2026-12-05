import { describe, expect, it } from "vitest";
import { raidOpening, raidsOpen } from "@/lib/raids";

describe("raid opening", () => {
  it("counts down, then says they're open", () => {
    expect(raidOpening(new Date("2026-12-05T10:00:00Z"))).toBe("opens 9 Dec 2026, in 4 days");
    expect(raidOpening(new Date("2026-12-08T12:00:00Z"))).toBe("opens tomorrow, 9 Dec 2026");
    expect(raidsOpen(new Date("2026-12-09T03:59:00Z"))).toBe(false);
    expect(raidOpening(new Date("2026-12-09T05:00:00Z"))).toBe("open since 9 Dec 2026");
  });
});
