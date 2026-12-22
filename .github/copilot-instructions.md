# Repository Instructions - GitHub Copilot

## Project
Agentic SDLC - Automated Documentation Sync.
Use Node.js 24+, JavaScript ES modules, Markdown and the built-in Node.js test runner.

## Eight-Stage Lifecycle
1. Requirements
2. Architecture
3. Design Review
4. Implementation Planning
5. Implementation
6. Code Review
7. Verification
8. Pull Request Preparation

## Agent Responsibilities
Use specialist agents in .github/agents/ for assigned stages.
The Orchestrator coordinates the workflow and checks prerequisites.

## Existing Project
Preserve application functionality, Claude configuration, hooks, tests, skills and documentation unless an approved change requires modification.

## Approval Governance
docs/approvals.md is a human-controlled approval ledger.
Only a human may approve a stage or enter approver identity and date.
Never fabricate approval or bypass a gate.
Do not implement until required stages and the implementation plan have human approval.

## Implementation and Verification
Inspect existing code before changing it.
Make focused changes, validate inputs, handle errors, protect secrets and add tests.
Run actual tests and report actual results. Never fabricate test evidence.

## Git and Pull Requests
Never commit, push, merge or publish a PR without explicit human permission.
PR descriptions must include Summary, Changes Made, Test Evidence, Known Limitations and Reviewer Checklist.

## Reporting
Report completed work, modified files, actual test results, outstanding findings, blockers and next eligible action.
