---
name: requirements-analysis
description: Procedure for SDLC stage 1. Turns a user story, Jira or Confluence content or a provided document into clear, testable requirements in docs/requirements.md, flagging gaps instead of inventing facts. Used by requirements-agent.
---

# requirements-analysis

## Purpose
Produce or update `docs/requirements.md` so every requirement is clear, testable and traceable to a source. The agent defines your role; this skill defines the steps.

## Precondition
Stage 1 has no earlier stage. Read `docs/approvals.md` to see the current status of stage 1. If it is already `Approved`, stop and report: changing an approved document invalidates the approval, and the human must decide to reopen it.

## Inputs
- The user story or source material supplied by the human (Jira is the source of truth only when Jira content is actually provided; no Jira connection is assumed)
- Existing `docs/requirements.md`, `README.md`, `CLAUDE.md`

## Procedure
1. Read the existing `docs/requirements.md` fully before changing anything. Note which sections exist.
2. Read the provided source material. List what it states explicitly.
3. Extract: business objective, problem statement, functional requirements, non-functional requirements, constraints.
4. For each requirement, check it is a single, testable statement. Split or reword vague ones ("fast", "user friendly") and mark the rewording as a proposal.
5. Record assumptions and dependencies separately from requirements.
6. List every gap, ambiguity or conflict as an Open Question. Ask the human about blocking ones. Do not fill them in yourself.
7. Update the document in place. Keep existing headings and numbering; add only the missing sections. Do not regenerate it from scratch.
8. Report what you kept, changed and added, and any requirement you could not source.

## Output
`docs/requirements.md` containing: Project Overview, Objective, Problem Statement, Functional Requirements, Non-Functional Requirements, Acceptance Criteria, Dependencies, Assumptions, Constraints, Open Questions.

## Checklist
- [ ] Every requirement traces to the source material or is labelled "proposed"
- [ ] No implementation detail presented as a requirement
- [ ] Every acceptance criterion can be checked by a test or inspection
- [ ] Open Questions list is complete; nothing guessed

## Stop conditions
- Source material is missing or contradicts itself on a core point: ask the human, do not proceed.
- Stage 1 is already approved: stop, as above.

## Boundaries
Never edit `docs/approvals.md`, never mark a stage `Approved`, never claim or imply approval. The human confirms requirements by editing the ledger.
