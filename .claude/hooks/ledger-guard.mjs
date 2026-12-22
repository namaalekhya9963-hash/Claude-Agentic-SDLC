#!/usr/bin/env node
// H1 ledger-guard (PreToolUse). Only an orchestrator-agent may write docs/approvals.md, and only
// within the field rules in lib/ledger.mjs. Agents can never write Approved / approver / date.
// Plain main session and every other agent: denied all ledger writes. Exit 2 = block.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { projectRoot, toRel, sameRel, isClaudeConfig } from "./lib/paths.mjs";
import { readInput, deny, startWatchdog, loadConfig, callerOf, FILE_TOOLS, SHELL_TOOLS, toolFilePath, proposedContent, readTextIfExists } from "./lib/io.mjs";
import { checkLedgerChange } from "./lib/ledger.mjs";
import { hasWriteIndicator, mentionsBasename, mentionsPath } from "./lib/commands.mjs";

startWatchdog(8000, "ledger-guard");
const input = await readInput();
const tool = input.tool_name;
if (!FILE_TOOLS.has(tool) && !SHELL_TOOLS.has(tool)) process.exit(0);

let root, config;
try {
  root = projectRoot(import.meta.url);
  config = loadConfig(import.meta.url);
} catch (e) {
  deny(`ledger-guard cannot load its configuration: ${e.message}`);
}
const caller = callerOf(input);
const ledgerAbs = path.join(root, config.ledgerPath);

function recordExpected(text, by) {
  // Chain of ledger hashes the guard allowed; ledger-audit uses it to attribute changes.
  try {
    const dir = path.join(root, ".claude", "state");
    fs.mkdirSync(dir, { recursive: true });
    const sha = crypto.createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
    fs.appendFileSync(path.join(dir, "ledger-chain.jsonl"), JSON.stringify({ at: new Date().toISOString(), sha256: sha, by }) + "\n");
  } catch {
    /* bookkeeping only */
  }
}

if (FILE_TOOLS.has(tool)) {
  // Fail closed: a file-writing tool call with no usable path cannot be checked.
  const fp = toolFilePath(input);
  if (typeof fp !== "string" || !fp.trim()) deny(`${tool} without a file path cannot be checked.`);
  const rel = toRel(fp, root, input.cwd);
  if (!rel) process.exit(0); // outside the project: not this hook's concern
  if (sameRel(rel, config.ledgerPath)) {
    if (caller.kind === "main") {
      deny(`the main session may not write ${config.ledgerPath}. Approvals are human-only; ledger status updates go through an orchestrator-agent subagent.`);
    }
    if (caller.kind === "other") deny(`agent "${caller.type || caller.id}" may not write ${config.ledgerPath}; report to the Orchestrator instead.`);
    if (tool === "NotebookEdit") deny("NotebookEdit cannot be used on the ledger.");
    const cur = readTextIfExists(ledgerAbs);
    if (cur == null) deny(`${config.ledgerPath} is missing; refusing to recreate it.`);
    const prop = proposedContent(tool, input.tool_input, cur);
    if (!prop.ok) deny(`cannot verify the ledger change: ${prop.error}`);
    const res = checkLedgerChange({ oldText: cur, newText: prop.text, root, config });
    if (!res.ok) deny(`ledger change rejected: ${res.reasons.join("; ")}`);
    recordExpected(prop.text, caller.type);
    process.exit(0);
  }
  if (isClaudeConfig(rel) && caller.kind !== "main") {
    deny(`agent "${caller.type || caller.id}" may not modify .claude/ (agents, skills, hooks, settings).`);
  }
  process.exit(0);
}

// Bash / PowerShell: best-effort text inspection.
const cmd = (input.tool_input && input.tool_input.command) || "";
if (typeof cmd !== "string") deny("malformed command input");
if (hasWriteIndicator(cmd)) {
  if (mentionsBasename(cmd, path.basename(config.ledgerPath))) {
    deny(`shell commands may not write ${config.ledgerPath}. The ledger is edited by the human, or by an orchestrator-agent subagent with the Edit tool.`);
  }
  if (caller.kind !== "main" && mentionsPath(cmd, ".claude/")) {
    deny(`agent "${caller.type || caller.id}" may not modify .claude/ through the shell.`);
  }
}
process.exit(0);
