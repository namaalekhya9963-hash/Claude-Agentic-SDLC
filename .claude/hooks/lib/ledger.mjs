 // Parser, hashing and change rules for docs/approvals.md.
// Agents may never write Approved, an approver or an approval date.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const STATUSES = ["Not Started", "Draft", "Awaiting Approval", "Approved", "Changes Requested", "Blocked"];
export const AGENT_SETTABLE = ["Draft", "Awaiting Approval", "Changes Requested", "Blocked"];

const LEDGER_HEAD = ["#", "Stage", "Agent", "Document", "Status", "Approver", "Approval Date", "Notes"];
const BASE_HEAD = ["#", "Stage", "Artifact hashed", "SHA-256 (first 16 characters)", "Recorded On"];
const LOG_HEAD = ["Date", "Event", "Detail"];

const norm = (t) => t.replace(/\r\n/g, "\n");

function cells(line) {
  const s = line.trim();
  if (!s.startsWith("|") || !s.endsWith("|")) return null;
  return s.slice(1, -1).split("|").map((c) => c.trim());
}

function readTable(lines, heading, head) {
  const start = lines.findIndex((l) => l.trim() === heading);
  if (start < 0) throw new Error(`section "${heading}" missing`);
  let i = start + 1;

  while (i < lines.length && !lines[i].trim().startsWith("|")) {
    if (lines[i].trim().startsWith("## ")) {
      throw new Error(`table under "${heading}" missing`);
    }
    i++;
  }

  const header = cells(lines[i] || "");
  if (!header || header.join("\u0000") !== head.join("\u0000")) {
    throw new Error(`header of "${heading}" is not as expected`);
  }

  const sep = cells(lines[i + 1] || "");
  if (!sep || !sep.every((c) => /^:?-{3,}:?$/.test(c))) {
    throw new Error(`separator of "${heading}" is missing`);
  }

  const rows = [];
  for (let j = i + 2; j < lines.length; j++) {
    const c = cells(lines[j]);
    if (!c) break;
    if (c.length !== head.length) {
      throw new Error(`row ${j + 1} of "${heading}" has ${c.length} columns, expected ${head.length}`);
    }
    rows.push({ line: j, cells: c });
  }
  return rows;
}

export function parseLedger(text) {
  const lines = norm(text).split("\n");
  const ledgerRows = readTable(lines, "## Approval Ledger", LEDGER_HEAD);
  const baseRows = readTable(lines, "## Validated Baselines", BASE_HEAD);
  const logRows = readTable(lines, "## Change Log", LOG_HEAD);

  const rows = ledgerRows.map((r) => {
    const [n, stage, agent, document, status, approver, date, notes] = r.cells;
    return { n: Number(n), nRaw: n, stage, agent, document, status, approver, date, notes };
  });

  rows.forEach((r, idx) => {
    if (r.n !== idx + 1) throw new Error(`ledger row ${idx + 1} has stage number "${r.nRaw}"`);
    if (!STATUSES.includes(r.status)) throw new Error(`stage ${r.n}: unknown status "${r.status}"`);
  });

  if (rows.length !== 8) throw new Error(`ledger has ${rows.length} rows, expected 8`);

  const blank = (c) => c.every((x) => x === "");
  const baselines = baseRows
    .filter((r) => !blank(r.cells))
    .map((r) => ({
      n: Number(r.cells[0]),
      stage: r.cells[1],
      artifact: r.cells[2],
      hash: r.cells[3],
      recordedOn: r.cells[4],
      raw: r.cells.join("|")
    }));

  const log = logRows
    .filter((r) => !blank(r.cells))
    .map((r) => ({
      date: r.cells[0],
      event: r.cells[1],
      detail: r.cells[2],
      raw: r.cells.join("|")
    }));

  const skip = new Set([...ledgerRows, ...baseRows, ...logRows].map((r) => r.line));
  const frame = lines.filter((_, i) => !skip.has(i)).join("\n");

  return { rows, baselines, log, frame };
}

export function tryParse(text) {
  try {
    return { ok: true, parsed: parseLedger(text) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export function readLedger(root, config) {
  const file = path.join(root, config.ledgerPath);
  let text;

  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    return {
      ok: false,
      error: e.code === "ENOENT"
        ? `${config.ledgerPath} is missing`
        : `cannot read ${config.ledgerPath}: ${e.message}`
    };
  }

  const r = tryParse(text);
  return r.ok
    ? { ok: true, text, parsed: r.parsed }
    : { ok: false, error: `${config.ledgerPath} is malformed: ${r.error}` };
}

// ---------------------------------------------------------------- hashing

function walk(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const e of entries) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
}

/** Files making up a stage's artifact, as sorted project-relative POSIX paths. */
export function artifactFiles(root, config, stage) {
  const st = config.stages[String(stage)];
  if (!st) throw new Error(`unknown stage ${stage}`);

  const files = [];
  for (const a of st.artifacts) {
    if (a.endsWith("/")) {
      const abs = [];
      walk(path.join(root, a), abs);
      for (const f of abs) {
        files.push(path.relative(root, f).split(path.sep).join("/"));
      }
    } else if (fs.existsSync(path.join(root, a))) {
      files.push(a);
    }
  }

  return files.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
}

/** Canonical SHA-256 (hex) of a stage artifact, or null when it does not exist. CRLF is normalised. */
export function computeStageHash(root, config, stage) {
  const files = artifactFiles(root, config, stage);
  if (files.length === 0) return null;

  const h = crypto.createHash("sha256");
  for (const f of files) {
    const bytes = fs.readFileSync(path.join(root, f));
    const content = bytes.toString("latin1").replace(/\r\n/g, "\n");
    const fh = crypto.createHash("sha256")
      .update(Buffer.from(content, "latin1"))
      .digest("hex");
    h.update(`${f}\t${fh}\n`);
  }
  return h.digest("hex");
}

// ---------------------------------------------------------------- approval validity

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function todayLocal(now = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const BAD_APPROVER = /claude|orchestrator|agent|anthropic|assistant|copilot|^(ai|bot|n\/a|tbd|none|human)$/i;

export function approverProblem(name) {
  if (!name || !name.trim()) return "approver is blank";
  if (BAD_APPROVER.test(name.trim())) return `approver "${name}" is not a person`;
  return null;
}

/** Per-stage state: {status, fieldsValid, problem, baseline, valid}. */
export function approvalStates(root, config, parsed, now = new Date()) {
  const today = todayLocal(now);
  const out = {};

  for (const r of parsed.rows) {
    const s = {
      n: r.n,
      status: r.status,
      fieldsValid: false,
      problem: null,
      baseline: "none",
      valid: false
    };

    if (r.status === "Approved") {
      s.problem = approverProblem(r.approver);
      if (!s.problem && !isRealDate(r.date)) {
        s.problem = "approval date is not YYYY-MM-DD";
      }
      if (!s.problem && r.date > today) {
        s.problem = "approval date is in the future";
      }

      s.fieldsValid = !s.problem;

      if (s.fieldsValid) {
        const b = parsed.baselines.find((x) => x.n === r.n);
        if (b) {
          const h = computeStageHash(root, config, r.n);
          s.baseline = h && h.slice(0, 16) === b.hash ? "match" : "mismatch";
          if (s.baseline === "mismatch") {
            s.problem = "artifact changed after approval (baseline mismatch)";
          }
        }
        s.valid = s.baseline !== "mismatch";
      }
    }

    out[r.n] = s;
  }

  return out;
}

/** Lowest stage that is not valid-Approved, or 9 if all are. */
export function nextEligibleStage(states) {
  for (let n = 1; n <= 8; n++) {
    if (!states[n].valid) return n;
  }
  return 9;
}

// ---------------------------------------------------------------- change rules

/**
 * Validate a proposed ledger change (oldText -> newText) for a caller who is permitted to
 * write the ledger at all. Returns {ok, reasons}. `now` is injectable for tests.
 */
export function checkLedgerChange({ oldText, newText, root, config, now = new Date() }) {
  const reasons = [];
  const o = tryParse(oldText);

  if (!o.ok) {
    return { ok: false, reasons: [`current ledger is malformed: ${o.error}`] };
  }

  const n = tryParse(newText);
  if (!n.ok) {
    return { ok: false, reasons: [`proposed ledger is malformed: ${n.error}`] };
  }

  const A = o.parsed;
  const B = n.parsed;

  if (A.frame !== B.frame) {
    reasons.push("the Rules, headings and explanatory text are immutable");
  }

  const today = todayLocal(now);
  const newStates = approvalStates(root, config, B, now);

  for (let i = 0; i < 8; i++) {
    const a = A.rows[i];
    const b = B.rows[i];
    const tag = `stage ${a.n}`;

    if (a.stage !== b.stage || a.agent !== b.agent || a.document !== b.document) {
      reasons.push(`${tag}: Stage, Agent and Document columns are immutable`);
    }

    const statusChanged = a.status !== b.status;

    if (b.status === "Approved") {
      if (statusChanged) reasons.push(`${tag}: agents may never write Approved`);
      if (a.approver !== b.approver || a.date !== b.date) {
        reasons.push(`${tag}: agents may never change the approver or approval date of an Approved row`);
      }
    } else {
      if (b.approver !== a.approver && b.approver !== "") {
        reasons.push(`${tag}: agents may never write an approver`);
      }
      if (b.date !== a.date && b.date !== "") {
        reasons.push(`${tag}: agents may never write an approval date`);
      }
    }

    if (statusChanged && b.status !== "Approved") {
      if (b.status === "Not Started") {
        reasons.push(`${tag}: cannot reset a stage to Not Started`);
      } else if (!AGENT_SETTABLE.includes(b.status)) {
        reasons.push(`${tag}: status "${b.status}" is not agent-settable`);
      } else if (b.status === "Draft" || b.status === "Awaiting Approval") {
        for (let e = 1; e < a.n; e++) {
          if (!newStates[e].valid) {
            reasons.push(`${tag}: cannot move to ${b.status} while stage ${e} is not valid-Approved`);
            break;
          }
        }
      }
    }
  }

  // Baselines: existing rows immutable; delete only for stages no longer Approved; add only when valid.
  const oldBase = new Map(A.baselines.map((x) => [x.n, x]));
  const newBase = new Map();

  for (const x of B.baselines) {
    if (newBase.has(x.n)) reasons.push(`stage ${x.n}: more than one baseline row`);
    newBase.set(x.n, x);
  }

  for (const [stage, ob] of oldBase) {
    const nb = newBase.get(stage);
    if (!nb) {
      if (B.rows[stage - 1] && B.rows[stage - 1].status === "Approved") {
        reasons.push(`stage ${stage}: baseline row of an Approved stage cannot be deleted`);
      }
    } else if (nb.raw !== ob.raw) {
      reasons.push(`stage ${stage}: existing baseline rows are immutable`);
    }
  }

  for (const [stage, nb] of newBase) {
    if (oldBase.has(stage)) continue;

    const row = B.rows[stage - 1];
    if (!row || row.status !== "Approved" || !newStates[stage].fieldsValid) {
      reasons.push(`stage ${stage}: a baseline can only be added for a valid-Approved stage`);
      continue;
    }

    const h = computeStageHash(root, config, stage);
    if (!h || h.slice(0, 16) !== nb.hash) {
      reasons.push(`stage ${stage}: baseline hash does not equal the freshly computed hash`);
    }
    if (!isRealDate(nb.recordedOn) || nb.recordedOn > today) {
      reasons.push(`stage ${stage}: baseline Recorded On is not a valid date`);
    }
  }

  // Change log: append only.
  if (B.log.length < A.log.length || A.log.some((x, i) => B.log[i].raw !== x.raw)) {
    reasons.push("the Change Log is append-only");
  } else {
    for (const x of B.log.slice(A.log.length)) {
      if (!isRealDate(x.date)) {
        reasons.push("Change Log entries need a YYYY-MM-DD date");
      }
    }
  }

  return { ok: reasons.length === 0, reasons };
}