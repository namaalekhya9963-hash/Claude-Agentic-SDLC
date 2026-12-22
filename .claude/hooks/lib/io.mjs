// Hook I/O: read stdin JSON, decisions, watchdog, config loading, edit simulation.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { hooksDir } from "./paths.mjs";

const MAX_STDIN = 8 * 1024 * 1024;

/** Exit code 2 after this many ms, so a hung guard blocks instead of failing open. */
export function startWatchdog(ms = 8000, label = "guard", exitCode = 2) {
  const t = setTimeout(() => {
    process.stderr.write(`[sdlc-hook] ${label} watchdog expired after ${ms} ms; exiting ${exitCode}.\n`);
    process.exit(exitCode);
  }, ms);
  t.unref();
  return t;
}

export async function readStdin() {
  const chunks = [];
  let size = 0;
  for await (const c of process.stdin) {
    size += c.length;
    if (size > MAX_STDIN) throw new Error("hook input too large");
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Parse the hook input. Malformed input exits 2 (guards fail closed). */
export async function readInput() {
  let text;
  try {
    text = await readStdin();
  } catch (e) {
    deny(`cannot read hook input: ${e.message}`);
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    deny("malformed hook input (not JSON)");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) deny("malformed hook input (not an object)");
  return data;
}

export function deny(reason) {
  process.stderr.write(`[sdlc-hook] BLOCKED: ${reason}\n`);
  process.exit(2);
}

export function ask(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "ask",
        permissionDecisionReason: `[sdlc-hook] ${reason}`,
      },
    }) + "\n",
  );
  process.exit(0);
}

export function warn(event, text) {
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: `[sdlc-hook] ${text}` } }) + "\n",
  );
}

export function loadConfig(metaUrl) {
  const dir = hooksDir(metaUrl);
  const base = path.basename(dir) === "lib" ? path.dirname(dir) : dir;
  const file = path.join(base, "hooks.config.json");
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new Error(`cannot load hooks.config.json: ${e.message}`);
  }
  if (!cfg || typeof cfg !== "object" || !cfg.stages || !cfg.ledgerPath) throw new Error("hooks.config.json is invalid");
  return cfg;
}

/** Who is calling: orchestrator, other agent, or the plain main session. */
export function callerOf(input) {
  const type = typeof input.agent_type === "string" ? input.agent_type : null;
  const id = typeof input.agent_id === "string" ? input.agent_id : null;
  if (type === "orchestrator-agent") return { kind: "orchestrator", type, id };
  if (type || id) return { kind: "other", type, id };
  return { kind: "main", type: null, id: null };
}

export const FILE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
export const SHELL_TOOLS = new Set(["Bash", "PowerShell"]);

export function toolFilePath(input) {
  const ti = input.tool_input || {};
  return ti.file_path || ti.notebook_path || ti.path || null;
}

/**
 * Simulate the content a file tool would produce. Returns {ok, text} or {ok:false, error}.
 * NotebookEdit is not simulated.
 */
export function proposedContent(toolName, toolInput, current) {
  const ti = toolInput || {};
  const applyOne = (text, e) => {
    if (typeof e.old_string !== "string" || typeof e.new_string !== "string") return null;
    const variants = [[e.old_string, e.new_string]];
    if (text.includes("\r\n")) {
      variants.push([e.old_string.replace(/\r?\n/g, "\r\n"), e.new_string.replace(/\r?\n/g, "\r\n")]);
    }
    for (const [o, n] of variants) {
      if (o === "") return null;
      const count = text.split(o).length - 1;
      if (count === 0) continue;
      if (count > 1 && !e.replace_all) return null;
      return e.replace_all ? text.split(o).join(n) : text.replace(o, () => n);
    }
    return null;
  };
  if (toolName === "Write") {
    return typeof ti.content === "string" ? { ok: true, text: ti.content } : { ok: false, error: "Write without content" };
  }
  if (toolName === "Edit") {
    if (current == null) return { ok: false, error: "target file does not exist" };
    const out = applyOne(current, ti);
    return out == null ? { ok: false, error: "edit cannot be simulated (old_string missing or not unique)" } : { ok: true, text: out };
  }
  if (toolName === "MultiEdit") {
    if (current == null || !Array.isArray(ti.edits)) return { ok: false, error: "MultiEdit cannot be simulated" };
    let text = current;
    for (const e of ti.edits) {
      const out = applyOne(text, e || {});
      if (out == null) return { ok: false, error: "MultiEdit step cannot be simulated" };
      text = out;
    }
    return { ok: true, text };
  }
  return { ok: false, error: `${toolName} cannot be simulated` };
}

// ---------------------------------------------------------------- shared state primitives (H3, H4)

export const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");

/** In-project state (audit log, snapshots, fingerprint). Gitignored. */
export function stateDir(root) {
  const d = path.join(root, ".claude", "state");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Claims and locks live in the OS temp dir: the project may sit in a synced folder (OneDrive). */
export function tempDir(root, sub) {
  const key = sha256(root.replace(/\\/g, "/").toLowerCase()).slice(0, 12);
  const d = path.join(os.tmpdir(), "claude-agentic-sdlc", key, sub);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Write atomically (temp file + rename). Retries transient Windows sharing errors. */
export function atomicWriteFile(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, data);
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (e) {
      if (i >= 15 || !["EPERM", "EBUSY", "EACCES"].includes(e.code)) {
        try { fs.unlinkSync(tmp); } catch { /* ignore */ }
        throw e;
      }
      sleepSync(20);
    }
  }
}

/** Atomic exclusive create with full content visible: write a temp file, hard-link it to `file`. */
export function tryAcquireFile(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.acq`;
  fs.writeFileSync(tmp, data);
  try {
    fs.linkSync(tmp, file);
    return true;
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

export function readJsonIfExists(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

/**
 * Once-only claim for a per-event key (duplicate hook delivery). No takeover, ever: any existing
 * claim means "skip". Returns {won} or {won:false, state:"LIVE"|"DONE"|"DEAD"|"UNKNOWN"}.
 */
export function claimOnce(root, key) {
  const dir = tempDir(root, "claims");
  const file = path.join(dir, `${sha256(key).slice(0, 32)}.claim`);
  const rec = { ownerId: crypto.randomBytes(6).toString("hex"), pid: process.pid, host: os.hostname(), createdAt: Date.now(), key };
  let won;
  try {
    won = tryAcquireFile(file, JSON.stringify(rec));
  } catch {
    return { won: false, state: "UNKNOWN" };
  }
  if (won) return { won: true, file, rec };
  const cur = readJsonIfExists(file);
  if (!cur) return { won: false, state: "UNKNOWN" };
  if (cur.done) return { won: false, state: "DONE" };
  if (cur.host !== os.hostname()) return { won: false, state: "UNKNOWN" };
  return { won: false, state: pidAlive(cur.pid) ? "LIVE" : "DEAD" };
}

export function claimDone(claim) {
  if (!claim || !claim.won) return;
  try { atomicWriteFile(claim.file, JSON.stringify({ ...claim.rec, done: true, doneAt: Date.now() })); } catch { /* ignore */ }
}

/** Remove claim files older than maxAgeMs (housekeeping at SessionStart). */
export function sweepClaims(root, maxAgeMs = 24 * 3600 * 1000) {
  const dir = tempDir(root, "claims");
  for (const f of fs.readdirSync(dir)) {
    try {
      const p = path.join(dir, f);
      if (Date.now() - fs.statSync(p).mtimeMs > maxAgeMs) fs.unlinkSync(p);
    } catch { /* ignore */ }
  }
}

export function readTextIfExists(file) {
  try {
    return fs.readFileSync(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
