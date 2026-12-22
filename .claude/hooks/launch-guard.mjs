#!/usr/bin/env node
// H6 launch-guard (PreToolUse on Agent/Task). A specialist may be launched only when its stage is
// the next eligible stage (the lowest stage that is not valid-Approved) and is not Blocked.
// orchestrator-agent and other agent types are not gated. Exit 2 = block.
import { projectRoot } from "./lib/paths.mjs";
import { readInput, deny, startWatchdog, loadConfig } from "./lib/io.mjs";
import { readLedger, approvalStates, nextEligibleStage } from "./lib/ledger.mjs";

startWatchdog(8000, "launch-guard");
const input = await readInput();
const tool = input.tool_name;
if (tool !== "Agent" && tool !== "Task") process.exit(0);

let root, config;
try {
  root = projectRoot(import.meta.url);
  config = loadConfig(import.meta.url);
} catch (e) {
  deny(`launch-guard cannot load its configuration: ${e.message}`);
}
const key = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const wanted = key((input.tool_input || {}).subagent_type);
const entry = Object.entries(config.stages).find(([, st]) => key(st.agent) === wanted);
if (!entry) process.exit(0); // not a stage specialist
const stage = Number(entry[0]);

const led = readLedger(root, config);
if (!led.ok) deny(`cannot launch ${entry[1].agent}: ${led.error}. Specialists cannot be launched without a valid ledger.`);
const states = approvalStates(root, config, led.parsed);
const next = nextEligibleStage(states);
if (led.parsed.rows[stage - 1].status === "Blocked") deny(`stage ${stage} (${entry[1].name}) is Blocked; ${entry[1].agent} cannot be launched.`);
if (stage !== next) {
  const why = stage < next
    ? `stage ${stage} is already Approved; reopen it (Orchestrator, then human re-approval) before relaunching ${entry[1].agent}`
    : `stage ${next} (${config.stages[next] ? config.stages[next].name : "n/a"}) must be human-approved first`;
  deny(`${entry[1].agent} (stage ${stage}) is not the next eligible stage: ${why}.`);
}
process.exit(0);
