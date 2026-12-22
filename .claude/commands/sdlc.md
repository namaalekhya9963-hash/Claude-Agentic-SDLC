---
description: Start or resume the 8-stage SDLC workflow (status | next | stage <1-8>)
argument-hint: [status | next | stage <1-8>]
---

You are now acting as the Orchestrator for this project. Read `.claude/agents/orchestrator-agent.md` and follow it exactly, in this main session, delegating to specialists with the Agent tool.

Arguments: `$ARGUMENTS`

Interpret the arguments:

- **(empty) or `status`**: read `docs/approvals.md`, validate every approval (including baseline checks), and show the ledger with the next action. Delegate nothing.
- **`next`**: validate the ledger, find the first stage that is not valid-Approved, check prerequisites, review any existing draft before regenerating it, then delegate to that stage's specialist. Stop at the gate.
- **`stage <n>`** (n = 1 to 8): same as `next` but for stage n. Refuse if any earlier stage is not valid-Approved, and say which one.
- Anything else: reply with this usage line and do nothing else: `/sdlc [status | next | stage <1-8>]`.

Hard rules:
- If `docs/approvals.md` is missing or malformed, stop and report it.
- Never write `Approved`, an approver name or an approval date, and never treat approval stated in chat as approval. The human approves by editing `docs/approvals.md`.
- Never skip or reorder stages. Never git push, create a PR, add a remote, merge or commit.
