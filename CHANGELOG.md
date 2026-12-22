# Changelog

All notable changes to the Claude Agentic SDLC project will be documented in this file.

This changelog tracks changes to agents, skills, documentation, workflow configuration, governance controls and the existing Automated Documentation Sync application.

## [Unreleased]

### Added

- Added docs/reviewer-checklist.md with requirements, code review, verification and PR approval checks.

- Initial project documentation structure for Claude Agentic SDLC.
- SDLC lifecycle documentation covering requirements, architecture, design review, implementation planning, implementation, code review, verification and PR preparation.
- Project-level instructions in `CLAUDE.md`.
- Eight specialised SDLC agents under `.claude/agents/`.
- `orchestrator-agent` to coordinate specialist agents and control workflow progression.
- `/sdlc` command under `.claude/commands/sdlc.md`.
- Nine reusable skills under `.claude/skills/`, covering the SDLC stages and documentation synchronization.
- Human approval ledger at `docs/approvals.md`, including stage statuses, approver information, validated baselines and change history.
- Governance hook scripts under `.claude/hooks/`:
  - `ledger-guard`
  - `gate-guard`
  - `launch-guard`
  - `git-guard`
  - `ledger-audit`
  - `post-edit-tests`
  - `ledger-hash`
- Shared hook helper modules under `.claude/hooks/lib/`.
- Hook configuration in `.claude/hooks/hooks.config.json`.
- Hook registrations in `.claude/settings.json`.
- Automated tests for application functionality, agent and skill configuration, workflow governance and hook behaviour.
- `.github/workflows/ci.yml` for automated test execution in CI.

### Changed

- `implementation-agent.md` rewritten as a dedicated Implementation Agent. It previously duplicated the Planning Agent definition.
- Specialist agents connected to their respective skills through agent front matter.
- Agent instructions updated to follow assigned skill procedures and human approval requirements.
- Orchestrator instructions updated to enforce sequential SDLC progression and delegate work to specialist agents.
- Workspace configuration corrected to remove an unintended reference to the C drive root.
- Agent front matter corrected where leading blank lines prevented valid parsing.
- Architecture documentation expanded to describe governance components, human approval gates and the existing documentation synchronization application.
- Design Review documentation updated to record findings and their current dispositions without claiming unresolved findings are closed.
- Implementation Planning documentation revised to reflect approval dependencies, implementation tasks, verification requirements and outstanding design findings.
- Code Review documentation expanded to cover correctness, security, error handling, test coverage, dependency safety and governance.
- Verification documentation updated with previously recorded automated test results and outstanding verification limitations.
- PR description updated to reflect the current approval state, test evidence and publication prerequisites.
- README updated to describe the project structure, agents, skills, governance controls and workflow.

### Verification and Test Evidence

- Automated test execution previously recorded on 2026-12-22: 35 tests passed, 0 failed.
- `git diff --check` completed with no reported whitespace errors in the recorded check.
- All seven hook JavaScript files passed `node --check` in the recorded syntax check.
- `.claude/settings.json` JSON syntax was validated.
- Registered hook script paths were checked.

**Verification limitations:**

- The recorded 35-test result must be reconfirmed after the remaining project changes.
- Live Claude Code hook loading and enforcement have not yet been confirmed.
- CI execution has not been confirmed.
- Passing automated tests do not replace final SDLC verification or human approval.

### Governance and Approval

- Stage 1 Requirements has recorded human approval dated 2026-12-22.
- Stage 2 Architecture requires revalidation because its artifact changed.
- Stage 3 Design Review remains pending human approval.
- Stage 4 Implementation Planning requires valid prerequisite approvals and plan revalidation.
- Implementation and subsequent stages remain subject to the approval gates.
- Agents cannot independently grant human approval.
- Documentation writes and sensitive Git or GitHub operations remain subject to explicit human authorisation.

### Planned and Outstanding

- Complete the Design Review and obtain human approval.
- Revalidate and obtain human approval for the Architecture and Implementation Plan.
- Complete implementation-stage work under the approved plan.
- Perform the actual Code Review and record findings.
- Complete final regression testing and verification.
- Confirm live Claude Code hook loading and enforcement.
- Confirm CI execution.
- Complete PR preparation and obtain explicit human permission before publication.

### Notes

Items listed under Planned and Outstanding are not considered completed until the required implementation, verification and human approval have taken place.

A previously recorded passing test result must not be represented as proof of final verification.

The project enhances the existing Automated Documentation Sync application rather than replacing its synchronization functionality.

No Pull Request publication, merge or deployment is implied by this changelog.