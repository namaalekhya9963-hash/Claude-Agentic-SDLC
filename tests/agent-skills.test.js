import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const AGENTS_DIR = ".claude/agents";
const SKILLS_DIR = ".claude/skills";

const REQUIRED_SECTIONS = [
  "## Purpose",
  "## Precondition",
  "## Inputs",
  "## Procedure",
  "## Output",
  "## Checklist",
  "## Stop conditions",
  "## Boundaries",
];

// Expected stage -> agent -> skills wiring (the orchestrator is deliberately skill-less).
const EXPECTED = {
  "requirements-agent": ["requirements-analysis"],
  "architecture-agent": ["architecture-design"],
  "design-review-agent": ["design-review"],
  "planning-agent": ["implementation-planning"],
  "implementation-agent": ["task-implementation"],
  "code-review-agent": ["code-quality-check"],
  "verification-agent": ["test-verification"],
  "pr-agent": ["pull-request-preparation", "documentation-sync"],
  "orchestrator-agent": [],
};

function parseFrontMatter(file) {
  const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  assert.ok(text.startsWith("---\n"), `${file}: front matter must start on line 1`);
  const end = text.indexOf("\n---\n", 4);
  assert.ok(end > 0, `${file}: front matter is not closed`);
  const lines = text.slice(4, end).split("\n");
  const data = {};
  let listKey = null;
  for (const line of lines) {
    const item = line.match(/^\s+-\s+(.+)$/);
    if (item && listKey) {
      data[listKey].push(item[1].trim());
      continue;
    }
    const kv = line.match(/^([A-Za-z-]+):\s*(.*)$/);
    if (kv) {
      if (kv[2] === "") {
        data[kv[1]] = [];
        listKey = kv[1];
      } else {
        data[kv[1]] = kv[2].trim();
        listKey = null;
      }
    }
  }
  return { data, body: text.slice(end + 5) };
}

const agentFiles = readdirSync(AGENTS_DIR).filter((f) => f.endsWith(".md"));
const skillNames = readdirSync(SKILLS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

test("every agent has valid front matter and a unique name matching its file", () => {
  const names = [];
  for (const f of agentFiles) {
    const { data } = parseFrontMatter(join(AGENTS_DIR, f));
    assert.ok(data.name, `${f}: missing name`);
    assert.ok(data.description, `${f}: missing description`);
    assert.equal(`${data.name}.md`, f, `${f}: name must match file name`);
    names.push(data.name);
  }
  assert.equal(new Set(names).size, names.length, "agent names must be unique");
  assert.deepEqual([...names].sort(), Object.keys(EXPECTED).sort());
});

test("every skill has valid front matter, required sections and no placeholder text", () => {
  assert.ok(skillNames.length >= 9, "expected at least 9 skills");
  for (const s of skillNames) {
    const file = join(SKILLS_DIR, s, "SKILL.md");
    assert.ok(existsSync(file), `${s}: SKILL.md missing`);
    const { data, body } = parseFrontMatter(file);
    assert.equal(data.name, s, `${s}: name must equal folder name`);
    assert.ok(data.description && data.description.length > 40, `${s}: description too short`);
    for (const sec of REQUIRED_SECTIONS) {
      assert.ok(body.includes(sec), `${s}: missing section "${sec}"`);
    }
    assert.ok(!/Support the .* phase of the Agentic SDLC/.test(body), `${s}: placeholder text present`);
    assert.ok(/docs\/approvals\.md/.test(body), `${s}: must reference the approval ledger`);
    assert.ok(/never mark a stage `Approved`/i.test(body), `${s}: must forbid self-approval`);
  }
});

test("agent skills: fields match the expected wiring and resolve to real skills", () => {
  for (const [agent, expected] of Object.entries(EXPECTED)) {
    const { data } = parseFrontMatter(join(AGENTS_DIR, `${agent}.md`));
    const actual = Array.isArray(data.skills) ? data.skills : [];
    assert.deepEqual(actual, expected, `${agent}: skills mismatch`);
    for (const s of actual) {
      assert.ok(skillNames.includes(s), `${agent}: skill "${s}" does not exist`);
    }
  }
});

test("every skill is used by at least one agent", () => {
  const used = new Set(Object.values(EXPECTED).flat());
  for (const s of skillNames) {
    assert.ok(used.has(s), `skill "${s}" is not wired to any agent`);
  }
});

test("the orchestrator stays skill-less", () => {
  const { data } = parseFrontMatter(join(AGENTS_DIR, "orchestrator-agent.md"));
  assert.equal(data.skills, undefined);
});

test("approval ledger has eight ordered stages with valid statuses", () => {
  const text = readFileSync("docs/approvals.md", "utf8").replace(/\r\n/g, "\n");
  const table = text.split("## Approval Ledger")[1].split("## Validated Baselines")[0];
  const rows = table
    .split("\n")
    .filter((l) => /^\| \d /.test(l))
    .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
  const statuses = ["Not Started", "Draft", "Awaiting Approval", "Approved", "Changes Requested", "Blocked"];
  assert.equal(rows.length, 8);
  rows.forEach((r, i) => {
    assert.equal(Number(r[0]), i + 1);
    assert.ok(statuses.includes(r[4]), `row ${r[0]}: invalid status "${r[4]}"`);
    if (r[4] === "Approved") {
      assert.ok(r[5] && !/claude|agent|orchestrator/i.test(r[5]), `row ${r[0]}: invalid approver`);
      assert.match(r[6], /^\d{4}-\d{2}-\d{2}$/, `row ${r[0]}: invalid approval date`);
    }
  });
});
