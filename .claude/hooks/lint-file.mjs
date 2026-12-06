// PostToolUse hook for Edit and Write (.claude/settings.json).
// Runs oxlint on the one file Claude just changed and, if it has errors, sends them
// back right away (exit 2) instead of waiting for lefthook or CI. It never fixes the
// file itself: rewriting it behind Claude's back would make its next Edit miss.
// Warnings are ignored (--quiet). ESLint is left to lefthook and `checks`: too slow per edit.
import { spawnSync } from "node:child_process";
import path from "node:path";

const MAX_LINES = 40;

let raw = "";
for await (const chunk of process.stdin) raw += chunk;

let file = "";
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
try {
  const input = JSON.parse(raw || "{}");
  file = String(input.tool_input?.file_path ?? "");
} catch {
  process.exit(0);
}
if (!/\.(c|m)?[jt]sx?$/.test(file)) process.exit(0);

const rel = path.relative(root, path.resolve(root, file));
if (rel.startsWith("..") || path.isAbsolute(rel)) process.exit(0);
if (/(^|[\\/])(node_modules|generated|\.next|\.claude[\\/]worktrees)([\\/]|$)/.test(rel)) process.exit(0);

const oxlint = path.join(root, "node_modules", "oxlint", "bin", "oxlint");
const result = spawnSync(process.execPath, [oxlint, "--quiet", rel], { cwd: root, encoding: "utf8" });
if (result.error || result.status === 0) process.exit(0);

const text = `${result.stdout ?? ""}${result.stderr ?? ""}`;
// The file is in a path oxlint ignores (e.g. `.claude/`): nothing to report.
if (/No files found to lint/i.test(text)) process.exit(0);

const output = text.trim().split(/\r?\n/);
const shown = output.slice(0, MAX_LINES).join("\n");
const more = output.length > MAX_LINES ? `\n… ${output.length - MAX_LINES} more lines` : "";
process.stderr.write(`oxlint found errors in ${rel}. Fix them:\n\n${shown}${more}\n`);
process.exit(2);
