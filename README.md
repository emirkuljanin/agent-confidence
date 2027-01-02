# Agent confidence

How far can you trust what an AI agent just told you it did? This repository gives a project three things to answer that:

1. **A process:** checks, then independent reviewers, then fixes. You're asked only about real choices.
2. **A gate:** git refuses the agent's push until that has happened.
3. **Numbers:** what was caught, what still got through, and which model wrote it.

It works with any language, and with Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI or any agent that can read a file and run a command. An earlier version ran on a real Kotlin Multiplatform app: [the results, with numbers](docs/results.md). The general version here is new (see [What's tested](#whats-tested)).

The partner repository [mobile-agent-skills](https://github.com/emirkuljanin/mobile-agent-skills) has playbooks for native Android and iOS. Each one works without the other.

![The report of one real project](examples/report.jpg)

*Real data: one week, one developer, 54 passes. "No data yet" and "too early to say" are meant that way. [What's in it, and what's missing](examples/README.md#the-real-log-and-its-report)*

## Start
You need git, Node 18 or newer, [gitleaks](https://github.com/gitleaks/gitleaks), and on Windows Git for Windows (it brings bash and perl).

```bash
node install.mjs ../my-app --tools claude,codex
```
Then, in your project:
```bash
git config core.hooksPath .githooks
git add --chmod=+x .githooks/pre-commit .githooks/pre-push
node scripts/confidence/confidence.mjs doctor
```
The first line is yours to run, once per clone: it's the switch for the whole gate, so agents aren't allowed to touch it. `doctor` tells you what's still missing.

Last, tell your agent: *"Read AGENTS.md and docs/qa.md. Fill in the checks in scripts/confidence/config and what's always critical in this project. Ask me only what you can't find out."*

More: [docs/setup.md](docs/setup.md).

## Keep a project up to date
The installer writes two files into the project: a lock file (`.agents/agent-confidence.json`: the version, your choices and a hash of each file) and a small script beside it. Commit both. Then, in the project:

```bash
node .agents/agent-confidence.mjs check       # offline: fails when a shared file was edited here or is missing
node .agents/agent-confidence.mjs outdated    # is there a newer version? Lists the new commits
node .agents/agent-confidence.mjs update      # installs the newest version, or a commit that you name
```
- **Read `git diff` after an update, before you commit:** these files tell an agent what to do.
- An update adds and changes files, and removes what's no longer shared. A file that you edited stays as it is, and `check` goes on naming it.
- Run `check` in CI or before a push. `outdated` and `update` need git and the network: they clone this repository into a temporary folder, and `update` runs its installer.

## One source for all your projects
This repository is the one place for the process, the gate and the reviewers. The projects get them from here and keep no version of their own:
- **Better for every project?** Change it here first, then run the update in each project. Never only in one project's copy.
- **Only true for one project?** That belongs in its own `AGENTS.md`, `docs/qa.md` and `scripts/confidence/config`. Updates leave those alone, and they win over what's written here.

The skills work the same way, from [mobile-agent-skills](https://github.com/emirkuljanin/mobile-agent-skills).

## What a push looks like
```
agent commits
  → new             range, docs or code, which checks and reviewers
  → docs            README and docs still true?
  → checks          build, tests, lint, secrets
  → reviewers       fresh context, best with another model
  → fix             without asking, small findings too; review the fix; 3 rounds at most
  → you decide      only real choices and hard stops (or every small finding: minor_mode=ask)
  → record          refuses an incomplete run, otherwise unlocks this one commit
  → push            two layers check it
  → miss            later, if something got through after all
```

## The numbers
```bash
node scripts/confidence/confidence.mjs summary                        # Markdown
node scripts/confidence/confidence.mjs summary --html report.html     # the page above
node scripts/confidence/confidence.mjs summary ../a/.git/confidence/log.jsonl ../b/.git/confidence/log.jsonl
```
The most important one is **how many passes let something serious through**, together with how bad it could still be: 0 of 10 sounds perfect, but still allows a rate of 28 %. There's no single "confidence score", on purpose. [docs/metrics.md](docs/metrics.md) explains why, and how to use the numbers to give an agent more freedom, or less.

**It depends on you:** a bug that got through only counts when somebody records it with `miss`.

## What's in here
| | |
|---|---|
| [docs/concept.md](docs/concept.md) | The ideas behind it, and what it can't do |
| [docs/results.md](docs/results.md) | What it found, missed and cost in one real project |
| [docs/setup.md](docs/setup.md) | Setting it up, settings, several people or clones, removing it |
| [docs/metrics.md](docs/metrics.md) | Each number, its traps, and levels of freedom |
| [docs/adapters.md](docs/adapters.md) | What's connected per AI tool, and what's unconfirmed |
| [template/](template) | What gets installed: rules, playbook, reviewers, hooks, scripts |
| [adapters/](adapters) | Settings per AI tool |
| [examples/](examples) | Architecture rules for Kotlin and Swift, CI files, a real log with its report |

## What's tested
- The gate has a table of about 120 cases (`bash tests/gate-test.sh`), and the recording, numbers and installer have their own tests.
- An earlier version of the gate, the reviewers and the workflow guarded a real app for 54 pushes, **with Claude Code only**. It reported about 45 serious problems before a push, and at least 7 got through, 5 of them because the agent had no real device to test on ([results](docs/results.md)).
- **Not tested:** the hooks inside Codex, Cursor, Copilot and Gemini CLI. Their formats come from documentation and reports, and the tests only send what those describe. If a hook doesn't work in one, the git hook still stops the push.
- The `summary` command has run on that project's records, which were converted into a log afterwards ([how](examples/README.md#the-real-log-and-its-report)). The general version hasn't recorded a project's pushes itself yet.

## Licence
MIT. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
