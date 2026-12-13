// Spending controls: price math, the usage ledger, and the caps checked before every API request.
import fs from "node:fs";
import path from "node:path";

export type Price = { input: number; output: number; cacheWrite: number; cacheRead: number };
export type Usage = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};
export type Limits = { pilotActive: boolean; pilotCapUsd: number; monthlyCapUsd: number };
export type LedgerRow = {
  at: string; agent: string; model: string; scope: string; turns: number;
  inputTokens: number; outputTokens: number; cacheWriteTokens: number; cacheReadTokens: number;
  costUsd: number; stopped: string;
};

const M = 1_000_000;

/** A model we have no price for is charged at the dearest known rate, so an estimate is never low. */
export function priceFor(pricing: Record<string, unknown>, model: string): Price {
  const known = Object.entries(pricing).filter(([k]) => !k.startsWith("_")) as [string, Price][];
  const hit = known.find(([k]) => k === model);
  if (hit) return hit[1];
  return known.map(([, p]) => p).reduce((a, b) => (b.output > a.output ? b : a));
}

export function costOf(u: Usage, p: Price): number {
  return (
    ((u.input_tokens ?? 0) * p.input +
      (u.output_tokens ?? 0) * p.output +
      (u.cache_creation_input_tokens ?? 0) * p.cacheWrite +
      (u.cache_read_input_tokens ?? 0) * p.cacheRead) / M
  );
}

/** Worst case for the next request: everything sent billed as a cache write, and the full output allowance used. */
export function worstCaseNext(inputTokensEstimate: number, maxOutputTokens: number, p: Price): number {
  return (inputTokensEstimate * p.cacheWrite + maxOutputTokens * p.output) / M;
}

export function ledgerDir(): string {
  if (process.env.OPUS_QA_DIR) return process.env.OPUS_QA_DIR;
  const shared = "/mnt/project-files/";
  if (fs.existsSync(shared)) return path.join(shared, "qa-agents");
  return path.join(import.meta.dirname, "..", ".usage");
}

export function readLedger(dir = ledgerDir()): LedgerRow[] {
  const file = path.join(dir, "usage-log.jsonl");
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as LedgerRow);
}

export function appendLedger(row: LedgerRow, dir = ledgerDir()): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, "usage-log.jsonl"), JSON.stringify(row) + "\n");
}

export function totals(rows: LedgerRow[], now = new Date()) {
  const month = now.toISOString().slice(0, 7);
  const sum = (rs: LedgerRow[]) => rs.reduce((a, r) => a + r.costUsd, 0);
  return { allTime: sum(rows), thisMonth: sum(rows.filter((r) => r.at.startsWith(month))), runs: rows.length };
}

/** How much this run may spend: the smallest of its own cap and what is left under the pilot and monthly caps. */
export function allowance(limits: Limits, runCapUsd: number, rows: LedgerRow[], now = new Date()): number {
  const t = totals(rows, now);
  let left = Math.min(runCapUsd, limits.monthlyCapUsd - t.thisMonth);
  if (limits.pilotActive) left = Math.min(left, limits.pilotCapUsd - t.allTime);
  return Math.max(0, left);
}
