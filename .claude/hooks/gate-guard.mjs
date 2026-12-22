#!/usr/bin/env node
// H2 gate-guard (PreToolUse). Enforces the stage gates on writes to stage artifacts:
//  R1 an Approved stage's artifact is frozen   R2 a Blocked stage's artifact is locked
//  R3/R4 stages 5-8 may not be written until all earlier stages are valid-Approved (2-4 only warn)
// Exit 2 = block.
import { projectRoot, toRel, sameRel, inArtifact } from "./lib/paths.mjs";
import { readInput, deny, warn, startWatchdog, loadConfig, FILE_TOOLS, SHELL_TOOLS, toolFilePath } from "./lib/io.mjs";
import { readLedger, approvalStates, todayLocal } from "./lib/ledger.mjs";
import { hasWriteIndicator, mentionsPath } from "./lib/commands.mjs";

startWatchdog(8000, "gate-guard");
const input = await readInput();
const tool = input.tool_name;
if (!FILE_TOOLS.has(tool) && !SHELL_TOOLS.has(tool)) process.exit(0);

let root, config;
try {
  root = projectRoot(import.meta.url);
  config = loadConfig(import.meta.url);
} catch (e) {
  deny(`gate-guard cannot load its configuration: ${e.message}`);
}

function stageOf(rel) {
  for (const [n, st] of Object.entries(config.stages)) if (st.artifacts.some((a) => inArtifact(rel, a))) return Number(n);
  return null;
}
function exempt(rel) {
  const today = todayLocal();
  // Case-insensitive only where the filesystem is (Windows); exact match on POSIX.
  const same = process.platform === "win32" ? sameRel : (a, b) => a === b;
  return (config.exemptions || []).some((e) => same(e.path, rel) && today <= e.expires);
}

// Collect (stage, label) targets.
const targets = [];
if (FILE_TOOLS.has(tool)) {
  // Fail closed: a file-writing tool call with no usable path cannot be checked.
  const fp = toolFilePath(input);
  if (typeof fp !== "string" || !fp.trim()) deny(`${tool} without a file path cannot be checked.`);
  const rel = toRel(fp, root, input.cwd);
  if (!rel) process.exit(0); // outside the project: not this hook's concern
  const s = stageOf(rel);
  if (s && !exempt(rel)) targets.push({ stage: s, label: rel });
} else {
  const cmd = (input.tool_input && input.tool_input.command) || "";
  if (typeof cmd !== "string") deny("malformed command input");
  if (hasWriteIndicator(cmd)) {
    for (const [n, st] of Object.entries(config.stages)) {
      const hit = st.artifacts.find((a) => mentionsPath(cmd, a));
      if (hit) targets.push({ stage: Number(n), label: hit });
    }
    // Package-manager installs rewrite package.json implicitly.
    if (/\b(npm|yarn|pnpm)\b[^|;&\n]*\b(install|i|add|uninstall|remove|update)\b/i.test(cmd) && !targets.some((t) => t.label === "package.json")) {
      targets.push({ stage: 5, label: "package.json (package install)" });
    }
  }
}
if (targets.length === 0) process.exit(0);

const led = readLedger(root, config);
const hardNeeded = targets.some((t) => t.stage >= config.hardBlockFromStage);
if (!led.ok) {
  if (hardNeeded) deny(`stage gates cannot be checked: ${led.error}. Writes to stage ${config.hardBlockFromStage}+ artifacts are blocked until the ledger is valid.`);
  warn("PreToolUse", `ledger unavailable (${led.error}); stage gates not checked for ${targets.map((t) => t.label).join(", ")}.`);
  process.exit(0);
}
const states = approvalStates(root, config, led.parsed);
const warnings = [];
for (const t of targets) {
  const row = led.parsed.rows[t.stage - 1];
  const st = states[t.stage];
  if (st.valid) {
    deny(`stage ${t.stage} (${config.stages[t.stage].name}) is Approved; ${t.label} is frozen. To change it, the Orchestrator must first reopen the stage (the human then re-approves).`);
  }
  if (row.status === "Blocked") deny(`stage ${t.stage} is Blocked; ${t.label} is locked until the block is resolved.`);
  const missing = [];
  for (let e = 1; e < t.stage; e++) if (!states[e].valid) missing.push(e);
  if (missing.length) {
    const msg = `stage ${t.stage} work on ${t.label} while stage(s) ${missing.join(", ")} are not valid-Approved`;
    if (t.stage >= config.hardBlockFromStage) deny(`${msg}. Stages ${config.hardBlockFromStage}-8 cannot be written until all earlier stages are human-approved in docs/approvals.md.`);
    warnings.push(msg);
  }
}
if (warnings.length) warn("PreToolUse", `WARNING: ${warnings.join("; ")}.`);
process.exit(0);
