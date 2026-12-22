---
name: task-implementation
description: Procedure for SDLC stage 5. Implements one human-approved task from docs/impl-plan.md test-first, runs npm test and reports real results. Used by implementation-agent.
---

# task-implementation

## Purpose
Implement a single approved task safely: smallest change, tests first, existing behaviour preserved, evidence recorded.

## Precondition
Read `docs/approvals.md`. Stages 1 to 4 must be `Approved` with a named human approver and a valid date. In particular stage 4 (the plan) must be approved. If not, stop and report that implementation is blocked. Write no code.

## Inputs
- The task ID to implement, from `docs/impl-plan.md`
- `docs/requirements.md`, `docs/architecture.md`, `docs/design-review.md`
- Existing `src/`, `scripts/`, `tests/`, `package.json`

## Procedure
1. Confirm the task exists in the plan, is not `Blocked`, and that its dependencies are complete with evidence.
2. Read the task's files and the tests that cover them. Run `npm test` and record the baseline result.
3. Write or extend tests for the task's acceptance criteria first (Node's built-in `node:test`; add no dependency). Run them and confirm they fail for the expected reason.
4. Implement the smallest change that meets the acceptance criteria. Reuse existing modules. Validate inputs, handle missing files and errors explicitly, and never log or hard-code secrets.
5. Run `npm test`. All tests must pass. If anything fails, fix it or stop and report; never weaken a test to pass.
6. Update only this task's status in `docs/impl-plan.md`, and only to what the evidence supports (`Implemented, awaiting review` when tests pass).
7. Add a CHANGELOG entry if the change is notable.
8. Report: files changed, the actual `npm test` output (counts), anything not done.

## Output
Code and test changes limited to the task's listed files, the task status line in the plan, and a report containing real test output.

## Checklist
- [ ] Only files listed for the task were touched (or the extra file is justified in the report)
- [ ] New behaviour has tests; existing tests still pass
- [ ] Input validation and error paths are covered
- [ ] No secrets, no new dependencies, no unrelated refactoring
- [ ] Status reflects evidence, not intention

## Stop conditions
- Plan not approved, task blocked or dependency incomplete.
- Task needs a change to requirements, architecture or approved design: stop and ask.
- Tests cannot be run: report this; do not claim success.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. Do not commit, push, create a PR or merge. Hand off to code review; do not review your own change as final.
