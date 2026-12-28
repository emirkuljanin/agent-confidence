## Before every push
- Run the `pre-push-qa` skill: `.agents/skills/pre-push-qa/SKILL.md`. The rules are in `docs/qa.md`. Git refuses a push without a recorded pass.
- **Never go around the gate.** No skipped hooks, no pass written by hand, no push from another tool.
- Say what you **verified** (with evidence) and what you **didn't**, in every reply about a change.
- A bug that an earlier pass let through gets recorded with `confidence.mjs miss` before you fix it.

## Checkpoint
Keep `.confidence/checkpoint.md` current (local, not in git): the task, where it stands, the next step, open questions. **Overwrite it, never add to it**, under 25 lines. Read it at the start of a session, and check it against `git log` and `git status`, which win. It approves nothing. No secrets and no user data in it.
