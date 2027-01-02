---
name: pre-push-qa
description: Mandatory QA before every push. Checks the docs, runs the automated checks, has independent reviewers look at the change, fixes critical and major findings, asks the owner about the rest, and records the run, which unlocks the push. Use it whenever you are about to push, also for a small fix or a red CI build, and when a bug turns up that an earlier pass let through.
---

# Pre-push QA

The rules (severity, findings, claims, modes) are in `docs/qa.md`, and the settings in `scripts/confidence/config`. Read both first. The gate refuses the push until step 7 is done. **Never go around it.**

## 0. Commit
Commit everything that should be pushed: QA looks at commits. Is a commit refused because the git hooks are off? Stop, and ask the owner to run `git config core.hooksPath .githooks`.

## 1. Start the run
```bash
git fetch -q origin
node scripts/confidence/confidence.mjs new
```
It prints the range, whether it's `docs` or `code`, the checks and reviewers you need, and the path of the run file that you fill in as you go. `none` means there's nothing to push.

## 2. Docs
Compare the README, `docs/` and `AGENTS.md` with the change, and search them for old names. Commit what needs changing.

## 3. Automated checks
Run every check that step 1 named. Write each one down with its **first** result, before you fix anything. A failed check is at least major: fix it, commit, and run them again until all pass.

Changed a screenshot on purpose? Record it again, look at the picture, and say so in the report.

## 4. Review with fresh context
The reviewer must not be the conversation that wrote the code: it would check its own thoughts. In order of preference:
1. a subagent per reviewer, at the same time
2. a new session, if possible with **another model**
3. a person

Give each one exactly this:
> Act as the reviewer in `.agents/reviewers/<name>.md` and follow it exactly. Range: `<base>..<head>`. Changed files: `<list>`. Check results: `<paths or summary>`. The change is meant to: `<one sentence>`. Next free id: `<QA-n>`. Read only: change nothing, build nothing, push nothing.

Don't tell them what you think of the change, or where you're unsure. That steers them.

**Start new reviewers for every change, and for every round.** Don't wake up an earlier one: it carries all its old reviews along, and pays for them again once its cache has expired (after about 5 minutes for a subagent in Claude Code). The one exception is a question to a reviewer that answered less than 5 minutes ago.

## 5. Judge and fix
1. Merge duplicates, keeping the higher severity.
2. **Check every critical and major finding yourself in the code.** Drop a false one with the reason. Don't fix something only because a reviewer said so.
3. Fix all critical and major findings without asking. Add a test that fails without the fix.
4. Commit as `Fix QA findings: <summary>`, run the checks again, and have **new** reviewers look at `<old head>..<new head>`. They don't know the earlier round, so add to the prompt: the findings of both reviewers word for word, what you did about each one, and the question whether each is solved and whether the fix broke something else.

Still not clean after `max_rounds`? Stop, and tell the owner what's left and why.

## 6. Minor findings and suggestions
`minor_mode` in `scripts/confidence/config` decides:
- `fix`: fix them together with step 5, in the same commits, so that one more review covers everything. With only small findings, do step 5's commit, checks and review for them too. Drop a false one with the reason. Put off work of its own, and note where it's written down. Leave out a real choice or a hard stop, and ask about it after the push.
- `ask`: show one table (id, severity, where, finding, your recommendation), and ask once for all of them. Fixes go through step 5.
- `issues`: open an issue for each one, and put its link in the run file.

## 7. Record, then push
Fill in the run file:
- `checks`: `first` is the result before any fix, `now` the result on the last commit
- `reviews`: one entry per reviewer and round, with the tool, the model, the commit it saw, and its verdict
- `findings`: **every** finding, also dropped ones. Don't tidy up: the metrics compare reviewers with it
- `claims`: what the change does, each with `verified` and the evidence
- `owner_decision`: the owner's own words about deferred items

```bash
node scripts/confidence/confidence.mjs record
```
If it refuses, fix the cause, not the file. Then push, **as a separate command**: the gate looks before a command runs.

Afterwards look at CI. A red build goes through this same skill.

## 8. When something got through
A bug, a broken rule or a false claim turned up after a pass? Record it before you fix it, whoever found it:
```bash
node scripts/confidence/confidence.mjs miss --severity major --kind bug --found-by owner --sha <the commit that brought it in> --title "<what was wrong>"
```
Then ask: which check, test or reviewer line would have caught it? Add that in the same change as the fix.

## Tell the owner
What changed · findings by severity and what happened to them · **verified** and **not verified** · CI. Short: the full report is in `.git/confidence/reports/<sha>.md`.
