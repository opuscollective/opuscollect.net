# Opus QA agents (internal development tools)

Independent reviewers that run on the Claude API, paid from the Opus Collective Console organization's included credits, separate from the Claude Code subscription that builds the site. Nothing here is part of the site: the folder is not imported by `src/`, not in the Worker bundle, and a test fails if that ever changes. Opus has no AI features for members, and this does not add any.

## How it works

`run.ts` runs one agent once: a system prompt (shared reviewer brief + the agent's role + Part 1 of `CLAUDE.md`), a small set of read-only tools, and a loop on the Messages API. It writes a report and a line in the usage log, then exits. Nothing is scheduled, nothing runs on its own, and nothing is stored in the Console.

| Agent | Model | Does | Cap a run |
|---|---|---|---|
| `engineering-review` | Opus 5.5 | Correctness review of one area's code | $1.50 |
| `security-review` | Opus 5.5 | Who may do what, and where it is enforced | $1.50 |
| `regression-check` | Sonnet 5.5 | What a diff breaks elsewhere, missing tests | $0.50 |
| `docs-writer` | Sonnet 5.5 | CLAUDE.md and docs against the code | $0.40 |
| `newcomer-test` | Sonnet 5.5 | First-time visitor in a real phone-size browser | $0.75 |
| `mobile-usability` | Sonnet 5.5 | Given screens at 390 wide | $0.75 |
| `launch-gate` | Fable 5.2 | One cross-area read before a release, rarely | $2.00 |

Models, effort, turn and token limits and prices are in `config.json`. Prompts are in `prompts/`. To add an agent, add a config entry and a prompt file with the same name.

Why this shape (checked against Anthropic's documentation, 2026-12-12): the agents need this repository's checkout and a local test copy of the site, which already exist in the Claude Code cloud sessions, so a small loop on the Messages API is the least to own. Claude Managed Agents (Anthropic hosts the loop and a sandbox; beta; bills session time on top of tokens; agents become stored objects in the Console) is the right move only if runs should later happen on a schedule without a Claude Code session. The Agent SDK is Claude Code as a library, which would duplicate what the threads already do on the subscription.

## Running

```bash
cd tools/qa-agents && npm ci
node run.ts list
node run.ts security-review --scope "Sign-up, invitations and sessions: src/server/auth*, src/pages/api/auth, src/pages/invite" 
node run.ts regression-check --scope "Base branch: origin/claude/project-thread-jysov3. Area: Demos."
node run.ts newcomer-test --target http://localhost:4321 --scope "You are a producer in Birmingham with invitation code X. Goal: join and get a profile visible in World."
node run.ts usage
```

Add `--dry-run` to see the caps without sending anything. Write the scope like a brief to a colleague: the area, the files or screens to start from, and anything that cannot work in the test copy (map tiles, email delivery, Discord) so it is not reported.

Browser agents only accept a local dev server or an Opus preview URL, never `opuscollect.net`, and cannot navigate off that site. Prefer a local copy (the local QA recipe in `CLAUDE.md`: `.dev.vars`, local D1 migrations) so test accounts never land in a shared database. The cloud sessions cannot reach `workers.dev` previews unless Bogo allows that host in the environment's network settings.

## The pilot

`./pilot.sh [http://localhost:4321]` runs the first four checks: a security review of joining and access, an engineering review of Demos, then (given a local site address) a newcomer test and a mobile pass. At most $4.50 by the runs' own caps. If the newcomer needs an invitation code or a confirmation code from the local copy, put it in `PILOT_NEWCOMER_SCOPE`. Afterwards, verify the findings, report them and the cost to Bogo, and leave `pilotActive` on until he says to expand.

## Spending controls

- Every run has its own dollar cap, a turn cap and an output-token cap per message.
- Before every request the runner assumes the worst case (nothing cached, full output used) and stops if that could pass the cap. So a run ends under its cap, usually well under.
- `limits.pilotActive` in `config.json` caps everything ever spent at `$5`. Only Bogo turns it off.
- `limits.monthlyCapUsd` is `$60`, well under the $100 of included credits.
- The usage log is `usage-log.jsonl` in `/mnt/project-files/qa-agents/` (shared by all threads, with reports beside it in `reports/`). Costs there are estimates from token counts at the prices in `config.json`; the Console's usage page is the real figure. Check the price list against https://platform.claude.com/docs/en/about-claude/pricing when models change.
- Automatic reload of credits is off in the Console, so the account itself stops at zero.
- Prompt caching is on (the brief and standards are a stable prefix, and each turn reuses the conversation so far), which is what keeps a 30-turn review cheap.

Reports are not committed: this repository is public and a security report lists weaknesses. That is also why these do not run in GitHub Actions, whose logs on a public repository are public.

## The API key

The runner reads the key only from the environment variable `OPUS_QA_ANTHROPIC_KEY`. It is never written to a file, a log, a report or a commit, and the repository tools can only read git-tracked files, so `.dev.vars` and similar never reach the API.

Bogo sets it once, himself:
1. In the Claude Console, create a workspace for this (for example "opus-qa"), set a spend limit on it if the Console offers one, and create an API key in that workspace.
2. In the project's settings, open Environment, the cloud environment's settings (gear), and add an environment variable named exactly `OPUS_QA_ANTHROPIC_KEY` with the key as its value. It goes under environment variables, not network secrets (those cannot hold a Claude key).
3. New threads see it; threads already open do not.

Do not name it `ANTHROPIC_API_KEY`: Claude Code itself reads that name and could start billing the building work to the API credits. Anything running in this project's sessions can read an environment variable, which is acceptable because the project is private to Bogo; if that changes, rotate the key.

## Procedure for a thread

1. Finish and self-test the work as usual.
2. Run the one agent that fits, with a narrow scope. Routine checks are Sonnet agents; use an Opus review for auth, privacy, money or data-loss risk; `launch-gate` only before a release, with Bogo's OK.
3. Verify each finding yourself before acting on it or reporting it. An agent's report is a lead, not a fact.
4. Tell Bogo what the run cost, in one line.
