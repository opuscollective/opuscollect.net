// Read-only tools over the repository. Only git-tracked files are visible, so local secrets
// (.dev.vars, .env, node_modules, build output) can never be sent to the API.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type Anthropic from "@anthropic-ai/sdk";

const MAX_LINES = 400;
const MAX_CHARS = 24_000;

export const repoToolDefs: Anthropic.Beta.BetaTool[] = [
  {
    name: "list_files",
    description: "List tracked files under a directory of the repository (for example src/server). Returns paths, one per line.",
    input_schema: { type: "object", properties: { dir: { type: "string" } }, required: ["dir"], additionalProperties: false },
  },
  {
    name: "read_file",
    description: `Read a tracked file. Returns up to ${MAX_LINES} numbered lines starting at start_line (default 1). Ask again with a later start_line for more.`,
    input_schema: {
      type: "object",
      properties: { path: { type: "string" }, start_line: { type: "integer" } },
      required: ["path"], additionalProperties: false,
    },
  },
  {
    name: "search",
    description: "Search tracked files with an extended regular expression (git grep -E). Optional dir narrows it. Returns path:line:text, at most 80 matches.",
    input_schema: {
      type: "object",
      properties: { pattern: { type: "string" }, dir: { type: "string" } },
      required: ["pattern"], additionalProperties: false,
    },
  },
  {
    name: "diff",
    description: "Show what the current branch changed against a base branch or commit. Without path: the list of changed files. With path: the diff of that file.",
    input_schema: {
      type: "object",
      properties: { base: { type: "string" }, path: { type: "string" } },
      required: ["base"], additionalProperties: false,
    },
  },
];

export function makeRepoTools(root: string) {
  const git = (args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  const safe = (p: string) => {
    const rel = path.normalize(String(p ?? "")).replace(/^\.\/+/, "");
    if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("Path must stay inside the repository.");
    return rel === "" ? "." : rel;
  };
  const clip = (s: string) => (s.length > MAX_CHARS ? s.slice(0, MAX_CHARS) + "\n[cut: too long, narrow the request]" : s);

  return async function run(name: string, input: any): Promise<string> {
    if (name === "list_files") {
      const out = git(["ls-files", "--", safe(input.dir)]);
      return clip(out || "(no tracked files there)");
    }
    if (name === "read_file") {
      const rel = safe(input.path);
      try { git(["ls-files", "--error-unmatch", "--", rel]); } catch { throw new Error("Not a tracked file: " + rel); }
      const lines = fs.readFileSync(path.join(root, rel), "utf8").split("\n");
      const start = Math.max(1, Number(input.start_line) || 1);
      const slice = lines.slice(start - 1, start - 1 + MAX_LINES).map((l, i) => `${start + i}\t${l}`).join("\n");
      const more = start - 1 + MAX_LINES < lines.length ? `\n[${lines.length} lines in total; continue from start_line ${start + MAX_LINES}]` : "";
      return clip(slice) + more;
    }
    if (name === "search") {
      let out = "";
      try { out = git(["grep", "-n", "-I", "-E", "-e", String(input.pattern), "--", safe(input.dir ?? ".")]); }
      catch (e: any) { if (e.status === 1) return "(no matches)"; throw new Error("Search failed: bad pattern?"); }
      const lines = out.split("\n").filter(Boolean);
      return clip(lines.slice(0, 80).map((l) => l.slice(0, 300)).join("\n")) + (lines.length > 80 ? `\n[${lines.length} matches; showing 80]` : "");
    }
    if (name === "diff") {
      const base = String(input.base);
      if (!/^[\w./-]+$/.test(base)) throw new Error("Bad base name.");
      if (!input.path) return clip(git(["diff", "--stat", base + "...HEAD"]));
      return clip(git(["diff", base + "...HEAD", "--", safe(input.path)]));
    }
    throw new Error("Unknown tool " + name);
  };
}
