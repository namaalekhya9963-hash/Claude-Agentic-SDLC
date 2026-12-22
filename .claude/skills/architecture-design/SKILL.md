---
name: architecture-design
description: Procedure for SDLC stage 2. Maps approved requirements to components, data flow, integration points, security and error handling in docs/architecture.md, reusing existing code. Used by architecture-agent.
---

# architecture-design

## Purpose
Produce or update `docs/architecture.md` so each requirement is covered by a named component with a clear responsibility, reusing what already exists.

## Precondition
Read `docs/approvals.md`. Stage 1 (Requirements) must be `Approved` with a named human approver and a valid date. If not, stop and report which stage blocks you. Do not do the work.

## Inputs
- `docs/requirements.md`
- Existing `docs/architecture.md`
- Existing code: `src/`, `scripts/`, `tests/`, `package.json`, `.github/`

## Procedure
1. Read the existing `docs/architecture.md` and the requirements in full.
2. Inspect the existing code and list what can be reused (modules, scripts, tests, CI).
3. For each functional and non-functional requirement, identify the component that satisfies it. Mark any requirement with no component as a gap.
4. Describe each component: responsibility, inputs, outputs, dependencies.
5. Describe the flow end to end: source input and validation, processing, synchronization, documentation output, verification, human approval. Include the data flow and integration points. State clearly which integrations (for example Jira or GitHub APIs) are not configured and therefore not assumed.
6. Cover security (secrets, input validation, approvals) and error handling (missing files, invalid input, failures, conflicts).
7. Justify technology choices. Add no service, database or dependency unless a requirement needs it; if one seems needed, record it as a recommendation for human decision.
8. Update the document in place, preserving existing headings. Add a requirement-to-component coverage table.
9. Report what you kept, changed and added, plus any gaps and decisions needing the human.

## Output
`docs/architecture.md` containing: Overview, Component responsibilities, Existing components, Technology choices, System and data flow, Integration points, Security considerations, Error handling, Principles, and a requirement coverage table.

## Checklist
- [ ] Every requirement maps to a component, or is listed as a gap
- [ ] Existing components are reused or their replacement is justified
- [ ] No unnecessary infrastructure introduced
- [ ] Unconfigured integrations are labelled as such
- [ ] No production code written

## Stop conditions
- Requirements contradict each other or are incomplete in a way that changes the design: report and ask.
- Stage 1 is not approved: stop.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval.
