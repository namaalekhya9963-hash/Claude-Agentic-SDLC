#!/usr/bin/env node
// Canonical SHA-256 of a stage artifact (replaces shell sha256sum/sort in the playbook).
// Usage: node .claude/hooks/ledger-hash.mjs [<stage 1-8> | all] [--full]
import { projectRoot } from "./lib/paths.mjs";
import { loadConfig } from "./lib/io.mjs";
import { computeStageHash, artifactFiles } from "./lib/ledger.mjs";

const args = process.argv.slice(2);
const full = args.includes("--full");
const which = args.find((a) => !a.startsWith("--")) || "all";
try {
  const root = projectRoot(import.meta.url);
  const config = loadConfig(import.meta.url);
  const stages = which === "all" ? [1, 2, 3, 4, 5, 6, 7, 8] : [Number(which)];
  if (stages.some((s) => !Number.isInteger(s) || s < 1 || s > 8)) {
    process.stderr.write("usage: ledger-hash.mjs [1-8 | all] [--full]\n");
    process.exit(1);
  }
  for (const s of stages) {
    const h = computeStageHash(root, config, s);
    const shown = h === null ? "MISSING" : full ? h : h.slice(0, 16);
    process.stdout.write(`${s}\t${shown}\t${artifactFiles(root, config, s).length} file(s)\n`);
  }
} catch (e) {
  process.stderr.write(`ledger-hash: ${e.message}\n`);
  process.exit(1);
}
