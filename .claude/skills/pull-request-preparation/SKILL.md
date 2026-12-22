---
name: pull-request-preparation
description: Procedure for SDLC stage 8. Assembles a reviewable Pull Request description, test evidence, limitations, reviewer checklist and changelog entry in docs/pr-description.md from the earlier stage documents. Prepares only; never publishes. Used by pr-agent.
---

# pull-request-preparation

## Purpose
Prepare a complete, honest PR description from verified evidence. Preparation only: nothing is committed, pushed, created or merged.

## Precondition
Read `docs/approvals.md`. Stages 1 to 7 must be `Approved` with a named human approver and a valid date. If not, stop and report which stage blocks you.

## Inputs
- `docs/impl-plan.md`, `docs/code-review.md`, `docs/verification.md`
- `CHANGELOG.md`, existing `docs/pr-description.md`
- Git state (read-only): `git status`, `git diff --stat`, `git log`

## Procedure
1. Read the existing `docs/pr-description.md`, then the plan, code review and verification documents.
2. Inspect the repository state with read-only git commands. If the repository has no commits or no branch to compare, say so; do not invent a diff.
3. List files added, modified and deleted, each with a one-line reason.
4. Write a two-to-three-sentence summary and a clear PR title.
5. Copy test evidence from `docs/verification.md` exactly as recorded (command, counts, date). If verification is missing or failed, say so. If CI has not run, write "CI not run".
6. List known limitations and unresolved findings from the code review and verification.
7. Write the reviewer checklist: requirements alignment, correctness, security, test coverage, documentation, approvals.
8. Add a `CHANGELOG.md` entry if one is not already present, limited to what was actually done.
9. Optionally run the `documentation-sync` skill as a final read-only consistency check, and include its report.
10. Update the document in place and report what you kept, changed and added.

## Output
`docs/pr-description.md` with: Summary, Changes Made, Test Evidence, Known Limitations, Reviewer Checklist, Approval status (pending). Plus a CHANGELOG entry if needed.

## Checklist
- [ ] Every claim is backed by an earlier stage document or a read-only command
- [ ] Test evidence is copied, not paraphrased
- [ ] Limitations are complete; nothing hidden
- [ ] The PR is described as "prepared", never "created"

## Stop conditions
- Verification missing or failed: prepare nothing beyond a note saying why.
- Asked to push, create or merge: refuse and ask for explicit human instruction.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. Do not commit, push, add a remote, create a PR or merge. Do not claim a PR exists unless it was actually created.
