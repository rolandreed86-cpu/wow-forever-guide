/** WoW Forever's first raids (Barrow Deeps, Hyjal Summit, Onyxia's Lair) open on 9 December 2026, EU reset morning. */
export const RAIDS_OPEN = new Date("2026-12-09T04:00:00Z");

export function raidsOpen(now = new Date()): boolean {
  return now >= RAIDS_OPEN;
}

/** "opens 9 Dec 2026, in 4 days", "opens tomorrow" or "open since 9 Dec 2026". */
export function raidOpening(now = new Date()): string {
  if (raidsOpen(now)) return "open since 9 Dec 2026";
  const days = Math.ceil((RAIDS_OPEN.getTime() - now.getTime()) / 86_400_000);
  return days <= 1 ? "opens tomorrow, 9 Dec 2026" : `opens 9 Dec 2026, in ${days} days`;
}
