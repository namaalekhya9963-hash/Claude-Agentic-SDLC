#!/usr/bin/env node
// H4 ledger-audit (UserPromptSubmit / Stop / SubagentStop). DETECT-ONLY: it never blocks, never
// reverts and never edits the ledger. It records snapshots and a hash-chained audit log, and reports
// changes. A change that is not in the chain of writes the ledger-guard allowed is reported as
// "unattributed" (a human edit looks exactly like this); it is never described as agent tampering.
// This is an audit aid, not a complete security boundary. Always exits 0.
// Usage: ledger-audit.mjs prompt|stop
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { projectRoot } from "./lib/paths.mjs";
import { startWatchdog, loadConfig, stateDir, tempDir, atomicWriteFile, tryAcquireFile, readJsonIfExists, sha256, sleepSync, pidAlive, claimOnce, claimDone } from "./lib/io.mjs";
import { tryParse } from "./lib/ledger.mjs";

startWatchdog(8000, "ledger-audit", 0);
const mode = process.argv[2] === "stop" ? "stop" : "prompt";
const canon = (t) => t.replace(/\r\n/g, "\n");

async function main() {
  let input = {};
  try {
    const chunks = [];
    for await (const c of process.stdin) chunks.push(c);
    input = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    input = {};
  }
  const root = projectRoot(import.meta.url);
  const config = loadConfig(import.meta.url);
  if (config.h4 && config.h4.enabled === false) return;

  const claim = input.prompt_id ? claimOnce(root, ["audit", mode, input.hook_event_name, input.prompt_id, input.agent_id || ""].join("|")) : null;
  if (claim && !claim.won) return; // duplicate delivery of the same event

  const lock = acquireLock(root);
  if (!lock) return;
  try {
    const notes = audit(root, config);
    if (notes.length) emit(notes);
  } finally {
    releaseLock(lock);
    claimDone(claim);
  }
}

// ---------------------------------------------------------------- lock (OS temp dir)
function acquireLock(root) {
  const file = path.join(tempDir(root, "locks"), "ledger-audit.lock");
  const rec = JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now() });
  for (let i = 0; i < 40; i++) {
    if (tryAcquireFile(file, rec)) return file;
    const cur = readJsonIfExists(file);
    // Only a lock whose owner is a dead local process, and old, is removed (atomic rename, then delete).
    if (cur && cur.host === os.hostname() && !pidAlive(cur.pid) && Date.now() - cur.at > 10000) {
      const away = `${file}.stale.${process.pid}`;
      try { fs.renameSync(file, away); fs.unlinkSync(away); } catch { /* another process won */ }
      continue;
    }
    sleepSync(50);
  }
  return null;
}
function releaseLock(file) {
  try { fs.unlinkSync(file); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- audit
function audit(root, config) {
  const dir = stateDir(root);
  const snapDir = path.join(dir, "snapshots");
  fs.mkdirSync(snapDir, { recursive: true });
  const stFile = path.join(dir, "audit-state.json");
  const logFile = path.join(dir, "ledger-audit.jsonl");
  const notes = [];

  let text = null;
  try { text = fs.readFileSync(path.join(root, config.ledgerPath), "utf8"); } catch { /* missing */ }
  const state = readJsonIfExists(stFile) || {};
  const log = loadLog(logFile, notes);

  const append = (entry) => {
    const prev = log.length ? log[log.length - 1].hash : "GENESIS";
    const body = { seq: log.length + 1, at: new Date().toISOString(), mode, ...entry, prev };
    body.hash = sha256(prev + JSON.stringify({ ...body, hash: undefined }));
    log.push(body);
    fs.appendFileSync(logFile, JSON.stringify(body) + "\n");
  };

  if (text === null) {
    if (state.lastSha !== "MISSING") {
      append({ kind: "ledger-missing" });
      notes.push(`${config.ledgerPath} is missing.`);
    }
    state.lastSha = "MISSING";
    state.turnStartSha = "MISSING";
    atomicWriteFile(stFile, JSON.stringify(state));
    return notes;
  }
  const cur = sha256(canon(text));
  const chain = new Set(readChain(path.join(dir, "ledger-chain.jsonl")));
  const prev = mode === "stop" ? state.turnStartSha || state.lastSha : state.lastSha;

  if (!prev) {
    append({ kind: "baseline", sha: cur });
  } else if (prev !== cur) {
    const prevText = readSnapshot(snapDir, prev);
    const diff = prevText === null ? null : approvalDiff(prevText, text);
    const attributed = chain.has(cur);
    const where = mode === "stop" ? "during this turn" : "since the last turn";
    if (attributed && (!diff || diff.approval.length === 0)) {
      append({ kind: "agent-write", sha: cur, prevSha: prev, attributed: true, changes: diff ? diff.all : [] });
      if (diff && diff.all.length) notes.push(`Ledger changed ${where} by a write the ledger-guard allowed: ${diff.all.join("; ")}.`);
    } else {
      append({ kind: "unattributed-change", sha: cur, prevSha: prev, attributed, approvalFields: diff ? diff.approval : "unknown (no snapshot)", changes: diff ? diff.all : [] });
      const af = diff && diff.approval.length ? ` Approval fields changed: ${diff.approval.join("; ")}.` : "";
      notes.push(
        `Ledger changed ${where} outside the recorded agent write chain (unattributed).${af} This is expected if you edited docs/approvals.md yourself. ` +
          `The Orchestrator should report it, ask you to confirm it, and record that in the Change Log. Nothing was reverted.`,
      );
    }
  }
  writeSnapshot(snapDir, cur, text);
  state.lastSha = cur;
  if (mode === "prompt") state.turnStartSha = cur;
  atomicWriteFile(stFile, JSON.stringify(state));
  return notes;
}

function loadLog(file, notes) {
  let lines = [];
  try { lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean); } catch { return []; }
  const out = [];
  let prev = "GENESIS";
  for (const [i, l] of lines.entries()) {
    let e;
    try { e = JSON.parse(l); } catch { e = null; }
    if (!e || e.prev !== prev || e.hash !== sha256(prev + JSON.stringify({ ...e, hash: undefined }))) {
      notes.push(`The audit log chain does not verify at entry ${i + 1} (the log was edited, truncated or corrupted). Entries are kept; nothing was changed.`);
      break;
    }
    out.push(e);
    prev = e.hash;
  }
  return out;
}

function readChain(file) {
  try {
    return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).sha256);
  } catch {
    return [];
  }
}

function readSnapshot(dir, sha) {
  try { return fs.readFileSync(path.join(dir, `${sha.slice(0, 32)}.md`), "utf8"); } catch { return null; }
}
function writeSnapshot(dir, sha, text) {
  const f = path.join(dir, `${sha.slice(0, 32)}.md`);
  if (!fs.existsSync(f)) atomicWriteFile(f, text);
  const files = fs.readdirSync(dir).filter((x) => x.endsWith(".md")).map((x) => ({ x, t: fs.statSync(path.join(dir, x)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const old of files.slice(30)) { try { fs.unlinkSync(path.join(dir, old.x)); } catch { /* ignore */ } }
}

/** Compare two ledger versions. approval = status/approver/date changes; all = everything notable. */
function approvalDiff(a, b) {
  const A = tryParse(a);
  const B = tryParse(b);
  if (!A.ok || !B.ok) return { approval: [], all: [B.ok ? "previous ledger was not parseable" : "current ledger is not parseable"] };
  const approval = [];
  const all = [];
  for (let i = 0; i < 8; i++) {
    const x = A.parsed.rows[i];
    const y = B.parsed.rows[i];
    if (!y) continue;
    const bits = [];
    if (x.status !== y.status) bits.push(`status ${x.status} -> ${y.status}`);
    if (x.approver !== y.approver) bits.push(`approver "${x.approver}" -> "${y.approver}"`);
    if (x.date !== y.date) bits.push(`date "${x.date}" -> "${y.date}"`);
    if (bits.length) {
      const msg = `stage ${y.n}: ${bits.join(", ")}`;
      all.push(msg);
      if (x.approver !== y.approver || x.date !== y.date || x.status === "Approved" || y.status === "Approved") approval.push(msg);
    } else if (x.notes !== y.notes) all.push(`stage ${y.n}: notes edited`);
  }
  if (B.parsed.baselines.length !== A.parsed.baselines.length) all.push("baselines changed");
  if (B.parsed.log.length !== A.parsed.log.length) all.push("change log changed");
  return { approval, all };
}

function emit(notes) {
  const text = `[sdlc-hook] LEDGER AUDIT (detect-only): ${notes.join(" ")}`;
  if (mode === "prompt") {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: text } }) + "\n");
  } else {
    process.stdout.write(JSON.stringify({ systemMessage: text }) + "\n");
  }
}

try {
  await main();
} catch (e) {
  process.stderr.write(`[sdlc-hook] ledger-audit error (ignored, never blocks): ${e.message}\n`);
}
process.exit(0);
