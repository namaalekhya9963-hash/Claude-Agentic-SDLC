---
name: design-review
description: Procedure for SDLC stage 3. Reviews the architecture against the requirements with a fixed checklist and records severity-rated findings in docs/design-review.md. Used by design-review-agent.
---

# design-review

## Purpose
Find design risks and gaps before implementation and record them as explicit, rated findings. A finding is never silently resolved.

## Precondition
Read `docs/approvals.md`. Stages 1 and 2 must be `Approved` with a named human approver and a valid date. If not, stop and report which stage blocks you.

## Inputs
- `docs/requirements.md`, `docs/architecture.md`
- Existing `docs/design-review.md`
- Existing code and tests, to judge feasibility and reuse

## Procedure
1. Read the existing `docs/design-review.md`, then the requirements and architecture.
2. Walk this checklist and record a result for each item: requirements alignment, component completeness, security (secrets, input validation, approvals), error handling and failure scenarios, data flow, scalability and maintainability, integration feasibility, testability, human-approval coverage.
3. For every problem, create a finding with: ID (DR-01, DR-02, ...), review area, description, affected component, severity, recommendation, status.
4. Severity scale: **Critical** (design cannot meet a requirement or is unsafe), **High**, **Medium**, **Low**. Give a one-line reason for each rating.
5. List accepted design decisions separately, with the reason accepted.
6. Keep existing finding IDs and statuses. Add new findings; never delete or close one yourself.
7. State the overall result: number of findings per severity and whether any Critical finding is unresolved.
8. Update the document in place and report what you kept, changed and added.

## Output
`docs/design-review.md` containing: Objective, Scope, Findings table (ID, Area, Finding, Severity, Affected component, Recommendation, Status), Recommendations, Accepted decisions, Unresolved findings, Approval status (left as pending for the human).

## Checklist
- [ ] Every checklist area has a recorded result, even if "no issue found"
- [ ] Every finding has severity, affected component and a recommendation
- [ ] Unresolved Critical findings are called out as blocking later stages
- [ ] No finding was closed or downgraded without human decision

## Stop conditions
- Architecture is missing or unreadable: stop and report.
- A Critical finding exists: report it as blocking and recommend the stage be set `Blocked`; the Orchestrator sets the status.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. Do not modify production code.
