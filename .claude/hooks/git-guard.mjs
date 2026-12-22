#!/usr/bin/env node
// H5 git-guard (PreToolUse on Bash/PowerShell). Sensitive git/gh operations require an explicit
// human confirmation ("ask"; treated as a block in non-interactive mode). Exit 2 only on malformed input.
import { readInput, ask, startWatchdog, SHELL_TOOLS, deny } from "./lib/io.mjs";
import { gitFindings } from "./lib/commands.mjs";

startWatchdog(8000, "git-guard");
const input = await readInput();
if (!SHELL_TOOLS.has(input.tool_name)) process.exit(0);
const cmd = (input.tool_input && input.tool_input.command) || "";
if (typeof cmd !== "string") deny("malformed command input");
const found = gitFindings(cmd);
if (found.length) {
  const list = [...new Set(found.map((f) => `${f.tool} ${f.what}`))].join(", ");
  ask(`This command would run: ${list}. Commits, pushes, merges, PRs, tags, resets and remote changes need explicit human approval.`);
}
process.exit(0);
