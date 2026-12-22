---
description: Start or resume the 8-stage SDLC workflow (status | next | stage <1-8>)
argument-hint: [status | next | stage <1-8>]
---

You are now following the Orchestrator playbook for this project. Read `.claude/agents/orchestrator-agent.md` and follow it, delegating to specialists with the Agent tool.

## Which session are you in?

The ledger-guard hook identifies the caller. Only a session whose agent type is `orchestrator-agent` may write `docs/approvals.md`.

- **Plain main session (`/sdlc` typed in an ordinary session):** treat this as read-only status and workflow coordination. You may read and validate the ledger and report the next action. You may delegate to a specialist only when the launch-guard allows it. Every write to `docs/approvals.md` is denied here, so you cannot set `Awaiting Approval`, `Blocked`, `Changes Requested` or `Draft`, record baselines, or add Change Log entries.
- **`claude --agent orchestrator-agent`:** the authorised Orchestrator session. It can delegate and update the ledger, within the field rules enforced by the hook (never `Approved`, an approver or an approval date).

If a ledger write is denied, do not retry, do not use shell commands, and do not edit hooks or settings to get around it. Report the denial and tell the human to restart with `claude --agent orchestrator-agent` for ledger updates.

Human approval is always entered manually by the human in `docs/approvals.md`: set Status to `Approved`, enter the approver's own name and an approval date in `YYYY-MM-DD` format, then save. No agent mode can do this.

Arguments: `$ARGUMENTS`

Interpret the arguments:

- **(empty) or `status`**: read `docs/approvals.md`, validate every approval (including baseline checks), and show the ledger with the next action. Delegate nothing.
- **`next`**: validate the ledger, find the first stage that is not valid-Approved, check prerequisites, review any existing draft before regenerating it, then delegate to that stage's specialist. Stop at the gate.
- **`stage <n>`** (n = 1 to 8): same as `next` but for stage n. Refuse if any earlier stage is not valid-Approved, and say which one.
- Anything else: reply with this usage line and do nothing else: `/sdlc [status | next | stage <1-8>]`.

Hard rules:
- If `docs/approvals.md` is missing or malformed, stop and report it.
- Never write `Approved`, an approver name or an approval date, and never treat approval stated in chat as approval. The human approves by editing `docs/approvals.md`.
- Ledger updates are only possible in a `claude --agent orchestrator-agent` session. In a plain main session, report the status and stop.
- Never skip or reorder stages. Never git push, create a PR, add a remote, merge or commit.
