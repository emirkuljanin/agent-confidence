# QA process

Every push from an AI agent goes through the same steps first. The playbook is the `pre-push-qa` skill (`.agents/skills/pre-push-qa/SKILL.md`), and this file holds the rules it uses.

1. The docs still match the change.
2. The automated checks pass.
3. Reviewers with **fresh context** look at the change.
4. Findings get fixed, and new reviewers look at the fix, with the earlier findings in their prompt.
5. What isn't fixed is dropped with a reason, put off, or decided by the owner.
6. The run is recorded. That unlocks the push, and feeds the metrics.

## Severity
| Severity | Meaning | Examples | Before the push |
|---|---|---|---|
| **Critical** | Harms a user, their data, a device or the repository, or breaks the app | a secret logged or committed · real user data in git · lost data · a crash at launch · a broken build · a security hole · an action that needed approval, without approval | **Must be fixed**, without asking |
| **Major** | Wrong behaviour, or a clear break with our rules | a logic bug · wrong units or dates · a missing error or empty state · blocking work on the main thread · a leak · public logic without tests · the spec not followed · a claim that isn't true | **Must be fixed**, without asking |
| **Minor** | Correct, but worse than it should be | an unclear name · small duplication · a weak assertion · a missing edge case · slightly old docs · an accessibility gap | see "Minor findings" |
| **Suggestion** | An optional improvement | a refactoring · a nicer API · an idea for speed | see "Minor findings" |

<!-- Add the things that are always critical in this project: -->
- Always critical here, also when in doubt: secrets, user data, <add yours>.
- Otherwise, when in doubt between two levels, take the lower one and say why.

## A finding
Every finding has: an id (`QA-<n>`, `CA-<n>`), the severity, `path:line`, **evidence** (a quote, or exactly what happens), **why** it matters (the rule or spec), a **fix**, and how to **verify** the fix.
- No evidence, no finding.
- Don't repeat what a tool already checks and passed.
- Ids go on counting across runs, so that a commit or a chat can name one.

## Minor findings
`minor_mode` in `scripts/confidence/config`:
- **`fix`**: the agent fixes them together with the serious ones, without asking, and lists them in its reply. The exceptions:
  - **False:** drop it, with the reason.
  - **Work of its own,** or still open after the last round: put it off (`deferred`), and note where it's written down, such as an issue or a card.
  - **A real choice for the owner** (what the product does, not how the code looks): leave it out, push, and ask about that one.
  - **A hard stop:** never without the owner's yes. Leave it out, push, and ask. This setting approves nothing.
- **`ask`**: the owner sees one table with a recommendation per item, and decides once: fix now, defer or drop.
- **`issues`**: each item becomes an issue, and the push goes on.

`fix` is the default: in the project behind this template, more than half of the agent's questions were about small findings, and the answer was nearly always "fix them". Choose `ask` while you're still getting to know an agent.

## What runs
| | Only docs changed | Code changed |
|---|---|---|
| Docs check | yes | yes |
| Automated checks | `checks_docs` in the config | `checks_code` in the config |
| Reviewers | `reviewers_docs` | `reviewers_code` |

"Only docs" means Markdown files and pictures under `docs/`. Everything else is code.

## Claims
Each run lists what the change is said to do, and for each claim either the evidence (a test, a command, a picture, a person who tried it) or that it's **not verified**. Not verified is allowed. Saying "works" without evidence is a major finding.

## The gate
Two layers refuse an agent's push until the commit has a pass:
1. **A tool hook** (`scripts/confidence/gate.sh`) reads each shell command before it runs. It's an early and clear message. Not every tool has one.
2. **The git hook** `.githooks/pre-push` checks the commits that are really pushed. This is the lock.

The pre-commit hook runs gitleaks, and refuses files that never belong in git.

- The owner switches the git hooks on **once per clone**: `git config core.hooksPath .githooks`. Agents may not change it.
- Layer 1 reads the whole text and blocks when it's unsure. So it can refuse a harmless command whose text contains the words it looks for. Write commit messages to a file and use `git commit -F <file>`; search for such words with the tool's own search.
- **Getting around the gate on purpose breaks a non-negotiable**: no marker by hand, no skipped hooks, no push from another tool.

It guards against mistakes and shortcuts, not against someone who wants to cheat: whoever can run any command can also write a marker. What's left then is CI on the server and the history. If you need a real wall, protect the branch on the server.

## Records
Everything is in the `confidence` folder inside `.git`, so nothing gets committed: `passes/<sha>`, `reports/<sha>.md` and `log.jsonl`. Only `confidence.mjs record` writes a pass, and it refuses a run that breaks the rules above.

A found bug that a pass let through is recorded too: `node scripts/confidence/confidence.mjs miss …`. Without misses, the metrics only show how busy the process is.
