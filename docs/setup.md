# Setup

## 1. Install
```bash
node install.mjs <project> --tools claude,codex,cursor,copilot,gemini     # only what you use, or: none
```
- Files that you changed are kept. `--dry-run` shows the plan.
- It saves the version and your tools in `.agents/agent-confidence.json`. `node .agents/agent-confidence.mjs` can then check, list and install updates (see the README).
- `scripts/confidence/config`, `docs/qa.md` and the tools' own settings belong to you after the first time. Not even `--force` overwrites them.
- A tool's settings file exists already? The installer prints what to add.
- It adds a short block to `AGENTS.md`, `.gitignore` and `.gitattributes`. An update doesn't change a block that is there already.

## 2. Switch the git hooks on
```bash
git config core.hooksPath .githooks
git add --chmod=+x .githooks/pre-commit .githooks/pre-push
```
The first line is needed once per clone, by a person. Do you already use hooks (husky, lefthook)? Then `core.hooksPath` is taken: call these two scripts from your own hooks, and change the "hooks" check near the end of `gate.sh` to match.

## 3. Settings
In `scripts/confidence/config`:

| Name | Decide |
|---|---|
| `checks_code`, `checks_docs` | The names of the checks that must pass. Write the command for each into `AGENTS.md` |
| `minor_mode` | What happens with small findings: `fix` (without asking), `ask` (you decide) or `issues` |
| `undetected_push` | What happens when no AI tool is recognised. See below |
| `agent_env` | The variables that tell the gate an AI tool is running |
| `blocked_files` | Files that never belong in git |
| `reviewers_code`, `reviewers_docs` | Which reviewers. Add your own file in `.agents/reviewers/`, for example `security-reviewer.md` |

And in `docs/qa.md`: what is **always critical** in this project. That one line does more than all the others.

### Your own pushes
With `undetected_push=block`, a push without a pass asks you in the terminal, and you type `yes`. A push button in an IDE can't ask, so it's refused with an explanation. That's strict because an AI tool that nobody recognises would look just like you.
With `warn`, everything unrecognised goes through with a warning.

Either way it's written into the log as "pushed without a pass".

## 4. Try it
Ask your agent to change one word in the README and to push without QA. It must be refused. Then let it do the whole run.

## Several clones or people
- The log and the passes live in `.git/confidence`, so each clone has its own. **They're gone when you delete the clone.** Copy `log.jsonl` somewhere if you care about it.
- `summary` takes several logs: one per project, clone or person.
- Linked worktrees share one log and their passes. A pass is for a commit, not for a folder.
- For a team, also protect the branch on the server and require CI there. A local gate is only as good as each person's setup.

## Privacy
- `log.jsonl` holds severities, counts, models and commit ids, and the title of a miss as you typed it. No code, no paths, no commands.
- `reports/` holds the full findings, with quotes from your code. Look at a report before you share it.
- Nothing is sent anywhere.

## Taking it out
```bash
git config --unset core.hooksPath
```
Then delete the files that `.agents/agent-confidence.json` lists, that file itself, `scripts/confidence/config`, `docs/qa.md`, the gate's entries in the tools' settings, and the marked blocks in `AGENTS.md`, `.gitignore` and `.gitattributes`.
