import balanceData from "@/data/balance.json";
import type { BalanceFile } from "./balance";

/** The latest class-change sync, bundled with the app (see scripts/sync-balance.ts). */
export const BALANCE = balanceData as BalanceFile;
