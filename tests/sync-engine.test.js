import test from "node:test";
import assert from "node:assert/strict";
import { syncDocument } from "../src/sync/sync-engine.js";

test("updates a document when content changes", () => {
  const result = syncDocument("New content", "Old content");
  assert.equal(result.updated, true);
  assert.equal(result.content, "New content");
});

test("does not update an unchanged document", () => {
  const result = syncDocument("Same content", "Same content");
  assert.equal(result.updated, false);
});

test("rejects empty source content", () => {
  assert.throws(() => syncDocument(""));
});
