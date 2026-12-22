---
name: implementation-planning
description: Procedure for SDLC stage 4. Converts approved requirements, architecture and design-review findings into prioritised, dependency-ordered implementation tasks in docs/impl-plan.md. Used by planning-agent.
---

# implementation-planning

## Purpose
Produce an actionable plan of small implementation tasks, each with files, acceptance criteria and tests, so stage 5 can implement exactly what the human approves.

## Precondition
Read `docs/approvals.md`. Stages 1, 2 and 3 must be `Approved` with a named human approver and a valid date. If not, stop and report which stage blocks you.

## Inputs
- `docs/requirements.md`, `docs/architecture.md`, `docs/design-review.md`
- Existing `docs/impl-plan.md`
- Existing `src/`, `scripts/`, `tests/`, `package.json`, `.github/`

## Procedure
1. Read the existing `docs/impl-plan.md`, then the three input documents. Note any unresolved design-review findings.
2. Inspect the existing code and identify what is reusable, so tasks extend it rather than duplicate it.
3. Break the work into small implementation tasks (not lifecycle stages). Each task is independently testable.
4. For each task record: Task ID (T-01, ...), name, description, priority, dependencies, files affected, expected outcome, acceptance criteria, testing requirements, status (`Pending`, `Blocked`).
5. Order tasks by dependency. Show the order explicitly.
6. Mark a task `Blocked` if it depends on an unresolved design finding, a missing decision or an unconfigured integration. State what unblocks it.
7. Add tasks for unit and integration tests, error handling, input validation and documentation checks where applicable.
8. Record risks, assumptions and the verification plan. Estimate complexity only where evidence supports it.
9. Update the document in place and report what you kept, changed and added.

## Output
`docs/impl-plan.md` with: Objective, Scope, Implementation Tasks, Task Dependencies, Blocked Tasks, Risks and Assumptions, Verification Plan, Human Approval (left pending).

## Checklist
- [ ] Every requirement is covered by at least one task, or listed as out of scope
- [ ] Every task has acceptance criteria and a test requirement
- [ ] Dependencies are acyclic and no task depends on a later one
- [ ] Unresolved design findings are reflected as Blocked tasks
- [ ] No task is marked complete

## Stop conditions
- Requirements or architecture are ambiguous in a way that changes the tasks: ask the human.
- Stage 3 has an unresolved Critical finding: plan only unaffected work, and say so.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. Do not start implementation.
