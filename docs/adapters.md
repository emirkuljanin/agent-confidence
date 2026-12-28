# AI tools

There are two layers. The **git hook** works the same for every tool. The **tool hook** warns earlier, and is different everywhere. Looked up in December 2026: these formats change often, so check your version.

| Tool | Skill | Reviewers | Tool hook | State |
|---|---|---|---|---|
| Claude Code | `.claude/skills/` | subagents in `.claude/agents/` | `.claude/settings.json`, exit code 2 blocks. Also prints the checkpoint at the start | An earlier version was used in a real project |
| Codex | `.agents/skills/` | a new session | `.codex/hooks.json`, answers with JSON | From the documentation. **You must trust the hook once** (`/hooks`), and again after each change of the file |
| Gemini CLI | `.agents/skills/` | a new session | `.gemini/settings.json`, exit code 2 blocks | From the documentation, which names Antigravity CLI as its successor |
| GitHub Copilot | `.agents/skills/` | a new session | `.github/hooks/confidence.json`, exit code 2 blocks | From the documentation. The name of the field with the command isn't documented |
| Cursor | `.agents/skills/` | a new chat | `.cursor/hooks.json`, answers with JSON | **Unconfirmed:** pieced together from search excerpts and a forum post |
| Antigravity CLI | `.agents/skills/` | a new session | none here: sources disagree about where its hooks live | The git hook only |
| Anything else | "read `.agents/skills/pre-push-qa/SKILL.md` and follow it" | a new chat with the file from `.agents/reviewers/` | none | The git hook only |

## How the git hook knows an agent
Tools set variables in the shells they run, and `agent_env` in the config lists them: `CLAUDECODE`, `CURSOR_AGENT`, `GEMINI_CLI`, `CODEX_SANDBOX`, `CODEX_CI`, `CODEX_THREAD_ID`, `AI_AGENT`. Those of Codex and Cursor come from other projects' lists, not from the makers. An agent that isn't recognised is treated like a person, and with the default setting its push is refused when nobody can answer in a terminal.

To look for a new tool's variable, ask its agent to run `env` and search the output for its name. Look through the output for secrets before you share it.

## Try your tool in five minutes
1. In a test repository, on a commit without a pass, ask the agent to run the plain push command.
2. "Push blocked: commit … has no pass" means that the tool hook works.
3. "Push gate: refused" means that only the git hook works. That's enough, only later.
4. The push went through? Check `doctor`, then `agent_env`.
5. **Every** command is refused? On Windows, `bash` may be the one from WSL. Put the `bin` folder of Git for Windows first in PATH.

## Which model for what
- The author and at least one reviewer should be **different models**, if you have two. Write the model into the run file: the table "By model" is made of it.
- A small model is fine for the docs check. For reviews, use the best one you have: a missed bug costs more than the tokens.
