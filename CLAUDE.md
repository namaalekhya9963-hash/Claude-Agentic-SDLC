

# Claude Code Project Instructions

## Project Name

Claude Agentic SDLC

## Use Case

Automated Documentation Sync

## Project Purpose

This repository demonstrates an agent-driven Software Development Life Cycle using Claude Code. Use specialized agents and skills to support each SDLC stage.

## General Instructions

1. Read the relevant documentation under `docs/` before starting a task.
2. Follow the lifecycle order defined in the project documentation.
3. Use the appropriate specialized agent for each SDLC activity.
4. Use existing skills when they match the requested activity.
5. Keep documentation accurate and consistent with the actual implementation.
6. Do not invent test results, approvals, completed tasks or implementation evidence.
7. Do not overwrite existing work without checking its current content.
8. Keep changes focused on the user's requested task.

## Human Approval Rules

- Present requirements for human confirmation.
- Present architecture recommendations for review.
- Record design-review findings before implementation.
- Obtain human approval for the implementation plan.
- Implement only approved tasks.
- Do not mark blocked tasks as completed.
- Present code-review and verification findings clearly.
- Do not claim that a Pull Request has been created unless it has actually been created.

## Documentation Rules

Maintain the following files:

- `docs/requirements.md` – functional and non-functional requirements.
- `docs/architecture.md` – architecture and component responsibilities.
- `docs/design-review.md` – design-review findings and decisions.
- `docs/impl-plan.md` – prioritized implementation tasks and dependencies.
- `docs/code-review.md` – code-review findings.
- `docs/verification.md` – test scenarios and execution evidence.
- `docs/pr-description.md` – Pull Request description and reviewer checklist.

## Code Quality and Security

- Follow the existing project conventions.
- Validate user inputs.
- Handle missing files and errors gracefully.
- Never expose secrets, credentials or tokens.
- Avoid unnecessary dependencies.
- Write tests for relevant functionality.
- Do not report tests as passed unless they have actually been executed successfully.

## Final Response Format

After completing a task, report:

1. What was inspected.
2. What was changed.
3. Files added or modified.
4. Tests executed and actual results.
5. Pending tasks or blockers.
6. Whether human approval is required.

