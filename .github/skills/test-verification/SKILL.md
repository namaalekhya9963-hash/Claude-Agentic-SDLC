---
name: test-verification
description: Procedure for SDLC stage 7. Executes the real test suite, checks behaviour against requirements and test scenarios, and records only actual results in docs/verification.md. Used by verification-agent.
---

# test-verification

## Purpose
Prove, with executed evidence, whether the implementation meets the requirements. Record real results only.

## Precondition
Read `docs/approvals.md`. Stages 1 to 6 must be `Approved` with a named human approver and a valid date. If not, stop and report which stage blocks you.

## Inputs
- `docs/requirements.md`, `docs/architecture.md`, `docs/impl-plan.md`, `docs/code-review.md`
- Existing `docs/verification.md` (scenarios TC01 onward)
- `tests/`, `package.json`

## Procedure
1. Read the existing `docs/verification.md` and the acceptance criteria in the requirements and plan.
2. Run `npm test`. Capture the actual totals (tests, passed, failed, skipped) and the date.
3. Map each test scenario (TC01...) to an automated test or a manual check. Mark scenarios with no test as **Not covered**, never as passed.
4. Where a scenario can be checked safely by reading output (missing file, invalid input, empty input), run the check and record what actually happened.
5. Run a simple secret check across the repo (look for tokens, keys, passwords) and record the result and method honestly.
6. Check that documents are complete and consistent with approved sources.
7. For every failure record: scenario, expected vs actual, affected file. Do not hide or reclassify failures.
8. Compute requirements coverage: which requirements have verified evidence and which do not.
9. Update the document in place with actual results, and state the verification status (`Passed`, `Passed with limitations`, `Failed`). This is a technical status, not human approval.

## Output
`docs/verification.md` with: Objectives, Test scenarios with result per scenario, Execution results (counts, date, command), Passed, Failed, Defects, Documentation validation, Requirements coverage, Known limitations, Final verification status.

## Checklist
- [ ] `npm test` was actually executed and the output is quoted
- [ ] Every scenario has a result: Passed, Failed or Not covered
- [ ] No fabricated or assumed results
- [ ] Failures and limitations are stated plainly

## Stop conditions
- Tests cannot be run: record that as the result; do not infer success.
- Failures exist: report them; do not edit code or tests to make them pass.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. Successful verification is not human approval.
