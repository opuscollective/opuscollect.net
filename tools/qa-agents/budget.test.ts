import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { allowance, costOf, priceFor, worstCaseNext, type LedgerRow } from "./lib/budget.ts";

const cfg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "config.json"), "utf8"));
const row = (at: string, costUsd: number) => ({ at, costUsd }) as LedgerRow;

test("cost math matches the price list", () => {
  const p = priceFor(cfg.pricingUsdPerMTok, "claude-opus-5-5");
  const c = costOf({ input_tokens: 1e6, output_tokens: 1e6, cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 }, p);
  assert.equal(c, 4 + 20 + 5 + 0.2);
});

test("an unknown model is priced at the dearest rate", () => {
  assert.equal(priceFor(cfg.pricingUsdPerMTok, "some-new-model").output, 40);
});

test("pilot cap wins over the run cap and the monthly cap", () => {
  const limits = { pilotActive: true, pilotCapUsd: 5, monthlyCapUsd: 60 };
  const now = new Date("2026-12-12T00:00:00Z");
  assert.equal(allowance(limits, 1, [row("2026-12-10T00:00:00Z", 4.6)], now).toFixed(2), "0.40");
  assert.equal(allowance(limits, 1, [row("2026-11-10T00:00:00Z", 5)], now), 0);
  assert.equal(allowance({ ...limits, pilotActive: false }, 1, [row("2026-12-01T00:00:00Z", 59.5)], now), 0.5);
});

test("worst case assumes a full cache write and full output", () => {
  const p = priceFor(cfg.pricingUsdPerMTok, "claude-sonnet-5-5");
  assert.equal(worstCaseNext(100_000, 3000, p), 0.25 + 0.03);
});

test("every agent has caps and a priced model, and the caps fit the pilot", () => {
  for (const [name, a] of Object.entries<any>(cfg.agents)) {
    assert.ok(cfg.pricingUsdPerMTok[a.model], name + " model has a price");
    assert.ok(a.runCapUsd > 0 && a.runCapUsd <= cfg.limits.pilotCapUsd, name + " run cap");
    assert.ok(a.maxTurns > 0 && a.maxOutputTokens > 0, name + " token limits");
    assert.ok(fs.existsSync(path.join(import.meta.dirname, "prompts", name + ".md")), name + " prompt");
  }
});

test("the site never imports the Anthropic SDK or this folder", () => {
  const root = path.join(import.meta.dirname, "..", "..");
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.ok(!JSON.stringify({ ...pkg.dependencies, ...pkg.devDependencies }).includes("anthropic"));
  const walk = (d: string): string[] =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const f of walk(path.join(root, "src")).filter((f) => /\.(ts|astro|js|mjs)$/.test(f))) {
    const s = fs.readFileSync(f, "utf8");
    assert.ok(!/@anthropic-ai|tools\/qa-agents|OPUS_QA_ANTHROPIC_KEY/.test(s), f);
  }
});
