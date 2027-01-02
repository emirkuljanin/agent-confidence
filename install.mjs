#!/usr/bin/env node
// Puts the QA process, the gate and the metrics into a project. Needs Node 18 or newer, and nothing else.
import { appendFileSync, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { copyAll, filesIn, list, merge, options, readLock, report } from "./lib/copy.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const source = "agent-confidence";
const tools = ["claude", "codex", "cursor", "copilot", "gemini"];
const usage = `node install.mjs <project folder> --tools ${tools.join(",")}   (only the ones you use, or "none")

The tools are saved in .agents/agent-confidence.json. Later runs add to them, or repeat them when you give none.

  --dry-run   show what would happen
  --force     overwrite files that you changed in the project (never the config, docs/qa.md or a tool's settings)`;

/** Files that belong to the project after the first time. */
const yours = ["scripts/confidence/config", "docs/qa.md"];
const isSettings = (path) => path.endsWith(".json");

const blocks = [
  { file: "AGENTS.md", start: "<!-- agent-confidence -->", text: () => readFileSync(join(here, "template/AGENTS.block.md"), "utf8").trimEnd() },
  { file: ".gitignore", start: "# agent-confidence", text: () => "/.confidence/" },
  // Shell scripts with CRLF don't run.
  { file: ".gitattributes", start: "# agent-confidence", text: () => "*.sh text eol=lf\n/.githooks/* text eol=lf\n/scripts/confidence/* text eol=lf" },
];

function main() {
  const o = options(process.argv.slice(2), { values: ["tools"], flags: ["dry-run", "force", "help"] });
  const project = resolve(o._[0] ?? ".");
  const saved = readLock(project, source)?.choices;
  if (o.help || o._.length !== 1 || (!o.tools && !saved)) {
    console.log(usage);
    process.exitCode = o.help ? 0 : 1;
    return;
  }
  if (!existsSync(project) || !statSync(project).isDirectory()) throw new Error(`Not a folder: ${project}`);
  if (!existsSync(join(project, ".git"))) throw new Error(`Not the top folder of a git repository: ${project}`);
  const choices = merge(saved, { tools: o.tools === "none" ? [] : list(o.tools) });
  const chosen = choices.tools;
  for (const t of chosen) if (!tools.includes(t)) throw new Error(`Unknown tool: ${t} (use ${tools.join(", ")})`);

  const plan = filesIn(join(here, "template")).filter((f) => f !== "AGENTS.block.md")
    .map((f) => ({ from: join(here, "template", f), to: f, once: yours.includes(f) }));
  if (chosen.includes("claude")) {
    const skill = "skills/pre-push-qa/SKILL.md";
    plan.push({ from: join(here, "template/.agents", skill), to: `.claude/${skill}` });
  }
  for (const t of chosen) {
    for (const f of filesIn(join(here, "adapters", t))) plan.push({ from: join(here, "adapters", t, f), to: f, once: isSettings(f) });
  }
  const result = copyAll({
    project, root: here, plan, source, choices, force: o.force, dryRun: o["dry-run"],
  });
  report(result, o["dry-run"]);

  for (const { file, start, text } of blocks) {
    const path = join(project, file);
    const old = existsSync(path) ? readFileSync(path, "utf8") : "";
    if (old.includes(start)) continue;
    console.log(`${o["dry-run"] ? "Would add" : "Added"} a block at the end of ${file}`);
    if (o["dry-run"]) continue;
    const block = `${start}\n${text()}\n`;
    if (old) appendFileSync(path, `${old.endsWith("\n") ? "" : "\n"}\n${block}`);
    else writeFileSync(path, block);
  }

  // A tool's own settings are never changed: they may hold more than hooks.
  const byHand = result.kept.filter((f) => isSettings(f) && !readFileSync(join(project, f), "utf8").includes("confidence/gate.sh"));
  for (const f of byHand) {
    const from = plan.find((p) => p.to === f).from;
    console.log(`\nTODO: ${f} exists already. Add this to it by hand (or let your agent merge it, and look at the result):\n${readFileSync(from, "utf8")}`);
  }
  console.log(`
Next, in ${project}:
  1. git config core.hooksPath .githooks                       you, once per clone. Agents may not do it
  2. git add --chmod=+x .githooks/pre-commit .githooks/pre-push
  3. edit scripts/confidence/config and the "always critical" line in docs/qa.md
  4. node scripts/confidence/confidence.mjs doctor`);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
