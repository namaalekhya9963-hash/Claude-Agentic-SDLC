import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

test("Copilot agent profiles have valid front matter", () => {
  const dir = path.join(root, ".github", "agents");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".agent.md"));
  assert.equal(files.length, 9);

  for (const file of files) {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    assert.match(content, /^---\r?\n/);
    assert.match(content, /^name:\s*\S+/m);
    assert.match(content, /^description:\s*.+/m);
    assert.match(content, /\r?\n---\r?\n/);
  }
});

test("all eight Copilot lifecycle prompts exist with metadata", () => {
  const dir = path.join(root, ".github", "prompts");
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".prompt.md"));
  assert.equal(files.length, 8);

  for (const file of files) {
    const content = fs.readFileSync(path.join(dir, file), "utf8");
    assert.match(content, /^---\r?\n/);
    assert.match(content, /^name:\s*.+/m);
    assert.match(content, /^description:\s*.+/m);
    assert.match(content, /\r?\n---\r?\n/);
  }
});

test("all nine Copilot skills have SKILL.md files", () => {
  const dir = path.join(root, ".github", "skills");
  const folders = fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory());

  assert.equal(folders.length, 9);

  for (const folder of folders) {
    const file = path.join(dir, folder.name, "SKILL.md");
    assert.ok(fs.existsSync(file), `Missing SKILL.md: ${folder.name}`);
    assert.ok(fs.readFileSync(file, "utf8").trim().length > 0);
  }
});

test("Copilot repository instructions cover lifecycle and approval governance", () => {
  const file = path.join(root, ".github", "copilot-instructions.md");
  assert.ok(fs.existsSync(file));
  const content = fs.readFileSync(file, "utf8");
  assert.match(content, /Requirements/i);
  assert.match(content, /Verification/i);
  assert.match(content, /human/i);
  assert.match(content, /approval/i);
});

test("VS Code prompt file setting is valid JSON and enabled", () => {
  const file = path.join(root, ".vscode", "settings.json");
  const settings = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(settings["chat.promptFiles"], true);
});
