// SubagentStop hook for the `implementer` agent (.claude/agents/implementer.md).
// Runs `pnpm typecheck` when the implementer tries to finish. On errors it exits 2,
// which sends the errors back to the implementer and keeps it working.
// If it was already sent back once (stop_hook_active), it lets it stop: the
// /feature workflow's `checks` agent reports what is still failing.
import { spawnSync } from "node:child_process";

const MAX_LINES = 60;

let raw = "";
for await (const chunk of process.stdin) raw += chunk;

let input = {};
try {
  input = JSON.parse(raw || "{}");
} catch {
  // Unreadable input: do not block.
  process.exit(0);
}

if (input.stop_hook_active) process.exit(0);

const cwd = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
const result = spawnSync("pnpm", ["typecheck"], {
  cwd,
  encoding: "utf8",
  shell: true,
});

if (result.status === 0) process.exit(0);

const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().split(/\r?\n/);
const shown = output.slice(0, MAX_LINES).join("\n");
const more = output.length > MAX_LINES ? `\n… ${output.length - MAX_LINES} more lines` : "";

process.stderr.write(
  `pnpm typecheck failed. Fix these type errors before you finish, then report back.\n\n${shown}${more}\n`,
);
process.exit(2);
