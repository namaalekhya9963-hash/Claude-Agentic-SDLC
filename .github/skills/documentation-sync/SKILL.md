---
name: documentation-sync
description: Optional final consistency check for approved documentation. Compares a source document with its synced copy and reports differences, read-only by default. Runs the sync script only on explicit human instruction. Used by pr-agent after pull-request-preparation.
---

# documentation-sync

## Purpose
Confirm that approved documents and their synchronized copies agree, and report differences. This skill never publishes, overwrites or modifies a document on its own initiative.

## Precondition
Read `docs/approvals.md`. The document being checked must belong to a stage that is `Approved` with a named human approver and a valid date. If not, stop and report; unapproved drafts are not synchronized.

## Inputs
- The source document and its synced copy. Today `scripts/sync-docs.js` supports only one fixed pair: `docs/requirements.md` to `docs/requirements-copy.md`. Other pairs are not supported until the script is generalised (planned for a later phase).
- `src/sync/sync-engine.js` (the comparison logic the script uses)

## Procedure (read-only check)
1. Confirm which pair is being checked. If it is not the supported pair, say so and stop.
2. Read the source. If it is missing or empty, report the error (the sync engine rejects empty source content). Stop.
3. Read the copy. If it does not exist, report "copy not present"; do not create it.
4. Compare them with a read-only method (for example a diff or the sync engine's `updated` result without writing) and report: identical, different (with a short diff summary) or copy missing.
5. Report the result and what running the sync would change.

## Procedure (write, only when explicitly instructed)
Run `npm run sync` only if the human explicitly asks for it in this conversation, naming the document. Before running:
1. Show what will be overwritten (the diff from the check above).
2. Confirm the human wants that overwrite.
After running, report the script's actual output and re-run the read-only check to confirm the result.

## Output
A short sync report in the conversation: pair checked, status (identical, different, missing), differences. It does not modify `docs/pr-description.md` unless the invoking agent includes the report there as part of its own stage.

## Checklist
- [ ] Source stage is Approved
- [ ] Nothing was written without explicit human instruction
- [ ] Missing or empty files were reported, not silently handled
- [ ] Script output, if run, is quoted exactly

## Stop conditions
- Unsupported document pair, unapproved source, missing source.
- No explicit instruction to write: stay read-only.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. Never publish, overwrite or modify documents without explicit human instruction. Do not commit or push.
