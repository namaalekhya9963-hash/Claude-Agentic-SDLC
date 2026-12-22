# Claude Agentic SDLC – Approval Ledger

## Purpose

This is the central human approval ledger for the Claude Agentic SDLC project. It records the approval status of all eight stages of the Agentic SDLC lifecycle.

## Approval Rules

1. Only a human can approve a stage. The human project owner must manually update the status to `Approved`, enter their own name in the Approver column, and enter the approval date in `YYYY-MM-DD` format.
2. Agents, including the Orchestrator, must never set a stage to `Approved` or fill in the human Approver and Approval Date fields.
3. The Approver must be a real person's name. Agent names, `Claude`, and `Orchestrator` are invalid.
4. Stages must execute sequentially from Stage 1 through Stage 8. A stage cannot start until all preceding stages have valid human approvals.
5. If an approved stage artifact changes, its approval becomes invalid. The Orchestrator must revalidate the stage and handle downstream approval resets according to the workflow rules.
6. Agents may update only these statuses: `Draft`, `Awaiting Approval`, `Changes Requested`, and `Blocked`.
7. After manually updating this ledger, save the file and run `/sdlc` so the Orchestrator can validate the approval entries.

**Available statuses:** `Not Started`, `Draft`, `Awaiting Approval`, `Approved`, `Changes Requested`, `Blocked`.

## Approval Ledger

| # | Stage | Agent | Document | Status | Approver | Approval Date | Notes |
|---|---|---|---|---|---|---|---|
| 1 | Requirements | requirements-agent | docs/requirements.md | Approved | Alekhya Nama | 2026-12-22 | Human approval recorded. |
| 2 | Architecture | architecture-agent | docs/architecture.md | Draft | | | Previous approval requires revalidation because the artifact changed. |
| 3 | Design Review | design-review-agent | docs/design-review.md | Not Started | | | Pending design review and resolution or documentation of outstanding findings. |
| 4 | Implementation Planning | planning-agent | docs/impl-plan.md | Not Started | | | Awaiting valid approval of Stage 3 and revalidation of the implementation plan. |
| 5 | Implementation | implementation-agent | src/, scripts/, tests/ | Not Started | | | Awaiting completion and approval of prerequisite stages. |
| 6 | Code Review | code-review-agent | docs/code-review.md | Not Started | | | Pending implementation. |
| 7 | Verification | verification-agent | docs/verification.md | Not Started | | | Pending code review and final verification evidence. |
| 8 | Pull Request Preparation | pr-agent | docs/pr-description.md | Not Started | | | Pending successful verification and human approval. |

## Validated Baselines

The Orchestrator records validated approval baselines after checking a human approval.

The SHA-256 fingerprint (first 16 characters) identifies the artifact version approved at validation time.

If an approved artifact changes, the approval is invalidated according to the workflow rules.

These records are historical bookkeeping evidence and do not replace human approval. A historical baseline must not be treated as confirmation that the current artifact remains approved.

| # | Stage | Artifact hashed | SHA-256 (first 16 characters) | Recorded On |
|---|---|---|---|---|
| 1 | Requirements | docs/requirements.md | eff906e82401191c | 2026-12-22 |
| 2 | Architecture | docs/architecture.md | 2ebb4f0d9bc0f335 | 2026-12-22 |

## Change Log

| Date | Event | Detail |
|---|---|---|
| 2026-12-22 | Ledger created and updated | Initial human approval entries recorded for Requirements, Architecture and Implementation Planning. |
| 2026-12-22 | Approval sequence corrected | Architecture approval marked for revalidation because its artifact changed. Implementation Planning approval reset pending Design Review and plan revalidation. Historical baseline records retained. |