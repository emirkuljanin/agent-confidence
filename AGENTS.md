# Working on this repository

A QA process, a push gate and metrics for projects where AI agents write code. `README.md` explains the use, `docs/concept.md` the ideas.

- `template/` is what gets installed into other projects: no project names in it, and nothing for only one AI tool. `adapters/` holds what's special per tool.
- `gate.sh` fails closed: every error blocks. A new way to get past it gets a row in `tests/gate-test.sh` first, and then a fix. Known limits belong in the docs in general words, without a recipe.
- The scripts need only bash, perl, git and Node. No packages.
- `confidence.mjs` never puts code, paths or commands into the log.
- `lib/copy.mjs` and `lib/project.mjs` are the same files as in mobile-agent-skills. Change both. `project.mjs` gets copied into the projects, so it may import nothing but Node's own modules.
- Say honestly what's tested and what's only from documentation (README, `docs/adapters.md`).
- Changed the report? Run `node examples/make-report.mjs`, look at the page in light and dark, and replace `examples/report.jpg`.
- Checks: `node --test tests/*.test.mjs` and `bash tests/gate-test.sh`
- This is the one source for several projects. A general improvement is made here first, never only in a project's copy. What's true for one project stays in that project.
- No secrets, no personal data, no real project's reports. `examples/log.jsonl` is one real log, published with its owner's OK: no names, commit ids, code or finding texts in it. **Never fill its gaps with invented data.**
