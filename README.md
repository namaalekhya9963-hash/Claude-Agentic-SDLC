# Agentic SDLC - Automated Documentation Sync

## 1. Project Overview

This project demonstrates an agent-assisted Software Development Lifecycle (SDLC) for Automated Documentation Sync.

It uses GitHub Copilot custom agents, repository instructions, reusable prompt files and skills to support the software delivery lifecycle. The existing Claude Code configuration is retained as a legacy implementation and is not required for the Copilot workflow.

## 2. Project Objectives

- Support the complete eight-stage SDLC.
- Use specialist agents for lifecycle responsibilities.
- Maintain requirements and technical documentation.
- Enforce human approval before implementation and release.
- Preserve existing documentation synchronization functionality.
- Verify changes through automated tests and code review.

## 3. Technology Stack

- GitHub Copilot in Visual Studio Code
- Node.js 24 or later
- JavaScript ES modules
- Node.js built-in test runner
- Markdown documentation
- GitHub Actions

## 4. Repository Structure

| Path | Purpose |
|---|---|
| `.github/agents/` | Copilot specialist agents and Orchestrator |
| `.github/prompts/` | Eight reusable lifecycle prompts |
| `.github/instructions/` | Path-specific Copilot instructions |
| `.github/skills/` | Reusable skill definitions |
| `.github/copilot-instructions.md` | Repository-wide Copilot instructions |
| `.claude/agents/` | Preserved Claude agent implementation |
| `.claude/skills/` | Original reusable skills |
| `.claude/hooks/` | Existing Claude governance hooks |
| `docs/` | Lifecycle documentation and approval records |
| `src/` | Application source code |
| `scripts/` | Documentation synchronization scripts |
| `tests/` | Automated tests |
| `.github/workflows/` | CI workflow |
| `.vscode/` | VS Code workspace settings |

## 5. Eight-Stage SDLC Workflow

### Stage 1 â€“ Requirements

Analyse the user story, identify functional and non-functional requirements, clarify ambiguities and document acceptance criteria in `docs/requirements.md`.

### Stage 2 â€“ Architecture

Define components, responsibilities, technology choices, interfaces and data flows in `docs/architecture.md`.

### Stage 3 â€“ Design Review

Review the architecture, identify risks and document findings and decisions in `docs/design-review.md`.

### Stage 4 â€“ Implementation Planning

Create a prioritised and dependency-aware task plan in `docs/impl-plan.md`.

### Stage 5 â€“ Implementation

Implement only human-approved tasks. Preserve existing functionality and add appropriate tests.

### Stage 6 â€“ Code Review

Review correctness, security, error handling, maintainability, dependencies and test coverage. Record findings in `docs/code-review.md`.

### Stage 7 â€“ Verification

Execute automated tests and verify documentation quality. Record actual results in `docs/verification.md`.

### Stage 8 â€“ Pull Request Preparation

Prepare the PR description, change summary, test evidence, known limitations and reviewer checklist in `docs/pr-description.md`.

## 6. Human Approval and Governance

`docs/approvals.md` is the human-controlled approval ledger.

- Agents may analyse and recommend.
- Agents must never approve their own work.
- Only a human may enter an approval status, approver and approval date.
- Implementation must respect the approved plan.
- Publishing a PR requires explicit human permission.

Existing Claude governance hooks are preserved. Their enforcement must not be assumed to apply automatically to GitHub Copilot.

## 7. Using GitHub Copilot

1. Open this repository in Visual Studio Code.
2. Open GitHub Copilot Chat.
3. Select the appropriate custom agent from `.github/agents/`.
4. Use the corresponding prompt from `.github/prompts/`.
5. Review the generated work.
6. Obtain human approval before progressing through gated stages.

## 8. Running the Application and Tests

Requires Node.js 24 or later.

Run tests:

```bash
npm test
```

Start the application:

```bash
npm start
```

Run documentation synchronization:

```bash
npm run sync
```

## 9. Pull Request Requirements

Every pull request must include:

- Summary (2â€“3 sentences)
- Changes Made (all added and modified files with reasons)
- Test Evidence (actual output or CI link)
- Known Limitations
- Reviewer Checklist

A prepared PR description does not mean a PR has been published.

## 10. Project Limitations

- GitHub Copilot agent execution must be verified in the actual VS Code environment.
- Existing Claude hooks are not automatically Copilot hooks.
- External Jira and Confluence integrations must not be claimed unless configured and tested.
- Final review, verification and human approvals remain mandatory.

## 11. Project Status

This repository contains the existing documentation synchronization application and an evolving Copilot-based SDLC configuration.

See `docs/approvals.md` for the authoritative lifecycle status.

## 9. Reviewer Checklist

See [docs/reviewer-checklist.md](docs/reviewer-checklist.md) before approving changes.
