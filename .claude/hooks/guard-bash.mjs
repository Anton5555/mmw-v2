// PreToolUse hook for Bash and PowerShell (.claude/settings.json).
// Blocks the commands CLAUDE.md forbids, so the rules hold in every session and
// subagent, not only when the model remembers them:
//   - database resets and data-losing schema syncs (a past MAM repair lost reviews),
//   - destructive SQL sent straight to a database,
//   - pushing to master, skipping git hooks, merging PRs or enabling auto-merge.
// Exit 2 blocks the command and shows the reason to Claude. Anything unexpected
// (unreadable input, git not available) lets the command through.
import { spawnSync } from "node:child_process";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;

let command = "";
let cwd = process.cwd();
try {
  const input = JSON.parse(raw || "{}");
  command = String(input.tool_input?.command ?? "");
  cwd = input.cwd || process.env.CLAUDE_PROJECT_DIR || cwd;
} catch {
  process.exit(0);
}
if (!command.trim()) process.exit(0);

// Text that is data, not a command (heredoc bodies such as commit messages, quoted
// strings) must not trigger a rule. Drop heredoc bodies, then swap each quoted
// string for a placeholder so its `;` or `|` cannot split a statement. Quoted
// contents are kept per statement for the SQL rule, which needs `psql -c '...'`.
const quoted = [];
const masked = command
  .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, "")
  .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (q) => `__Q${quoted.push(q) - 1}__`);

// One entry per shell statement, so `git add . && git push` checks the push.
// Leading `VAR=value` assignments are dropped so each statement starts with its program.
const segments = masked
  .split(/&&|\|\||[;\n|]/)
  .map((s) => s.trim().replace(/^(\w+=\S*\s+)+/, ""))
  .filter(Boolean);

const quotedIn = (seg) =>
  [...seg.matchAll(/__Q(\d+)__/g)].map((m) => quoted[Number(m[1])]).join(" ");

function block(reason) {
  process.stderr.write(
    `Blocked by .claude/hooks/guard-bash.mjs: ${reason}\n` +
      `If the user explicitly asked for this, tell them the hook blocked it and let them run it themselves.\n`,
  );
  process.exit(2);
}

function currentBranch() {
  const r = spawnSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "";
}

const isMaster = (ref) => /^\+?(refs\/heads\/)?master$/.test(ref);

for (const seg of segments) {
  // --- Database -------------------------------------------------------------
  if (/\bmigrate\s+reset\b/.test(seg)) {
    block("`prisma migrate reset` wipes the database. CLAUDE.md: do not reset or scrub a database unless the user asks.");
  }
  if (/\bdb\s+push\b|\bdb:push\b/.test(seg)) {
    block("`db push` is not allowed. Use `pnpm db:migrate:create <name>`, review the SQL, then `pnpm db:migrate:deploy` locally.");
  }
  if (/--force-reset\b|--accept-data-loss\b/.test(seg)) {
    block("`--force-reset` / `--accept-data-loss` can destroy data.");
  }
  if (/\bpnpm\s+(run\s+)?db:migrate(\s|$)/.test(seg) || (/\bmigrate\s+dev\b/.test(seg) && !/--create-only\b/.test(seg))) {
    block("`prisma migrate dev` can reset the local database on drift. Use `pnpm db:migrate:create <name>` (create-only), review the SQL, then `pnpm db:migrate:deploy`.");
  }
  if (
    /\b(psql|pg_restore|db\s+execute)\b/.test(seg) &&
    /\b(drop|truncate)\b|\bdelete\s+from\b/i.test(`${seg} ${quotedIn(seg)}`)
  ) {
    block("destructive SQL (DROP / TRUNCATE / DELETE FROM) sent straight to a database.");
  }

  // --- Git and GitHub -------------------------------------------------------
  if (/\bgit\b/.test(seg) && /(^|\s)(--no-verify|-n)(\s|$)/.test(seg) && /\b(commit|push)\b/.test(seg)) {
    // `-n` is --no-verify for commit; for push it means --dry-run, which is harmless.
    if (/--no-verify/.test(seg) || /\bcommit\b/.test(seg)) {
      block("skipping git hooks (`--no-verify`). Fix what the lefthook hook reports instead.");
    }
  }
  if (/\bgh\s+pr\s+merge\b/.test(seg)) {
    block("merging a PR (or enabling auto-merge). The user always merges.");
  }

  const push = seg.match(/\bgit\s+(?:-C\s+\S+\s+)?push\b(.*)$/);
  if (push) {
    const args = push[1].trim().split(/\s+/).filter(Boolean);
    if (args.some((a) => a === "--all" || a === "--mirror")) {
      block("`git push --all/--mirror` would push master.");
    }
    const positional = args.filter((a) => !a.startsWith("-"));
    // positional[0] is the remote, the rest are refspecs.
    const refspecs = positional.slice(1);
    const targets = refspecs.map((r) => (r.includes(":") ? r.split(":").pop() : r));
    if (targets.some(isMaster)) block("pushing to `master`. Every change goes through a PR the user merges.");
    if (refspecs.length === 0 && isMaster(currentBranch())) {
      block("you are on `master`; a bare `git push` would push to it. Create a branch first.");
    }
  }
}

process.exit(0);
