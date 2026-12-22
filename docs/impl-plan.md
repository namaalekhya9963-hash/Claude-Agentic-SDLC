# Claude Agentic SDLC – Implementation Plan

> **Revalidation status:** This plan was revalidated on 2026-12-22 against the updated `docs/architecture.md`, governance components, gates G1–G8/GS/GP, Change Record and all 14 Design Review findings (DR-01 to DR-14).
>
> This revised plan is a draft and is not approved. It requires human re-approval. No approval is claimed or implied. No remaining implementation tasks may start until the required human approvals and prerequisites are satisfied.

## 1. Objective

Define the tasks required to enhance the existing Automated Documentation Sync application using Claude Agentic SDLC capabilities, including the fixes and governance work raised by the Stage 3 Design Review.

## 2. Scope

### Included

- Lifecycle tasks T01–T09 retained from the earlier plan.
- Hardening of existing synchronization code (`src/sync/sync-engine.js`, `scripts/sync-docs.js`).
- Input validation and error handling.
- Pre-sync approval and baseline validation.
- Synchronization change reporting.
- Requirement IDs and a traceability table.
- Secret-scanning mechanism and test coverage.
- Verification of hook enforcement.
- Documentation consistency checks.
- Code review, verification and PR preparation.

### Excluded

- Jira or GitHub API integration because these integrations are not configured. Provided-document input remains the baseline (DR-07).
- New services, databases or infrastructure because they are not required.
- Generalising synchronization to multiple document pairs (DR-12).
- Retiring or reworking `markdown-generator.js` (DR-13).
- Editing the approval ledger, architecture or design-review documents through this plan. Their ownership and approval boundaries must be respected.
- Publishing, committing, pushing or creating a PR without explicit human permission under gate GP.

## 3. Implementation Tasks

Status values: `Pending`, `Blocked`, `In Progress`, `Completed`.

No remaining implementation task is authorised to start until this revised plan receives human approval and its prerequisites are satisfied.

### 3.1 Lifecycle Tasks

| Task ID | Task | Priority | Dependency | Status |
|---|---|---|---|---|
| T01 | Requirements analysis | High | None | Stage 1 recorded Approved in the ledger |
| T02 | Architecture design | High | T01 | Previous approval requires revalidation because architecture changed |
| T03 | Design review | High | T02 | Findings recorded; Stage 3 approval pending |
| T04 | Implementation planning | High | T03 | Revised plan; human reapproval required |
| T05 | Agent workflow implementation | High | T04 and human approval | Existing implementation; verification and any authorised corrections remain |
| T06 | Documentation synchronization improvements | High | T05 | Blocked; addressed by T14–T19 |
| T07 | Code review | High | T05, T06 | Blocked; addressed by T23 |
| T08 | Verification and testing | High | T05, T06 | Blocked; addressed by T24 |
| T09 | Pull Request preparation | High | T07, T08 | Blocked; addressed by T25 |

T05 (agent workflow: agents, skills, hooks and `/sdlc`) already exists in the repository. The remaining work is to verify its behaviour and make only human-authorised corrections. No complete rewrite is planned.

### 3.2 Prerequisite Tasks

**T10 – Resolve DR-01: Approval sequencing**

- Description: Obtain a human decision on Stage 3 Design Review and the revised Stage 4 Implementation Plan. The previous Stage 4 approval was recorded before Stage 3 and has since been reset in the approval ledger.
- Priority: Critical path.
- Dependencies: Human action.
- Files: `docs/approvals.md` (human-controlled).
- Expected outcome: Stage 3 receives a valid human decision and approval where appropriate. The revised Stage 4 plan can then receive its own human approval.
- Acceptance: The ledger records valid sequential human approvals with real approver names and dates. The Orchestrator can validate the entries.
- Testing: Ledger validation and approval-gate checks.
- Status: Blocked pending human approval decisions.

**T11 – Resolve DR-03: Hook registration and enforcement**

- Description: Hook scripts are registered in `.claude/settings.json`. The registration includes H1–H6-related hook commands and H3/H4 lifecycle events.
- Existing checks: JSON syntax, registered hook paths and Node.js syntax checks have passed.
- Remaining work: Verify actual hook loading and blocking behaviour in a live Claude Code runtime session.
- Priority: High.
- Dependencies: Human-controlled configuration and runtime access.
- Files: `.claude/settings.json`, `.claude/hooks/`, `.claude/hooks/hooks.config.json`.
- Expected outcome: Demonstrated enforcement of an unapproved action, or a documented limitation if live enforcement cannot be demonstrated.
- Acceptance: Actual blocking evidence is recorded in `docs/verification.md`. Registration alone must not be treated as proof of enforcement.
- Testing: `npm test` and live runtime demonstration when Claude Code access is available.
- Status: Partially completed; runtime verification pending.

**T12 – Resolve DR-02: Pre-sync gate contract and regression baseline**

- Description: Define and confirm the pre-sync gate contract:
  1. The source must be `Approved` in the ledger.
  2. The approver must be a valid human with a valid approval date.
  3. The source hash must match its validated baseline.
  4. Hashing must reuse the canonical method in `.claude/hooks/ledger-hash.mjs`, or an equivalent method confirmed to produce the same SHA-256 prefix.
  5. Missing ledger rows, missing baselines and malformed approval data must fail closed.
  6. A read-only check mode must be supported.
- Priority: High.
- Dependencies: T10 and valid human approval data.
- Files: No implementation files changed by this task.
- Existing test evidence: The latest recorded automated execution reported 35 tests passed and 0 failed. This result is recorded as existing test evidence, not automatically as an unchanged-code baseline.
- Expected outcome: Human-confirmed gate contract and documented test evidence.
- Acceptance: Gate contract is confirmed during plan approval. Any formal pre-change baseline must be established through an actual execution at the appropriate point.
- Testing: `npm test`.
- Status: Pending human confirmation.

### 3.3 Implementation Tasks

**T13 – Requirement IDs and traceability table (DR-05)**

- Description: Propose IDs for the 11 functional requirements (FR-1 to FR-11) and the NFRs: Security, Maintainability, Reliability, Testability, Traceability, Consistency and Usability.
- Add a requirement-to-task-to-test mapping.
- Changes to approved `docs/requirements.md` require human approval.
- Priority: Medium.
- Dependencies: Plan reapproval.
- Files: `docs/impl-plan.md`, and `docs/requirements.md` only with human authorisation.
- Acceptance: Every FR and NFR maps to a task or an explicitly documented out-of-scope item. The mapping is carried into verification.
- Testing: Documentation consistency check.
- Status: Pending.

**T14 – Harden `syncDocument` input validation (DR-04)**

- Description: Reject non-string input with a clear error while preserving existing empty/whitespace rejection and existing valid return behaviour.
- Priority: High.
- Dependencies: Plan reapproval and T12.
- Files: `src/sync/sync-engine.js`, `tests/sync-engine.test.js`.
- Acceptance: Existing tests continue passing and new tests cover null, number, object and undefined inputs.
- Testing: Unit tests.
- Status: Pending.

**T15 – Pre-sync approval and baseline gate function (DR-02)**

- Description: Add a separate reusable function, such as `src/sync/approval-check.js`, that:
  - Reads `docs/approvals.md` without modifying it.
  - Finds the relevant source-document approval row.
  - Confirms valid human approval and date.
  - Compares the source hash with the validated baseline.
  - Returns a structured result indicating whether synchronization is allowed and, if not, why.
- No ledger writes and no new runtime dependencies.
- Priority: High.
- Dependencies: T10, T11, T12 and T14.
- Files: New `src/sync/approval-check.js`, new `tests/approval-check.test.js`.
- Acceptance: Tests cover approved and matching input, unapproved input, invalid approvers, missing row, missing baseline, hash mismatch, missing or unreadable ledger and malformed ledger.
- Testing: Unit tests using isolated fixture ledgers.
- Status: Blocked pending prerequisites.

**T16 – Harden `scripts/sync-docs.js` I/O and errors (DR-04, DR-10)**

- Description:
  - Treat only `ENOENT` as a missing destination.
  - Treat other read errors as failures.
  - Restrict source and destination paths to `docs/`.
  - Reject path traversal.
  - Detect conflicting destination content.
  - Report what changed.
  - Avoid overwriting conflicts without human instruction.
  - Use defined exit codes from Section 7.1.
- Priority: High.
- Dependencies: T14 and T15.
- Files: `scripts/sync-docs.js`, new `tests/sync-docs-script.test.js`.
- Acceptance: Existing valid copy behaviour is preserved. Failure scenarios have corresponding tests.
- Testing: Integration tests using temporary directories.
- Status: Blocked pending prerequisites.

**T17 – Wire the gate into synchronization and add check-only mode (DR-02, GS)**

- Description: Ensure `sync-docs.js` calls the approval gate before any write. Add a read-only `--check` mode.
- Priority: High.
- Dependencies: T15 and T16.
- Files: `scripts/sync-docs.js`, `package.json` if necessary, tests.
- Acceptance:
  - Unapproved or hash-mismatched sources produce no write.
  - Failed approval checks return non-zero exit codes.
  - `--check` never writes files.
- Testing: Integration tests.
- Status: Blocked pending prerequisites.

**T18 – Secret-scan mechanism (DR-06)**

- Description: Define ownership through the Code Review Agent and CI.
- Implement a dependency-free Node.js script to scan tracked text files for common credential patterns, including:
  - Private key headers.
  - GitHub token patterns.
  - AWS access-key patterns.
  - Hard-coded bearer tokens.
  - Password and token assignments.
- Add a CI step in `.github/workflows/ci.yml`.
- Confirm `.gitignore` excludes credential files.
- Priority: Medium.
- Dependencies: Plan reapproval.
- Files: New `scripts/secret-scan.js`, `tests/secret-scan.test.js`, `.github/workflows/ci.yml`, optionally `.gitignore`.
- Acceptance: Clean repository passes the scan; isolated fake-token test fixtures are detected; secrets are not printed in output.
- Testing: Unit tests and CI execution.
- Status: Pending.

**T19 – Extend tests for reused code and regression coverage (DR-11)**

- Description: Add tests for synchronization script paths and error handling, plus basic characterisation tests for existing `src/index.js` and `src/utils/logger.js` behaviour.
- Priority: Medium.
- Dependencies: T12.
- Files: `tests/*.test.js`.
- Acceptance: Existing tests continue passing; new tests pass; results are compared with available baseline evidence.
- Testing: `npm test`.
- Status: Pending.

**T20 – Logger redaction guidance (DR-14)**

- Description: Document that logs must not include document contents, credentials or sensitive external input. Add a redaction helper only if required by actual logging behaviour.
- Priority: Low.
- Dependencies: T16.
- Files: `src/utils/logger.js` and tests only if changes are needed.
- Acceptance: Failure messages contain useful error information without exposing file contents or credentials.
- Testing: Relevant unit tests.
- Status: Pending; human may approve deferral.

**T21 – Failure matrix and Jira input rule documentation (DR-07, DR-10)**

- Description:
  - Maintain the failure matrix in Section 7.1.
  - Document Jira as optional.
  - Use provided documents as the baseline input.
  - If tokens are ever used, obtain them from environment variables and never write them into documentation.
- Priority: Medium.
- Dependencies: Plan reapproval.
- Files: `docs/impl-plan.md`, `README.md`.
- Acceptance: Each failure scenario identifies detector, response, owner and reporting location. README explains the optional Jira rule.
- Testing: Documentation consistency check.
- Status: Pending.

**T22 – Documentation consistency checks**

- Description: Compare README, `CHANGELOG.md`, `docs/*` and actual behaviour. Confirm handling of `docs/requirements-copy.md` is consistent with `.gitignore`. Use the documentation-sync skill in read-only mode.
- Priority: Medium.
- Dependencies: Relevant implementation tasks.
- Files: `README.md`, `CHANGELOG.md`, `docs/*`.
- Acceptance: Contradictions are corrected or explicitly documented.
- Testing: Documentation review.
- Status: Blocked until the relevant tasks are complete.

### 3.4 Lifecycle Review Tasks

**T23 – Code Review (Stage 6)**

- Dependencies: T14–T20 and Stage 5 evidence.
- Files: `docs/code-review.md`.
- Acceptance: Findings recorded with severity, including security and secret-scan checks.
- Testing: Rerun `npm test` after any corrections.
- Status: Blocked.

**T24 – Verification (Stage 7)**

- Dependencies: T23.
- Files: `docs/verification.md`.
- Acceptance:
  - Actual `npm test` output recorded.
  - Traceability table completed.
  - DR-03 enforcement evidence recorded, or limitation explicitly documented.
  - Secret-scan result recorded.
  - Outstanding defects and limitations documented.
- Status: Blocked.

**T25 – Pull Request Preparation (Stage 8)**

- Dependencies: T24 and T22.
- Files: `docs/pr-description.md`, `CHANGELOG.md`.
- Acceptance: PR description includes actual test evidence, known limitations and deferred findings.
- Commit, push and PR creation require explicit human permission under gate GP. Agents must not merge the PR.
- Status: Blocked.

## 4. Task Dependencies

Execution order:

1. Human decision on T10 and Stage 3 approval.
2. Human approval of this revised implementation plan before Stage 4 can be approved.
3. T11 hook enforcement verification and T12 gate contract confirmation.
4. T13, T18, T19 and T21 can proceed after plan approval and their prerequisites.
5. T14 after T12.
6. T15 after T10–T12 and T14.
7. T16 after T14 and T15.
8. T17 after T15 and T16.
9. T20 after T16.
10. T22 after the tasks it checks.
11. T23, followed by T24, followed by T25.

Parallel tasks after plan approval: T13, T18, T19 and T21.

## 5. Blocked Tasks

| Task | Blocked by | What unblocks it |
|---|---|---|
| Implementation tasks | Revised plan not approved and Stage 3 not approved | Human approval of the required stages and revised plan |
| T10 | Human decision | Human updates the ledger with valid sequential decisions |
| T11 | Live runtime verification | Claude Code runtime access and blocking demonstration |
| T12 | Human confirmation of gate contract | Human confirms contract and appropriate baseline evidence |
| T15, T16, T17 | T10–T12 and preceding task dependencies | Prerequisites completed |
| T20 | T16 | T16 completed |
| T22–T25 | Preceding tasks and required stage approvals | Predecessors completed; explicit human permission for publication |

## 6. Risks and Assumptions

### Risks

- Hook commands are registered, but live Claude Code enforcement remains unverified (DR-03).
- The previous Stage 4 approval was recorded before Stage 3 (DR-01); the ledger has since been corrected.
- Architecture changes may invalidate earlier approvals and baselines.
- Reusing the canonical hash logic from `.claude/hooks/ledger-hash.mjs` may require careful module compatibility.
- Windows path and line-ending differences may affect hashing.
- Source documentation may be incomplete or outdated.
- Conflicting information and missing test coverage may affect synchronization reliability.
- Some earlier test files were not reviewed in detail during the original planning exercise.

### Assumptions

- Node.js 24 and the built-in test runner.
- No new runtime dependencies.
- No Jira or GitHub API access is assumed.
- GitHub operations remain subject to explicit human authorisation.
- The approval ledger remains parseable as a Markdown table.

Complexity estimates are not included because there is insufficient evidence to support reliable estimates.

## 7. Verification Plan

- Record actual test results before and after implementation changes.
- Do not describe an execution as an unchanged-code baseline unless that is established by evidence.
- Run `npm test` after relevant changes.
- Unit-test input validation, approval checks and secret scanning.
- Integration-test synchronization using isolated temporary directories.
- Test negative and failure scenarios.
- Demonstrate hook enforcement or document the runtime limitation.
- Verify CI runs the test suite and secret scan.
- Complete documentation consistency and traceability checks.
- Record only actual execution results in `docs/verification.md`.

### 7.1 Failure Matrix (Proposed, DR-10)

| Condition | Detector | Response | Owner | Reported In |
|---|---|---|---|---|
| Source file missing | `sync-docs.js` | Stop, no write, exit 1 | Sync script | stderr |
| Non-string or empty content | `syncDocument` | Clear error, exit 1 | Sync engine | stderr |
| Destination unreadable for a reason other than ENOENT | `sync-docs.js` | Stop, no overwrite, exit 1 | Sync script | stderr |
| Path outside `docs/` | `sync-docs.js` | Reject, exit 1 | Sync script | stderr |
| Source not approved, invalid approver, missing baseline or hash mismatch | Approval gate | Block write, exit 2 | Approval gate | stderr and `--check` output |
| Ledger missing or malformed | Approval gate | Fail closed, exit 2 | Approval gate | stderr |
| Destination edited since last sync | `sync-docs.js` | Report conflict, no write without human instruction, exit 3 | Sync script | stderr |
| Stage prerequisites unmet | Orchestrator and hooks | Block progression | Orchestrator | `/sdlc` status |

Exit codes 1, 2 and 3 are proposed and require human confirmation before implementation.

## 8. Traceability and Design-Finding Mapping

### 8.1 Requirement Mapping (Proposed IDs)

| Requirement | Tasks |
|---|---|
| FR-1 to FR-5: Analysis, architecture, review and planning | T01–T04 |
| FR-6: Implement approved tasks | T14–T20 |
| FR-7: Code quality and security review | T18, T23 |
| FR-8: Automated verification | T19, T24 |
| FR-9: Synchronize approved documentation | T15, T16, T17 |
| FR-10: PR descriptions and checklists | T25 |
| FR-11: Human approval | T10, T11, T12, T15 and T17 |
| NFR Security | T15, T18, T20 |
| NFR Maintainability | T14–T17 |
| NFR Reliability | T14, T16 |
| NFR Testability | T19 and task-specific tests |
| NFR Traceability | T13 |
| NFR Consistency | T22 |
| NFR Usability | T16 and T25 |

### 8.2 Design Finding Disposition

These are planned actions, not resolutions. Findings remain open in `docs/design-review.md` until evidence supports their resolution.

| Finding | Severity | Planned Handling |
|---|---|---|
| DR-01 | High | T10; human decision and sequential approval correction |
| DR-02 | High | T12, T15 and T17 |
| DR-03 | High | T11; registration completed, runtime verification pending |
| DR-04 | Medium | T14 and T16 |
| DR-05 | Medium | T13 |
| DR-06 | Medium | T18 |
| DR-07 | Medium | T21 |
| DR-08 | Medium | Draft architecture update; human reapproval and verification required |
| DR-09 | Medium | Draft architecture gate table; human reapproval and verification required |
| DR-10 | Medium | T16 and T21 |
| DR-11 | Medium | T12 and T19 |
| DR-12 | Low | Proposed deferral; human acceptance required |
| DR-13 | Low | Proposed deferral; human acceptance required |
| DR-14 | Low | T20; human may approve deferral |

A finding is considered resolved only when implementation or an approved disposition is supported by evidence in the design-review and verification documents.

## 9. Human Approval

**Status:** Pending human approval.

This revised plan has not been approved. The earlier Stage 4 approval applied to the earlier plan version and was reset because of the approval sequence and subsequent artifact changes.

Required human decisions:

1. Review and decide Stage 3 Design Review.
2. Review and approve this revised implementation plan when Stage 3 prerequisites are satisfied.
3. Confirm the T11 runtime enforcement approach and limitation.
4. Confirm the T12 pre-sync gate contract and proposed exit codes.
5. Decide whether the proposed deferrals for DR-12 and DR-13 are acceptable.

The human project owner must manually record any approval in `docs/approvals.md`. The Orchestrator may validate human entries but must never create human approval.

## 10. Change Record

| Item | Change | Reason |
|---|---|---|
| Header and Section 9 | Clarified draft and pending approval status | DR-01 |
| Section 2 | Retained explicit scope and exclusions | Design review requirements |
| Section 3 | Retained T01–T09 and detailed T10–T25 | DR-01 to DR-14 |
| T10 | Updated approval sequencing and prerequisites | Corrected approval ledger |
| T11 | Updated hook registration status | `.claude/settings.json` now contains hook registrations |
| T12 | Corrected test baseline wording | Existing 35-pass execution must not be misrepresented |
| Sections 4–6 | Updated dependencies, blocked tasks, risks and assumptions | Current project status |
| Sections 7–8 | Retained verification matrix, traceability and finding mapping | DR-05, DR-10 and DR-11 |
| Not changed | `docs/approvals.md`, `docs/design-review.md`, `docs/architecture.md`, `docs/requirements.md` and implementation code | Ownership and approval boundaries |