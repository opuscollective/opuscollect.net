// Runs one QA agent, once, under hard spending caps. Internal development tool: never deployed.
//   node run.ts <agent> --scope "what to look at" [--target http://localhost:4321] [--dry-run]
//   node run.ts usage
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { allowance, appendLedger, costOf, ledgerDir, priceFor, readLedger, totals, worstCaseNext } from "./lib/budget.ts";
import { makeRepoTools, repoToolDefs } from "./lib/repo-tools.ts";
import { browserToolDefs, checkTarget, makeBrowserTools, type ToolOutput } from "./lib/browser-tools.ts";

type Msg = Anthropic.Beta.BetaMessageParam;
const here = import.meta.dirname;
const root = path.join(here, "..", "..");
const cfg = JSON.parse(fs.readFileSync(path.join(here, "config.json"), "utf8"));
const usd = (n: number) => "$" + n.toFixed(3);

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf("--" + name); return i >= 0 ? args[i + 1] : undefined; };
const agentName = args[0];

function printUsage() {
  const rows = readLedger();
  const t = totals(rows);
  console.log(`Usage log: ${path.join(ledgerDir(), "usage-log.jsonl")}`);
  for (const r of rows.slice(-15)) console.log(`${r.at.slice(0, 16)}  ${r.agent.padEnd(19)} ${usd(r.costUsd)}  ${r.turns} turns  ${r.stopped}`);
  console.log(`Runs: ${t.runs} | this month ${usd(t.thisMonth)} of ${usd(cfg.limits.monthlyCapUsd)} cap | all time ${usd(t.allTime)}` +
    (cfg.limits.pilotActive ? ` | PILOT: ${usd(cfg.limits.pilotCapUsd)} total cap` : ""));
  console.log("These are estimates from token counts. The Claude Console usage page is the real figure.");
}

if (!agentName || agentName === "usage" || agentName === "list") {
  if (agentName === "usage") printUsage();
  else for (const [n, a] of Object.entries<any>(cfg.agents)) console.log(`${n.padEnd(19)} ${a.model.padEnd(18)} cap ${usd(a.runCapUsd)}  ${a.about}`);
  process.exit(0);
}

const agent = cfg.agents[agentName];
const scope = flag("scope");
if (!agent || !scope) { console.error("Usage: node run.ts <agent> --scope \"...\" [--target url] [--dry-run]. See: node run.ts list"); process.exit(2); }

const price = priceFor(cfg.pricingUsdPerMTok, agent.model);
const budget = allowance(cfg.limits, agent.runCapUsd, readLedger());
const standards = fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8").split(/^# Part 2/m)[0];
const system: Anthropic.Beta.BetaTextBlockParam[] = [
  { type: "text", text: fs.readFileSync(path.join(here, "prompts", "_shared.md"), "utf8") + "\n" + fs.readFileSync(path.join(here, "prompts", agentName + ".md"), "utf8") },
  { type: "text", text: "# Project standards (CLAUDE.md, part 1)\n\n" + standards },
];
const estTokens = (chars: number) => Math.ceil(chars / 3);
let nextInputEstimate = estTokens(system.reduce((a, b) => a + b.text.length, 0) + scope.length) + 3000;
const firstWorst = worstCaseNext(nextInputEstimate, agent.maxOutputTokens, price);

console.log(`${agentName} on ${agent.model} | this run may spend up to ${usd(budget)} | first request at most ${usd(firstWorst)}`);
if (args.includes("--dry-run")) { console.log("Dry run: nothing sent."); process.exit(0); }
if (budget < firstWorst) { console.error("Stopped before starting: the spending caps leave no room for this run. See: node run.ts usage"); process.exit(3); }

const key = process.env[cfg.keyEnvVar];
if (!key) { console.error(`No API key. Set ${cfg.keyEnvVar} as an environment variable (see README). It is never read from a file.`); process.exit(2); }
const client = new Anthropic({ apiKey: key, authToken: null, baseURL: "https://api.anthropic.com" });

let tools: Anthropic.Beta.BetaTool[];
let runTool: (name: string, input: any) => Promise<ToolOutput>;
let close = async () => {};
if (agent.tools === "browser") {
  const target = flag("target");
  if (!target) { console.error("Browser agents need --target (a local dev server or a preview URL)."); process.exit(2); }
  checkTarget(target);
  const b = await makeBrowserTools(target, agent.viewport);
  tools = browserToolDefs; runTool = b.run; close = b.close;
} else {
  tools = repoToolDefs; runTool = makeRepoTools(root);
}

const messages: Msg[] = [{ role: "user", content: `Scope for this run:\n${scope}\n\nToday is ${new Date().toISOString().slice(0, 10)}.` }];
const sum = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };
let spent = 0, turns = 0, stopped = "finished", wrapUpSent = false, report = "";
const WRAP_UP = "Your budget for this run is nearly spent. Do not call any more tools. Write your final report now from what you have confirmed so far.";

try {
  while (true) {
    const worst = worstCaseNext(nextInputEstimate, agent.maxOutputTokens, price);
    if (spent + worst > budget) { stopped = "cost cap reached"; break; }
    if (turns >= agent.maxTurns) { stopped = "turn cap reached"; break; }
    turns++;
    const res = await client.beta.messages.create({
      model: agent.model,
      max_tokens: agent.maxOutputTokens,
      output_config: { effort: agent.effort },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system, tools, messages,
    });
    const u = res.usage;
    spent += costOf(u, priceFor(cfg.pricingUsdPerMTok, res.model));
    sum.inputTokens += u.input_tokens ?? 0; sum.outputTokens += u.output_tokens ?? 0;
    sum.cacheWriteTokens += u.cache_creation_input_tokens ?? 0; sum.cacheReadTokens += u.cache_read_input_tokens ?? 0;
    const sent = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    console.log(`turn ${turns}: ${res.stop_reason}, ${sent} in / ${u.output_tokens} out, spent ${usd(spent)}`);

    const text = res.content.filter((b) => b.type === "text").map((b) => (b as Anthropic.Beta.BetaTextBlock).text).join("\n").trim();
    if (text) report = text;
    if (res.stop_reason === "refusal") { stopped = "declined by the model's safety check"; break; }
    if (res.stop_reason === "end_turn") break;
    if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] }); continue; }

    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    const calls = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (wrapUpSent && calls.length) { stopped = "cost or turn cap reached before a final report"; break; }

    const results: Anthropic.Beta.BetaContentBlockParam[] = [];
    let newChars = 0;
    for (const call of calls) {
      let content: ToolOutput, isError = false;
      if (res.stop_reason === "max_tokens") { content = "Your message was cut off at the output limit, so this call did not run. Call it again."; isError = true; }
      else try { content = await runTool(call.name, call.input); } catch (e: any) { content = "Error: " + String(e?.message ?? e).slice(0, 400); isError = true; }
      newChars += typeof content === "string" ? content.length : 6000;
      results.push({ type: "tool_result", tool_use_id: call.id, content, is_error: isError });
    }
    if (!calls.length) results.push({ type: "text", text: "You reached the output limit for one message. Continue from where you stopped, concisely." });

    nextInputEstimate = sent + (u.output_tokens ?? 0) + estTokens(newChars) + 200;
    const afterNext = spent + worstCaseNext(nextInputEstimate, agent.maxOutputTokens, price) + worstCaseNext(0, agent.maxOutputTokens, price);
    if (!wrapUpSent && (afterNext > budget || turns >= agent.maxTurns - 2)) { results.push({ type: "text", text: WRAP_UP }); wrapUpSent = true; }
    messages.push({ role: "user", content: results });
  }
} catch (e: any) {
  // Never print the error object itself: request details stay out of logs.
  if (e instanceof Anthropic.AuthenticationError) stopped = "the API key was rejected";
  else if (e instanceof Anthropic.RateLimitError) stopped = "rate limited";
  else if (e instanceof Anthropic.APIError) stopped = `API error ${e.status}: ${String(e.message).slice(0, 200)}`;
  else stopped = "error: " + String(e?.message ?? e).slice(0, 200);
} finally {
  await close();
  const at = new Date().toISOString();
  appendLedger({ at, agent: agentName, model: agent.model, scope: scope.slice(0, 200), turns, ...sum, costUsd: Number(spent.toFixed(4)), stopped });
  const dir = path.join(ledgerDir(), "reports");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${at.slice(0, 16).replace(/[:T]/g, "-")}-${agentName}.md`);
  fs.writeFileSync(file, `# ${agentName}\n\n- Model: ${agent.model}\n- Scope: ${scope}\n- Ended: ${stopped}\n- Turns: ${turns}, estimated cost ${usd(spent)}\n\n${report || "(no report was written)"}\n`);
  console.log(`Ended: ${stopped}. Estimated cost ${usd(spent)}. Report: ${file}`);
}
