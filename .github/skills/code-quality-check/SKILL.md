---
name: code-quality-check
description: Procedure for SDLC stage 6. Reviews implemented changes for correctness, security, error handling, tests, duplication and dependency safety, and records severity-rated findings in docs/code-review.md. Used by code-review-agent.
---

# code-quality-check

## Purpose
Find defects before Pull Request preparation and record them as rated, file-specific findings. Review only; never modify code.

## Precondition
Read `docs/approvals.md`. Stages 1 to 5 must be `Approved` with a named human approver and a valid date. If not, stop and report which stage blocks you.

## Inputs
- `docs/requirements.md`, `docs/impl-plan.md` (acceptance criteria)
- The changed files in `src/`, `scripts/`, `tests/`, `package.json`, `.github/`
- Existing `docs/code-review.md`

## Procedure
1. Identify the changed files: from the plan's file list and, once the repo has commits, `git diff`. State how you determined them.
2. Read each changed file and its tests in full.
3. Review in this order, recording a result for each area: correctness against acceptance criteria; security (secrets, credentials, unsafe path or input handling); input validation; error handling (missing files, bad input); test coverage and edge cases; duplication and readability; dependency safety (new or changed dependencies).
4. Run `npm test` for context and quote the real result. Do not fix anything.
5. For each finding record: ID (CR-01, ...), area, description, severity (Critical, High, Medium, Low), affected file and line, recommended correction, and whether it is a finding (defect) or a recommendation (improvement).
6. Mark a finding **blocking** if it is Critical or High and unresolved.
7. Update the document in place, replacing "Pending" rows with actual results.
8. State a recommendation (for example "do not proceed" or "proceed after fixes"). It is a recommendation to the human, not an approval.

## Output
`docs/code-review.md` with: Review summary, Findings table (ID, Area, Finding, Severity, File, Recommendation, Type, Status), Blocking issues, Test result observed, Recommendation, Approval status (left pending).

## Checklist
- [ ] Every review area has a result
- [ ] Every finding names a file and has a severity
- [ ] Findings and recommendations are distinguished
- [ ] Blocking issues are listed separately
- [ ] No code was modified; no approval claimed

## Stop conditions
- No implementation to review: report that and stop.
- Blocking findings: say the workflow should return to stage 5 and let the Orchestrator and the human decide.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. Never silently modify reviewed code. Never ignore a security finding.
