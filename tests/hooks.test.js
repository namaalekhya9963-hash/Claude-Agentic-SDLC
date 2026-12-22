// Phase 3 hook tests (regression group 1: command and path handling).
// No dependencies. Fixture projects live in the OS temp directory (name has spaces and a hyphen on
// purpose) and are removed even when a test fails. The real project files are never written.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS_SRC = path.join(REPO, ".claude", "hooks");
const lib = (n) => import(pathToFileURL(path.join(HOOKS_SRC, "lib", n)).href);
const { toRel } = await lib("paths.mjs");
const { hasWriteIndicator, mentionsPath } = await lib("commands.mjs");
const { computeStageHash, tryParse, approvalStates } = await lib("ledger.mjs");
const config = JSON.parse(fs.readFileSync(path.join(HOOKS_SRC, "hooks.config.json"), "utf8"));
const WIN = process.platform === "win32";

// ---------------------------------------------------------------- safety: real files must not change
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const PROTECTED = ["docs/approvals.md", "docs/requirements.md", "docs/architecture.md", "docs/impl-plan.md"];
let realBefore;
before(() => {
  realBefore = PROTECTED.map((f) => sha(path.join(REPO, f)));
});
after(() => {
  const now = PROTECTED.map((f) => sha(path.join(REPO, f)));
  assert.deepEqual(now, realBefore, "the test run modified a real project document or the real ledger");
});

// ---------------------------------------------------------------- fixtures
const made = new Set();
/** Where the hooks keep locks and claims for a project (OS temp dir, keyed by project path). */
function tempStateOf(root) {
  let real = root;
  try { real = fs.realpathSync.native(root); } catch { /* removed already */ }
  const key = crypto.createHash("sha256").update(real.replace(/\\/g, "/").toLowerCase()).digest("hex").slice(0, 12);
  return path.join(os.tmpdir(), "claude-agentic-sdlc", key);
}
function removeDir(dir) {
  const state = tempStateOf(dir);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  fs.rmSync(state, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  made.delete(dir);
}
// Safety net: anything a failing test left behind is removed when the file finishes.
after(() => {
  for (const d of [...made]) removeDir(d);
  assert.equal(made.size, 0);
});

const STAGES = [
  ["Requirements", "requirements-agent", "docs/requirements.md"],
  ["Architecture", "architecture-agent", "docs/architecture.md"],
  ["Design Review", "design-review-agent", "docs/design-review.md"],
  ["Implementation Planning", "planning-agent", "docs/impl-plan.md"],
  ["Implementation", "implementation-agent", "src/, scripts/, tests/"],
  ["Code Review", "code-review-agent", "docs/code-review.md"],
  ["Verification", "verification-agent", "docs/verification.md"],
  ["Pull Request Preparation", "pr-agent", "docs/pr-description.md"],
];
/** status: {stageNo: status}; baselines: [[stage, artifact, hash16, recordedOn?]]; log: [[date, event, detail]]. */
function ledgerText({ status = {}, baselines = [], log = [] } = {}) {
  let t = "# Ledger\n\n## Rules\n\n1. Only a human approves.\n\n## Approval Ledger\n\n";
  t += "| # | Stage | Agent | Document | Status | Approver | Approval Date | Notes |\n|---|---|---|---|---|---|---|---|\n";
  STAGES.forEach(([s, a, d], i) => {
    const st = status[i + 1] || "Not Started";
    const ap = st === "Approved";
    t += `| ${i + 1} | ${s} | ${a} | ${d} | ${st} | ${ap ? "Alice Smith" : ""} | ${ap ? "2026-12-01" : ""} |  |\n`;
  });
  t += "\n## Validated Baselines\n\n| # | Stage | Artifact hashed | SHA-256 (first 16 characters) | Recorded On |\n|---|---|---|---|---|\n";
  if (!baselines.length) t += "| | | | | |\n";
  for (const b of baselines) t += `| ${b[0]} | ${STAGES[b[0] - 1][0]} | ${b[1]} | ${b[2]} | ${b[3] || "2026-12-02"} |\n`;
  t += "\n## Change Log\n\n| Date | Event | Detail |\n|---|---|---|\n";
  t += (log.length ? log : [["2026-12-22", "Ledger created", "initial"]]).map((l) => `| ${l[0]} | ${l[1]} | ${l[2]} |`).join("\n") + "\n";
  return t;
}
const approvedUpTo = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, "Approved"]));
const readFile = (root, f) => fs.readFileSync(path.join(root, f), "utf8");

/**
 * Create a fixture project and run fn(root); the directory (and its temp lock state) is removed afterwards,
 * pass or fail. opts.ledger: ledger text, or null for no ledger. opts.config: mutator for hooks.config.json.
 */
function withProject(fn, opts = {}) {
  const root = buildProject(opts);
  try {
    return fn(root);
  } finally {
    removeDir(root);
  }
}
/** Same, for async test bodies: the directory lives until the returned promise settles. */
async function withProjectAsync(fn, opts = {}) {
  const root = buildProject(opts);
  try {
    return await fn(root);
  } finally {
    removeDir(root);
  }
}
function buildProject(opts) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sdlc hook-test "));
  made.add(root);
  try {
    fs.cpSync(HOOKS_SRC, path.join(root, ".claude", "hooks"), { recursive: true });
    fs.mkdirSync(path.join(root, "docs"), { recursive: true });
    for (const d of ["requirements", "architecture", "design-review", "impl-plan", "code-review", "verification", "pr-description"]) {
      fs.writeFileSync(path.join(root, "docs", `${d}.md`), `# ${d}\n`);
    }
    if (opts.ledger !== null) fs.writeFileSync(path.join(root, "docs", "approvals.md"), opts.ledger === undefined ? ledgerText() : opts.ledger);
    for (const [f, c] of [["src/index.js", "export {};\n"], ["src/x.js", "export const x = 0;\n"], ["scripts/s.js", "//s\n"], ["tests/a.test.js", "//t\n"], ["package.json", "{}\n"]]) {
      fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
      fs.writeFileSync(path.join(root, f), c);
    }
    if (opts.config) {
      const p = path.join(root, ".claude", "hooks", "hooks.config.json");
      fs.writeFileSync(p, JSON.stringify(opts.config(JSON.parse(fs.readFileSync(p, "utf8")))));
    }
    return root;
  } catch (e) {
    removeDir(root); // never leak a half-built fixture
    throw e;
  }
}

/** Run a hook script with a JSON (or raw) stdin. opts: {raw, env, args}. */
function run(script, input, root, opts = {}) {
  const r = spawnSync(process.execPath, [path.join(root, ".claude", "hooks", script), ...(opts.args || [])], {
    input: opts.raw !== undefined ? opts.raw : JSON.stringify(input),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root, ...(opts.env || {}) },
    timeout: opts.timeout || 60000,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const MAIN = {};
const ORCH = { agent_type: "orchestrator-agent", agent_id: "agent-1" };
const ORCH_MAIN = { agent_type: "orchestrator-agent" }; // claude --agent orchestrator-agent
const OTHER = { agent_type: "planning-agent", agent_id: "agent-2" };
const IDONLY = { agent_id: "agent-3" };
const write = (root, file, content = "x") => ({ tool_name: "Write", tool_input: { file_path: file, content }, cwd: root, ...MAIN });
const edit = (root, file) => ({ tool_name: "Edit", tool_input: { file_path: file, old_string: "a", new_string: "b" }, cwd: root, ...MAIN });
const bash = (root, command, tool = "Bash") => ({ tool_name: tool, tool_input: { command }, cwd: root, ...MAIN });

// ---------------------------------------------------------------- hasWriteIndicator
test("hasWriteIndicator: method-style write calls are detected, including unlisted runners", () => {
  for (const c of [
    `npx tsx -e "fs.writeFileSync('a','b')"`,
    `node -e "require('fs').writeFileSync('a','b')"`,
    `deno eval "Deno.writeTextFileSync('a','b')"`,
    `[IO.File]::WriteAllText('a','b')`,
    `npx ts-node -e "fs.unlinkSync('a')"`,
    `npx tsx -e "fs.appendFile ('a','b')"`,
  ]) {
    assert.equal(hasWriteIndicator(c), true, c);
  }
});

test("hasWriteIndicator: command names, flags and relative paths are preserved (no false positives)", () => {
  for (const c of ["grep -rn writeFileSync src/", "git status", "node --test tests/", "npm test", "ls -la ..", "cat ../docs/readme.md", "echo ../x", "Get-Content .\\docs\\x.md"]) {
    assert.equal(hasWriteIndicator(c), false, c);
  }
});

// ---------------------------------------------------------------- mentionsPath
test("mentionsPath: ./ and ../ forms count as mentions, similar-looking names do not", () => {
  for (const c of ["echo x > ./src/a.js", "echo x > ../proj/src/a.js", "echo x > docs/../src/a.js", "echo x > .\\src\\a.js", "echo x > ..\\src\\a.js", "echo x > SRC/a.js", "cp a src/b"]) {
    assert.equal(mentionsPath(c, "src/"), true, c);
  }
  for (const c of ["echo x > .src/a.js", "echo x > mysrc/a.js", "echo x > src.bak/a.js", "echo x > a.js"]) {
    assert.equal(mentionsPath(c, "src/"), false, c);
  }
});

// ---------------------------------------------------------------- toRel
test("toRel: dot segments and traversal resolve; paths outside the project are null", () => {
  withProject((root) => {
    assert.equal(toRel("docs/../src/a.js", root, root), "src/a.js");
    assert.equal(toRel("./.claude/hooks/x", root, root), ".claude/hooks/x");
    assert.equal(toRel(".claude/hooks/x", root, root), ".claude/hooks/x");
    assert.equal(toRel(".gitignore", root, root), ".gitignore");
    assert.equal(toRel(".\\docs\\.\\approvals.md", root, root), "docs/approvals.md");
    assert.equal(toRel("../outside", root, root), null);
    assert.equal(toRel("src/../../x", root, root), null);
    assert.equal(toRel("..\\outside", root, root), null);
    assert.equal(toRel("", root, root), null);
    assert.equal(toRel(undefined, root, root), null);
  });
});

// ---------------------------------------------------------------- end to end through the real guards
test("gate-guard and ledger-guard see through ../ traversal (file tools and shell)", () => {
  withProject((root) => {
    const name = path.basename(root);
    const GG = "gate-guard.mjs";
    const LG = "ledger-guard.mjs";
    // Stage 5 is locked in the fixture (no stage is approved).
    assert.equal(run(GG, write(root, path.join(root, "docs", "..", "src", "a.js")), root).code, 2, "Write via docs/../src");
    assert.equal(run(GG, write(root, "docs\\..\\src\\a.js"), root).code, 2, "backslash form");
    assert.equal(run(GG, write(root, "./src/a.js"), root).code, 2, "./ form");
    for (const tool of ["Bash", "PowerShell"]) {
      assert.equal(run(GG, bash(root, `echo x > ../${name}/src/a.js`, tool), root).code, 2, `${tool}: ../<project>/src`);
      assert.equal(run(GG, bash(root, `echo x > docs/../src/a.js`, tool), root).code, 2, `${tool}: docs/../src`);
      assert.equal(run(GG, bash(root, `ls -la ..`, tool), root).code, 0, `${tool}: read-only ..`);
    }
    // The ledger is protected through a traversal path too.
    assert.equal(run(LG, edit(root, path.join(root, "docs", "..", "docs", "approvals.md")), root).code, 2, "ledger via docs/../docs");
    assert.equal(run(LG, edit(root, "docs/./approvals.md"), root).code, 2, "ledger via ./");
    assert.equal(run(LG, bash(root, "echo x >> ../" + name + "/docs/approvals.md"), root).code, 2, "ledger via shell ..");
    assert.equal(run(LG, bash(root, "echo x > .claude/hooks/x.mjs"), root).code, 0, "main session may write .claude");
  });
});

// ---------------------------------------------------------------- missing paths
test("H1/H2: a file tool without a usable path is denied; unrelated tools are unaffected", () => {
  withProject((root) => {
    for (const script of ["ledger-guard.mjs", "gate-guard.mjs"]) {
      for (const tool of ["Edit", "Write", "MultiEdit", "NotebookEdit"]) {
        assert.equal(run(script, { tool_name: tool, tool_input: {}, cwd: root }, root).code, 2, `${script} ${tool} no path`);
        assert.equal(run(script, { tool_name: tool, tool_input: { file_path: "" }, cwd: root }, root).code, 2, `${script} ${tool} empty path`);
        assert.equal(run(script, { tool_name: tool, tool_input: { file_path: 42 }, cwd: root }, root).code, 2, `${script} ${tool} non-string path`);
      }
      for (const tool of ["Read", "Glob", "Grep", "Agent", "WebFetch"]) {
        assert.equal(run(script, { tool_name: tool, tool_input: {}, cwd: root }, root).code, 0, `${script} ${tool} unaffected`);
      }
      assert.equal(run(script, write(root, path.join(os.tmpdir(), "outside-project.txt")), root).code, 0, `${script} outside project`);
    }
  });
});

// ---------------------------------------------------------------- H1 ledger-guard
const LG = "ledger-guard.mjs";
const LEDGER = (root) => path.join(root, "docs", "approvals.md");
const eedit = (root, who, file, o, n, extra = {}) => ({ tool_name: "Edit", tool_input: { file_path: file, old_string: o, new_string: n, ...extra }, cwd: root, ...who });
const wwrite = (root, who, file, content) => ({ tool_name: "Write", tool_input: { file_path: file, content }, cwd: root, ...who });
const ROW = (n, status = "Not Started", approver = "", date = "") => `| ${n} | ${STAGES[n - 1][0]} | ${STAGES[n - 1][1]} | ${STAGES[n - 1][2]} | ${status} | ${approver} | ${date} |  |`;

test("H1 identity matrix: only an orchestrator-agent may write the ledger", () => {
  withProject((root) => {
    const f = LEDGER(root);
    const req = (who) => eedit(root, who, f, ROW(1), ROW(1, "Changes Requested"));
    assert.equal(run(LG, req(MAIN), root).code, 2, "plain main session");
    assert.equal(run(LG, req(OTHER), root).code, 2, "other subagent");
    assert.equal(run(LG, req(IDONLY), root).code, 2, "agent_id without a type");
    assert.equal(run(LG, req({ agent_type: "requirements-agent" }), root).code, 2, "other agent_type without an id");
    assert.equal(run(LG, req(ORCH), root).code, 0, "orchestrator-agent subagent");
    assert.equal(run(LG, req(ORCH_MAIN), root).code, 0, "claude --agent orchestrator-agent main thread");
    for (const t of ["Write", "MultiEdit", "NotebookEdit"]) {
      assert.equal(run(LG, { tool_name: t, tool_input: { file_path: f, content: "x", edits: [] }, cwd: root, ...MAIN }, root).code, 2, `${t} by main`);
    }
    assert.equal(run(LG, { tool_name: "NotebookEdit", tool_input: { notebook_path: f }, cwd: root, ...ORCH }, root).code, 2, "NotebookEdit never allowed on the ledger");
    assert.equal(readFile(root, "docs/approvals.md"), ledgerText(), "guards never modify the ledger themselves");
  });
});

test("H1 field rules: Approved, approver and date are human-only", () => {
  withProject((root) => {
    const f = LEDGER(root);
    const E = (o, n) => run(LG, eedit(root, ORCH, f, o, n), root);
    const denied = (o, n, re, msg) => {
      const r = E(o, n);
      assert.equal(r.code, 2, msg);
      assert.match(r.err, re, msg);
    };
    denied(ROW(1), ROW(1, "Approved"), /never write Approved/, "write Approved");
    denied(ROW(1), ROW(1, "Approved", "Alice Smith", "2026-12-22"), /never write Approved/, "Approved + name + date");
    denied(ROW(1), ROW(1, "Draft", "Alice Smith"), /never write an approver/, "approver while not approved");
    denied(ROW(1), ROW(1, "Draft", "", "2026-12-22"), /never write an approval date/, "date while not approved");
    denied(ROW(1), ROW(1).replace("Not Started", "Done"), /unknown status/, "unknown status");
    denied(ROW(2), ROW(2, "Draft"), /stage 1 is not valid-Approved/, "forward status while stage 1 is not approved");
    denied(ROW(1, "Not Started"), ROW(1, "Not Started").replace("requirements-agent", "other-agent"), /immutable/, "agent column");
    denied("docs/requirements.md |", "docs/other.md |", /immutable/, "document column");
    denied("| Architecture |", "| Architecture Redux |", /immutable/, "stage name");
    denied("1. Only a human approves.", "1. Agents may approve.", /Rules.*immutable/, "Rules text");
    denied("## Rules", "## Rules (edited)", /immutable/, "headings");
    denied(ROW(1), ROW(1) + " extra |", /columns/, "extra column");
    assert.equal(E(ROW(1), ROW(1, "Draft")).code, 0, "Draft for stage 1");
    assert.equal(E(ROW(1), ROW(1, "Blocked")).code, 0, "Blocked is always allowed");
    assert.equal(E(ROW(1), ROW(1, "Changes Requested")).code, 0, "Changes Requested is always allowed");
    assert.equal(E(ROW(2), ROW(2, "Changes Requested")).code, 0, "Changes Requested for stage 2 while stage 1 is unapproved");
    const withNote = run(LG, eedit(root, ORCH, f, `${ROW(1).slice(0, -4)}|  |`, `${ROW(1).slice(0, -4)}| a note |`), root);
    assert.equal(withNote.code, 0, "Notes are free text");
    denied(ROW(5), ROW(5, "Not Started", "", "").replace("Not Started", "Awaiting Approval"), /stage 1 is not valid-Approved/, "stage 5 cannot be sent for approval");
  });
});

test("H1 baselines, invalidation and the change log", () => {
  withProject((root) => {
    const f = LEDGER(root);
    const hash = computeStageHash(root, config, 1).slice(0, 16);
    const EMPTY = "| | | | | |\n";
    const GOOD = `| 1 | Requirements | docs/requirements.md | ${hash} | 2026-12-02 |\n`;
    assert.equal(run(LG, eedit(root, ORCH, f, EMPTY, GOOD), root).code, 2, "no baseline while the stage is not Approved");
    fs.writeFileSync(f, ledgerText({ status: { 1: "Approved" } }));
    assert.equal(run(LG, eedit(root, ORCH, f, EMPTY, GOOD), root).code, 0, "baseline with the freshly computed hash");
    assert.equal(run(LG, eedit(root, ORCH, f, EMPTY, GOOD.replace(hash, "0".repeat(16))), root).code, 2, "wrong hash");
    assert.equal(run(LG, eedit(root, ORCH, f, EMPTY, GOOD.replace("2026-12-02", "yesterday")), root).code, 2, "bad Recorded On date");
    assert.equal(run(LG, eedit(root, ORCH, f, EMPTY, GOOD + GOOD), root).code, 2, "two baselines for one stage");
    fs.writeFileSync(f, ledgerText({ status: { 1: "Approved" }, baselines: [[1, "docs/requirements.md", hash]] }));
    const APPROVED = ROW(1, "Approved", "Alice Smith", "2026-12-01");
    assert.equal(run(LG, eedit(root, ORCH, f, APPROVED, ROW(1, "Approved", "Bob", "2026-12-01")), root).code, 2, "change approver");
    assert.equal(run(LG, eedit(root, ORCH, f, APPROVED, ROW(1, "Approved", "Alice Smith", "2026-12-05")), root).code, 2, "change date");
    assert.equal(run(LG, eedit(root, ORCH, f, GOOD, `| 1 | Requirements | docs/requirements.md | ${"1".repeat(16)} | 2026-12-02 |\n`), root).code, 2, "edit an existing baseline");
    assert.equal(run(LG, eedit(root, ORCH, f, GOOD, EMPTY), root).code, 2, "delete the baseline of a still-Approved stage");
    const invalidated = ledgerText({ status: {}, baselines: [] }).replace(ROW(1), ROW(1, "Awaiting Approval"));
    assert.equal(run(LG, wwrite(root, ORCH, f, invalidated), root).code, 0, "invalidate: status change, approver/date cleared, baseline deleted");
    const toDraft = eedit(root, ORCH, f, ROW(2), ROW(2, "Draft"));
    assert.equal(run(LG, toDraft, root).code, 0, "stage 2 Draft while stage 1 is valid-Approved");
    fs.appendFileSync(path.join(root, "docs/requirements.md"), "tampered\n");
    assert.equal(run(LG, toDraft, root).code, 2, "baseline mismatch invalidates stage 1");
  });
  withProject((root) => {
    const f = LEDGER(root);
    fs.writeFileSync(f, ledgerText({ log: [["2026-12-22", "Created", "first"]] }));
    const LOG = "| 2026-12-22 | Created | first |";
    assert.equal(run(LG, eedit(root, ORCH, f, LOG, `${LOG}\n| 2026-12-23 | Note | second |`), root).code, 0, "append");
    assert.equal(run(LG, eedit(root, ORCH, f, LOG, "| 2026-12-22 | Created | rewritten |"), root).code, 2, "rewrite a row");
    assert.equal(run(LG, eedit(root, ORCH, f, LOG + "\n", ""), root).code, 2, "delete a row");
    assert.equal(run(LG, eedit(root, ORCH, f, LOG, `${LOG}\n| yesterday | Note | bad date |`), root).code, 2, "bad date");
    assert.equal(run(LG, wwrite(root, ORCH, f, readFile(root, "docs/approvals.md")), root).code, 0, "identical Write");
    assert.equal(run(LG, wwrite(root, ORCH, f, "just text"), root).code, 2, "Write of a non-ledger");
    assert.equal(run(LG, wwrite(root, ORCH, f, readFile(root, "docs/approvals.md").replace(ROW(1), ROW(1, "Approved", "Claude", "2026-12-22"))), root).code, 2, "Write containing Approved");
    assert.equal(run(LG, eedit(root, ORCH, f, "no such text", "x"), root).code, 2, "an edit that cannot be simulated is refused");
    const multi = { tool_name: "MultiEdit", tool_input: { file_path: f, edits: [{ old_string: LOG, new_string: `${LOG}\n| 2026-12-23 | N | d |` }] }, cwd: root, ...ORCH };
    assert.equal(run(LG, multi, root).code, 0, "MultiEdit append");
    assert.ok(fs.existsSync(path.join(root, ".claude", "state", "ledger-chain.jsonl")), "allowed writes are recorded in the chain");
  });
});

test("H1 path forms and shell commands (Bash and PowerShell)", () => {
  withProject((root) => {
    const abs = LEDGER(root);
    const name = path.basename(root);
    const forms = [abs, abs.replace(/\//g, "\\"), "docs/approvals.md", "docs\\.\\approvals.md", "docs/../docs/approvals.md", "./docs/approvals.md", `../${name}/docs/approvals.md`];
    for (const p of forms) assert.equal(run(LG, eedit(root, MAIN, p, "a", "b"), root).code, 2, p);
    for (const tool of ["Bash", "PowerShell"]) {
      for (const c of ["echo x >> docs/approvals.md", "Set-Content docs\\approvals.md x", "cd docs && sed -i s/a/b/ approvals.md", "rm docs/approvals.md", "git checkout -- docs/approvals.md", "(Get-Content docs/approvals.md) -replace 'a','b' | Set-Content docs/approvals.md", "node -e \"require('fs').writeFileSync('docs/approvals.md','x')\"", "npx tsx -e \"fs.writeFileSync('docs/approvals.md','x')\"", "unlink docs/approvals.md"]) {
        assert.equal(run(LG, bash(root, c, tool), root).code, 2, `${tool} main: ${c}`);
        assert.equal(run(LG, { ...bash(root, c, tool), ...ORCH }, root).code, 2, `${tool} orchestrator: ${c}`);
      }
      for (const c of ["cat docs/approvals.md", "grep -n Approved docs/approvals.md", "Get-Content docs/approvals.md", "node .claude/hooks/ledger-hash.mjs all", "npm test"]) {
        assert.equal(run(LG, bash(root, c, tool), root).code, 0, `${tool}: ${c}`);
      }
    }
    assert.equal(run(LG, eedit(root, OTHER, path.join(root, ".claude/hooks/x.mjs"), "a", "b"), root).code, 2);
    assert.equal(run(LG, eedit(root, ORCH, path.join(root, ".claude/settings.json"), "a", "b"), root).code, 2);
    assert.equal(run(LG, eedit(root, MAIN, path.join(root, ".claude/hooks/x.mjs"), "a", "b"), root).code, 0);
    assert.equal(run(LG, { ...bash(root, "echo x > .claude/hooks/x.mjs"), ...OTHER }, root).code, 2);
    assert.equal(run(LG, bash(root, "echo x > .claude/hooks/x.mjs"), root).code, 0, "main session may write .claude");
    assert.equal(run(LG, eedit(root, OTHER, path.join(root, "docs/requirements.md"), "a", "b"), root).code, 0, "other agents may write stage documents (H2 gates those)");
  });
});

test("H1 Windows path forms", { skip: WIN ? false : "Windows-only (drive letters, 8.3 names, MSYS paths); not run on this platform" }, () => {
  withProject((root) => {
    const abs = LEDGER(root);
    const msys = "/" + abs[0].toLowerCase() + abs.slice(2).replace(/\\/g, "/");
    for (const p of [abs.toUpperCase(), abs.toLowerCase(), msys, abs.replace(/\//g, "\\"), "DOCS\\APPROVALS.MD"]) {
      assert.equal(run(LG, eedit(root, MAIN, p, "a", "b"), root).code, 2, p);
    }
  });
});

// ---------------------------------------------------------------- H2 gate-guard
const GG = "gate-guard.mjs";

test("H2 stages 5-8 are blocked until all earlier stages are valid-Approved", () => {
  withProject((root) => {
    for (const p of ["src/index.js", "src\\index.js", "SRC\\New.JS", "scripts/s.js", "tests/a.test.js", "tests\\agent-skills.test.js", "package.json", "docs/code-review.md", "docs/verification.md", "docs/pr-description.md"]) {
      assert.equal(run(GG, write(root, path.join(root, p)), root).code, 2, p);
    }
    assert.match(run(GG, write(root, path.join(root, "src/a.js")), root).err, /not valid-Approved/);
    for (const tool of ["Bash", "PowerShell"]) {
      for (const c of ["echo x > src/a.js", "Set-Content src\\a.js x", "cp a.js scripts/b.js", "rm tests/a.test.js", "npm install left-pad", "echo {} > package.json"]) {
        assert.equal(run(GG, bash(root, c, tool), root).code, 2, `${tool}: ${c}`);
      }
      for (const c of ["npm test", "node --test tests/", "cat src/index.js", "git status", "Get-Content src\\index.js", "node scripts/sync-docs.js", "grep -rn writeFileSync src/"]) {
        assert.equal(run(GG, bash(root, c, tool), root).code, 0, `${tool}: ${c}`);
      }
    }
    assert.equal(run(GG, write(root, path.join(root, "README.md")), root).code, 0, "non-artifact");
    assert.equal(run(GG, { tool_name: "Read", tool_input: { file_path: path.join(root, "src/index.js") }, cwd: root }, root).code, 0, "reading is never gated");
  });
});

test("H2 stage 5 opens once stage 4 is valid-Approved; approved artifacts are frozen", () => {
  withProject((root) => {
    assert.equal(run(GG, write(root, path.join(root, "src/a.js")), root).code, 0, "src writable");
    assert.equal(run(GG, write(root, path.join(root, "docs/code-review.md")), root).code, 2, "stage 6 still locked");
    for (const p of ["docs/requirements.md", "docs/architecture.md", "docs/design-review.md", "docs/impl-plan.md"]) {
      const r = run(GG, edit(root, path.join(root, p)), root);
      assert.equal(r.code, 2, `${p} frozen`);
      assert.match(r.err, /frozen/);
    }
    assert.equal(run(GG, bash(root, "echo x >> docs/requirements.md"), root).code, 2, "shell write to a frozen artifact");
    const h = computeStageHash(root, config, 1).slice(0, 16);
    fs.writeFileSync(LEDGER(root), ledgerText({ status: approvedUpTo(4), baselines: [[1, "docs/requirements.md", h]] }));
    assert.equal(run(GG, edit(root, path.join(root, "docs/requirements.md")), root).code, 2, "valid baseline: frozen");
    fs.appendFileSync(path.join(root, "docs/requirements.md"), "changed outside the guard\n");
    assert.equal(run(GG, edit(root, path.join(root, "docs/requirements.md")), root).code, 0, "mismatching baseline: stage invalid, not frozen");
    assert.equal(run(GG, write(root, path.join(root, "src/a.js")), root).code, 2, "stage 1 invalid again: stage 5 locked");
  }, { ledger: ledgerText({ status: approvedUpTo(4) }) });
});

test("H2 stages 2-4 warn (do not block); Blocked stages are locked", () => {
  withProject((root) => {
    const r = run(GG, write(root, path.join(root, "docs/architecture.md")), root);
    assert.equal(r.code, 0);
    assert.match(r.out, /WARNING/);
    assert.equal(run(GG, write(root, path.join(root, "docs/requirements.md")), root).code, 0, "stage 1 draftable");
    assert.equal(run(GG, write(root, path.join(root, "docs/design-review.md")), root).code, 2, "Blocked stage locked");
    assert.equal(run(GG, write(root, path.join(root, "docs/impl-plan.md")), root).code, 0);
  }, { ledger: ledgerText({ status: { 1: "Awaiting Approval", 3: "Blocked" } }) });
});

test("H2 tests/hooks.test.js exemption: only that file, only until it expires, never via the shell, platform-correct case rules", () => {
  withProject((root) => {
    assert.equal(run(GG, write(root, path.join(root, "tests/hooks.test.js")), root).code, 0, "exempt file");
    assert.equal(run(GG, write(root, path.join(root, "tests/agent-skills.test.js")), root).code, 2, "agent-skills test is NOT exempt");
    assert.equal(run(GG, write(root, path.join(root, "tests/other.test.js")), root).code, 2);
    assert.equal(run(GG, bash(root, "echo x > tests/hooks.test.js"), root).code, 2, "shell write is not exempt");
    const variant = run(GG, write(root, path.join(root, "tests", "HOOKS.test.js")), root).code;
    assert.equal(variant, WIN ? 0 : 2, WIN ? "Windows: case-insensitive filesystem, the variant is the same file" : "POSIX: a different case is a different file and is not exempt");
  });
  withProject((root) => {
    assert.equal(run(GG, write(root, path.join(root, "tests/hooks.test.js")), root).code, 2, "expired exemption");
  }, { config: (c) => ({ ...c, exemptions: [{ ...c.exemptions[0], expires: "2020-01-01" }] }) });
});

test("H2 exemption config invariants (fails after the expiry date: remove the exemption by then)", () => {
  assert.equal(config.exemptions.length, 1);
  assert.equal(config.exemptions[0].path, "tests/hooks.test.js");
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  assert.ok(today <= config.exemptions[0].expires, `the tests/hooks.test.js exemption expired on ${config.exemptions[0].expires}; remove it from hooks.config.json`);
});

test("H2 fails closed for stages 5-8 when the ledger is missing or malformed, and warns for 2-4", () => {
  for (const ledger of [null, "garbage", ledgerText().replace("| Requirements |", "| Requirements | x |")]) {
    withProject((root) => {
      assert.equal(run(GG, write(root, path.join(root, "src/a.js")), root).code, 2);
      const r = run(GG, write(root, path.join(root, "docs/architecture.md")), root);
      assert.equal(r.code, 0);
      assert.match(r.out, /ledger unavailable/);
    }, { ledger });
  }
});

// ---------------------------------------------------------------- H6 launch-guard
const LAUNCH = "launch-guard.mjs";
const launch = (root, type, tool = "Agent") => ({ tool_name: tool, tool_input: { description: "d", prompt: "p", subagent_type: type }, cwd: root });

test("H6 specialists launch only when their stage is the next eligible stage", () => {
  withProject((root) => {
    assert.equal(run(LAUNCH, launch(root, "requirements-agent"), root).code, 0, "stage 1 is next");
    for (const a of ["architecture-agent", "design-review-agent", "planning-agent", "implementation-agent", "code-review-agent", "verification-agent", "pr-agent"]) {
      assert.equal(run(LAUNCH, launch(root, a), root).code, 2, a);
    }
    assert.equal(run(LAUNCH, launch(root, "Requirements_Agent"), root).code, 0, "case/separator normalised");
    assert.equal(run(LAUNCH, launch(root, "ARCHITECTURE-AGENT"), root).code, 2, "normalised and still denied");
    assert.equal(run(LAUNCH, launch(root, "requirements-agent", "Task"), root).code, 0, "Task tool name");
    for (const t of ["orchestrator-agent", "general-purpose", "Explore", "Plan", "claude-code-guide", "", undefined]) assert.equal(run(LAUNCH, launch(root, t), root).code, 0, String(t));
  }, { ledger: ledgerText({ status: { 1: "Awaiting Approval" } }) });
  withProject((root) => {
    assert.equal(run(LAUNCH, launch(root, "planning-agent"), root).code, 0);
    assert.equal(run(LAUNCH, launch(root, "design-review-agent"), root).code, 2, "an approved stage cannot be relaunched until reopened");
    assert.equal(run(LAUNCH, launch(root, "requirements-agent"), root).code, 2, "approved stage 1 cannot be relaunched");
    assert.equal(run(LAUNCH, launch(root, "implementation-agent"), root).code, 2);
  }, { ledger: ledgerText({ status: approvedUpTo(3) }) });
  withProject((root) => assert.equal(run(LAUNCH, launch(root, "architecture-agent"), root).code, 2, "Blocked stage"), { ledger: ledgerText({ status: { 1: "Approved", 2: "Blocked" } }) });
  withProject((root) => assert.equal(run(LAUNCH, launch(root, "architecture-agent"), root).code, 0, "Changes Requested is eligible"), { ledger: ledgerText({ status: { 1: "Approved", 2: "Changes Requested" } }) });
});

test("H6 a missing or malformed ledger denies every specialist launch", () => {
  for (const ledger of [null, "garbage"]) {
    withProject((root) => {
      assert.equal(run(LAUNCH, launch(root, "requirements-agent"), root).code, 2);
      assert.equal(run(LAUNCH, launch(root, "orchestrator-agent"), root).code, 0);
      assert.equal(run(LAUNCH, launch(root, "general-purpose"), root).code, 0);
    }, { ledger });
  }
});

// ---------------------------------------------------------------- H5 git-guard
const GIT = "git-guard.mjs";

test("H5 sensitive git/gh commands return an ask decision; safe ones pass silently", () => {
  withProject((root) => {
    const asks = (tool, c) => {
      const r = run(GIT, bash(root, c, tool), root);
      assert.equal(r.code, 0, c);
      return r.out.includes('"permissionDecision":"ask"');
    };
    for (const tool of ["Bash", "PowerShell"]) {
      for (const c of ["git commit -m x", "git push", 'git -C "C:/a b/c" push origin main', "git -c user.name=x commit -m y", "cmd /c git push", 'bash -c "git merge x"', 'powershell -Command "git rebase main"', "git tag v1", "git reset --hard HEAD~1", "git cherry-pick abc", "git remote add origin x", "git remote set-url origin y", "git remote remove origin", "gh pr create --fill", "gh pr merge 1", "gh release create v1", "gh api -X POST repos/o/r/issues", "git add . && git commit -m x"]) {
        assert.equal(asks(tool, c), true, `${tool}: ${c}`);
      }
      for (const c of ["git status", "git diff", "git log --oneline", "git branch", "git remote -v", "git show HEAD", "gh pr view 1", "gh pr list", "gh api repos/o/r", "npm test", "echo commit"]) {
        assert.equal(asks(tool, c), false, `${tool}: ${c}`);
      }
    }
  });
});

// ---------------------------------------------------------------- malformed input and failures
test("all guards fail closed on malformed input and ignore unrelated tools", () => {
  withProject((root) => {
    for (const s of [LG, GG, LAUNCH, GIT]) {
      for (const raw of ["", "not json", "[]", "null", "42", '{"tool_name": ']) assert.equal(run(s, null, root, { raw }).code, 2, `${s} ${JSON.stringify(raw)}`);
      assert.equal(run(s, { tool_name: "Read", tool_input: {}, cwd: root }, root).code, 0, `${s} unrelated tool`);
      assert.equal(run(s, { tool_name: "SomethingNew" }, root).code, 0, `${s} unknown tool`);
    }
    for (const s of [LG, GG, GIT]) assert.equal(run(s, { tool_name: "Bash", tool_input: { command: 42 }, cwd: root }, root).code, 2, `${s} non-string command`);
    fs.writeFileSync(path.join(root, ".claude/hooks/hooks.config.json"), "{ broken");
    assert.equal(run(LG, eedit(root, MAIN, LEDGER(root), "a", "b"), root).code, 2, "broken config blocks ledger-guard");
    assert.equal(run(GG, write(root, path.join(root, "src/a.js")), root).code, 2, "broken config blocks gate-guard");
    assert.equal(run(LAUNCH, launch(root, "requirements-agent"), root).code, 2, "broken config blocks launch-guard");
  });
});

test("a missing hook script exits non-zero (so the `|| exit 2` settings form blocks)", () => {
  withProject((root) => {
    const r = spawnSync(process.execPath, [path.join(root, ".claude/hooks/does-not-exist.mjs")], { input: "{}", encoding: "utf8" });
    assert.notEqual(r.status, 0);
    assert.notEqual(r.status, null);
  });
});

test("guard watchdog: a guard that never receives its input exits 2 instead of hanging", async () => {
  await withProjectAsync(async (root) => {
    const child = spawn(process.execPath, [path.join(root, ".claude/hooks/git-guard.mjs")], { env: { ...process.env, CLAUDE_PROJECT_DIR: root }, stdio: ["pipe", "ignore", "ignore"] });
    let timer;
    const code = await new Promise((resolve) => {
      timer = setTimeout(() => resolve("hung"), 20000);
      child.on("exit", resolve);
    });
    clearTimeout(timer);
    if (code === "hung") child.kill();
    assert.equal(code, 2);
  });
});

test("guards use the real ledger of this repository without crashing", () => {
  // Read-only smoke test against the actual project file (no writes).
  const real = tryParse(fs.readFileSync(path.join(REPO, "docs", "approvals.md"), "utf8"));

  assert.ok(real.ok, real.ok ? "" : real.error);
  assert.equal(real.parsed.rows.length, 8);

  // Stage 2 is valid when its current artifact hash matches the approved baseline.
  const states = approvalStates(REPO, config, real.parsed);
  assert.equal(states[1].valid, true);
});

test("ledger parser: approver and date validity", () => {
  withProject((root) => {
    const states = (mutate) => approvalStates(root, config, tryParse(mutate(readFile(root, "docs/approvals.md"))).parsed)[1];
    assert.equal(states((t) => t).valid, true);
    for (const [from, to] of [["Alice Smith", "Claude"], ["Alice Smith", "planning-agent"], ["Alice Smith", ""], ["2026-12-01", "01/12/2026"], ["2026-12-01", "2999-01-01"], ["2026-12-01", "2026-02-31"]]) {
      assert.equal(states((t) => t.replace(from, to)).valid, false, `${from} -> ${to}`);
    }
    assert.equal(tryParse(readFile(root, "docs/approvals.md").replace("| 1 | Requirements |", "| 1 | Requirements | extra |")).ok, false);
    assert.equal(tryParse("not a ledger").ok, false);
  }, { ledger: ledgerText({ status: { 1: "Approved" } }) });
});

test("ledger-hash CLI: canonical, CRLF-insensitive, stage 5 covers src/scripts/tests/package.json, MISSING when absent", () => {
  withProject((root) => {
    const h1 = computeStageHash(root, config, 1);
    fs.writeFileSync(path.join(root, "docs/requirements.md"), "# requirements\r\n");
    assert.equal(computeStageHash(root, config, 1), h1, "CRLF normalised");
    fs.writeFileSync(path.join(root, "docs/requirements.md"), "# changed\n");
    assert.notEqual(computeStageHash(root, config, 1), h1);
    const h5 = computeStageHash(root, config, 5);
    fs.writeFileSync(path.join(root, "src/new.js"), "x\n");
    assert.notEqual(computeStageHash(root, config, 5), h5);
    fs.mkdirSync(path.join(root, "src", "node_modules"), { recursive: true });
    const h5b = computeStageHash(root, config, 5);
    fs.writeFileSync(path.join(root, "src", "node_modules", "x.js"), "ignored\n");
    assert.equal(computeStageHash(root, config, 5), h5b, "node_modules ignored");
    fs.rmSync(path.join(root, "docs/verification.md"));
    const cli = spawnSync(process.execPath, [path.join(root, ".claude/hooks/ledger-hash.mjs"), "all"], { encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
    assert.equal(cli.status, 0);
    assert.match(cli.stdout, /^7\tMISSING/m);
    assert.equal(spawnSync(process.execPath, [path.join(root, ".claude/hooks/ledger-hash.mjs"), "9"], { encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: root } }).status, 1);
  });
});