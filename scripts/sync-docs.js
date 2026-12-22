import { readFile, writeFile } from "node:fs/promises";
import { syncDocument } from "../src/sync/sync-engine.js";

const source = "docs/requirements.md";
const destination = "docs/requirements-copy.md";

try {
  const content = await readFile(source, "utf8");
  let existing = "";

  try {
    existing = await readFile(destination, "utf8");
  } catch {}

  const result = syncDocument(content, existing);

  if (result.updated) {
    await writeFile(destination, result.content, "utf8");
    console.log("Documentation synchronized.");
  } else {
    console.log("No changes required.");
  }
} catch (error) {
  console.error("Synchronization failed:", error.message);
  process.exitCode = 1;
}
