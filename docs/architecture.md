# Claude Agentic SDLC – Architecture

## 1. Architecture Overview

Claude Agentic SDLC follows an agent-based architecture to support the Automated Documentation Sync use case.

The solution enhances the existing documentation synchronization application instead of replacing it. It uses specialised agents to support the software development lifecycle while maintaining human control over approvals, implementation and documentation synchronization.

The existing application remains responsible for documentation synchronization. Claude Code agents coordinate and assist with the SDLC activities.

## 2. Architecture Components

### Requirements Agent

Analyses Jira user stories or user-provided requirements and prepares requirements documentation.

### Architecture Agent

Prepares the technical architecture and identifies system components, dependencies and integration points.

### Design Review Agent

Reviews architecture and design documentation, identifies risks and design gaps, and records findings for human review.

### Planning Agent

Creates prioritised implementation tasks, identifies dependencies and prepares the implementation plan.

### Implementation Agent

Implements only approved development tasks within the agreed project scope.

### Code Review Agent

Reviews code for correctness, security, maintainability and compliance with the approved requirements and design.

### Verification Agent

Executes automated tests and checks implementation and documentation quality. Reports test results and outstanding issues.

### Pull Request Agent

Prepares pull request descriptions, change summaries and reviewer checklists. It does not publish a pull request without explicit human permission.

### Orchestrator

Coordinates agent activities, checks prerequisites, validates workflow progression and delegates work to the appropriate specialist agent.

The Orchestrator does not grant human approvals or independently authorise implementation, documentation writes, commits, pushes or pull request publication.

### Governance and Control Components

#### Approval Ledger (`docs/approvals.md`)

The approval ledger is the central human approval record for all eight SDLC stages. It maintains stage statuses, approver information, approval dates, validated SHA-256 baselines and the change log.

Only a human may set a stage to `Approved` and enter the approver and approval date.

The Orchestrator may update permitted workflow statuses such as `Draft`, `Awaiting Approval`, `Changes Requested` and `Blocked`, but cannot grant approval.

Changes to an approved artifact invalidate its approval and require revalidation.

#### Hooks (`.claude/hooks/`)

Node.js hook scripts provide workflow governance and control:

- `ledger-guard` – Restricts approval ledger writes and protects human approval fields.
- `gate-guard` – Enforces stage prerequisites and protects approved artifacts.
- `launch-guard` – Controls specialist agent launches according to stage eligibility.
- `git-guard` – Requires human confirmation for sensitive Git and GitHub operations.
- `ledger-audit` – Detects and reports ledger changes; it does not automatically revert or approve changes.
- `post-edit-tests` – Provides feedback by running automated tests after relevant code changes. This feedback is not formal verification evidence.
- `ledger-hash` – Supports canonical artifact hashing and baseline validation.

Shared hook helpers are maintained in `.claude/hooks/lib/`. Hook behaviour and stage configuration are maintained in `.claude/hooks/hooks.config.json`.

**Registration and verification status:** `.claude/settings.json` contains the hook registrations. Its JSON syntax has been validated, registered hook paths have been checked, and all seven hook JavaScript files have passed `node --check`. However, live Claude Code runtime loading and enforcement have not yet been confirmed. Therefore, hook enforcement must not be described as fully verified.

#### Skills (`.claude/skills/`)

Skills provide step-by-step procedures used by specialist agents:

- `requirements-analysis`
- `architecture-design`
- `design-review`
- `implementation-planning`
- `task-implementation`
- `code-quality-check`
- `test-verification`
- `pull-request-preparation`
- `documentation-sync`

Each skill supports its corresponding SDLC activity and follows the project's approval and governance rules.

#### `/sdlc` Command (`.claude/commands/sdlc.md`)

The `/sdlc` command is the entry point for interacting with the Orchestrator.

It supports:

- `status` – Displays the current workflow and approval status.
- `next` – Identifies the next eligible SDLC stage.
- `stage <1-8>` – Requests work for a specified stage, subject to prerequisite and approval checks.

The command does not bypass human approval gates.

#### Documentation Synchronization Owner

The Pull Request Agent owns the documentation-sync preparation step through the `documentation-sync` skill after pull request preparation.

The existing `scripts/sync-docs.js` and related modules under `src/sync/` perform the actual synchronization.

Synchronization is read-only by default. Documentation writes require explicit human instruction and must follow the approval and validation rules.

## 3. Existing Application Components

The solution reuses the existing Automated Documentation Sync application.

- `src/` – Existing application modules, including synchronization functionality.
- `scripts/sync-docs.js` – Existing documentation synchronization entry point.
- `docs/` – Requirements, architecture, design review, implementation plan, verification and other SDLC documentation.
- `tests/` – Automated application and workflow tests.
- `package.json` – Project configuration, dependencies and test scripts.
- `.github/` – GitHub repository configuration and collaboration-related files.
- `.claude/` – Claude Code agents, commands, skills, hooks and project settings.

The architecture extends the existing application through agent-assisted workflow governance rather than introducing an unrelated replacement system.

## 4. Technology Stack

- **Claude Code** – Agent-assisted development and SDLC coordination.
- **Markdown** – Requirements, architecture, plans, reviews and agent instructions.
- **Node.js** – Application runtime and hook implementation.
- **Git and GitHub** – Version control, collaboration and pull request workflow.
- **Node.js Test Runner** – Automated application and workflow tests.
- **Jira** – Source of truth for project requirements and issue status when Jira information is provided or available.

## 5. Data Flow

1. Jira or a user-provided user story supplies the requirements.
2. The Requirements Agent analyses the input and prepares requirements documentation.
3. The human reviews and approves the requirements.
4. The Architecture Agent prepares the technical architecture.
5. The human reviews and approves the architecture.
6. The Design Review Agent evaluates the architecture and records findings.
7. The human reviews the design review outcome and approves the Design Review stage.
8. The Planning Agent prepares prioritised implementation tasks and dependencies.
9. The human reviews and approves the implementation plan.
10. The Implementation Agent performs approved development tasks.
11. The Code Review Agent reviews the implementation.
12. The Verification Agent executes tests and records verification results.
13. The Pull Request Agent prepares the pull request description and reviewer checklist.
14. The human reviews and approves the PR preparation stage.
15. Documentation synchronization is performed using the existing synchronization functionality only after explicit human instruction and applicable validation.

### Human Approval Gates

Each SDLC stage requires human approval before the next stage can begin.

| Gate | Stage | Human approval required | Next stage or action |
|---|---|---|---|
| G1 | Requirements | `docs/requirements.md` | Architecture |
| G2 | Architecture | `docs/architecture.md` | Design Review |
| G3 | Design Review | `docs/design-review.md` | Implementation Planning |
| G4 | Implementation Planning | `docs/impl-plan.md` | Implementation |
| G5 | Implementation | Approved implementation changes in `src/`, `scripts/` and `tests/` | Code Review |
| G6 | Code Review | `docs/code-review.md` | Verification |
| G7 | Verification | `docs/verification.md` | PR Preparation |
| G8 | PR Preparation | `docs/pr-description.md` | PR publication decision |
| GS | Documentation synchronization | Explicit human instruction to perform documentation writes | Synchronization write |
| GP | PR publication | Explicit human permission to commit, push and create the pull request | Publication |

The approval ledger records stage approvals. A stage cannot proceed when its prerequisites are missing, invalid or not approved.

Changing an approved artifact invalidates its approval and requires human revalidation.

The synchronization and publication gates are separate from the eight SDLC stage approvals. Completing PR preparation does not automatically authorise a documentation write, commit, push or PR publication.

## 6. Security Considerations

- Protect API credentials, tokens and other sensitive information.
- Validate synchronization inputs before processing.
- Avoid exposing credentials or confidential information in logs and generated documentation.
- Perform secret scanning on relevant project files.
- Restrict approval ledger modifications and protect human approval fields.
- Require human approval before important workflow transitions.
- Require explicit human instruction before documentation writes.
- Require explicit human permission before sensitive Git and GitHub operations.
- Do not bypass approval gates when a stage is blocked or an approved artifact has changed.

## 7. Error Handling

The solution must identify and report:

- Missing or incomplete input files.
- Invalid input data and unsupported input formats.
- Documentation synchronization failures.
- Conflicting information between Jira and project documentation.
- Missing approval records or invalid approval baselines.
- Changes to previously approved artifacts.
- Missing stage prerequisites.
- Test execution failures.
- Potential credential exposure.

When prerequisites are missing or validation fails, the workflow must report the issue and prevent the affected stage or operation from proceeding.

Jira remains the source of truth for requirements and issue status when Jira information is available. Conflicts must be reported for human resolution rather than silently overwriting information.

## 8. Architecture Principles

- Reuse the existing Automated Documentation Sync application.
- Keep agents specialised with clearly defined responsibilities.
- Maintain separation between agent coordination, application functionality and governance controls.
- Preserve human control over approvals and important operations.
- Enforce sequential SDLC progression.
- Protect approved artifacts and approval records.
- Validate inputs and detect conflicting information.
- Avoid unnecessary infrastructure and duplicate application functionality.
- Keep documentation synchronization read-only unless explicitly authorised.
- Do not perform unattended commits, pushes, merges or pull request publication.

## 9. Change Record

This architecture update documents the governance components and approval gates identified during the Stage 3 Design Review. It remains a draft and does not imply human approval. Any required reapproval must be recorded in `docs/approvals.md`.

| Finding | What changed | Why |
|---|---|---|
| DR-08 | Documented the approval ledger, hooks, skills, `/sdlc` command and documentation-sync ownership. | The architecture needed to describe the existing governance and control components. |
| DR-09 | Documented the eight human approval gates and separate synchronization and PR publication gates. | The workflow requires explicit human approval before progression and before sensitive operations. |
| DR-03 | Updated hook registration status to reflect populated settings and completed static checks, while identifying live runtime verification as outstanding. | The previous description incorrectly stated that the settings file was empty. |
| Both | Clarified the relationship between Claude Code agents and the existing documentation synchronization application. | The solution must enhance and reuse the original Automated Documentation Sync application rather than replace it. |

**Outstanding verification:** Live Claude Code hook loading and enforcement remain unverified. The architecture must not claim that runtime enforcement is fully operational until that verification is completed.