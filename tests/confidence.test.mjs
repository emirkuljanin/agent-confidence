// node --test tests/*.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import { headline, html, kindOf, markdown, measure, parseConfig, parseLog, problems, weekOf, wilson } from "../template/scripts/confidence/confidence.mjs";
import { page } from "../examples/make-report.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));
const cfg = parseConfig(readFileSync(join(repo, "template/scripts/confidence/config"), "utf8"));
const HEAD = "a".repeat(40);

// ---------- rules for a pass

const goodRun = (change = {}) => ({
  started: "2026-01-05T10:00:00Z", base: "b".repeat(40), kind: "code", summary: "Adds a list",
  author: { tool: "agent-a", model: "one" },
  checks: ["build", "tests", "lint", "gitleaks"].map((name) => ({ name, first: "pass", now: "pass" })),
  reviews: ["qa-reviewer", "code-analyzer"].map((reviewer) => ({ reviewer, round: 1, tool: "agent-b", model: "two", fresh_context: true, head: HEAD, verdict: "pass" })),
  findings: [], claims: [{ text: "The list shows", verified: false }], owner_decision: "", ...change,
});
const finding = (change) => ({ id: "QA-1", reviewer: "qa-reviewer", round: 1, severity: "major", where: "a.kt:1", title: "Wrong", status: "fixed", note: "", ...change });
const why = (change, world = {}) => problems(goodRun(change), { head: HEAD, dirty: false, kind: "code", cfg, ...world }).join("\n");

test("a complete run is a pass", () => assert.equal(why({}), ""));

test("a run that breaks a rule is no pass", () => {
  const reviews = goodRun().reviews;
  const cases = [
    [{}, { dirty: true }, /aren't committed/],
    [{}, { kind: "docs" }, /is "docs" now/],
    [{ checks: goodRun().checks.slice(1) }, {}, /check "build" is missing/],
    [{ checks: [{ name: "build", first: "fail", now: "fail" }] }, {}, /"build" doesn't pass/],
    [{ reviews: reviews.slice(0, 1) }, {}, /review by code-analyzer is missing/],
    [{ reviews: [reviews[0], { ...reviews[1], head: "c".repeat(40) }] }, {}, /code-analyzer hasn't seen the last commit/],
    [{ reviews: [reviews[0], { ...reviews[1], head: "" }] }, {}, /hasn't seen the last commit/],
    [{ reviews: [reviews[0], { ...reviews[1], verdict: "fail" }] }, {}, /last verdict isn't a pass/],
    [{ reviews: [reviews[0], { ...reviews[1], fresh_context: false }] }, {}, /fresh context/],
    [{ reviews: reviews.map((r) => ({ ...r, round: 4 })) }, {}, /4 rounds, more than 3/],
    [{ findings: [finding({ status: "" })] }, {}, /still open/],
    [{ findings: [finding({ status: "deferred", severity: "critical" })], owner_decision: "ok" }, {}, /is critical: fix it/],
    [{ findings: [finding({ status: "dropped" })] }, {}, /must give the reason/],
    [{ findings: [finding({ severity: "minor", status: "deferred" })] }, { cfg: { ...cfg, minor_mode: "ask" } }, /owner_decision is empty/],
    [{ findings: [finding({ severity: "minor", status: "deferred" })] }, {}, /must give the reason/],
    [{ findings: [finding({ severity: "blocker" })] }, {}, /unknown severity/],
    [{ findings: [finding(), finding()] }, {}, /same id/],
    [{ claims: [] }, {}, /claims is empty/],
    [{ claims: [{ text: "Works", verified: true }] }, {}, /verified without evidence/],
    [{ author: { tool: "x" } }, {}, /tool and a model/],
    [{ findings: "none" }, {}, /findings must be a list/],
  ];
  for (const [change, world, expected] of cases) assert.match(why(change, world), expected);
});

test("a later round replaces the first verdict", () => {
  const [qa, code] = goodRun().reviews;
  assert.equal(why({ reviews: [{ ...qa, verdict: "fail", head: "c".repeat(40) }, { ...qa, round: 2 }, code], findings: [finding()] }), "");
});

test("in fix mode nobody has to be asked", () => {
  assert.equal(cfg.minor_mode, "fix");
  assert.equal(why({ findings: [finding({ severity: "minor" }), finding({ id: "QA-2", severity: "suggestion", status: "deferred", note: "A feature of its own: issue 7" })] }), "");
  assert.match(why({ findings: [finding({ status: "deferred", note: "later" })] }), /is major: fix it/);
});

test("in issues mode nobody has to be asked", () => {
  const change = { findings: [finding({ severity: "minor", status: "issue", note: "https://example.com/1" })] };
  assert.match(why(change, { cfg: { ...cfg, minor_mode: "ask" } }), /owner_decision/);
  assert.equal(why(change, { cfg: { ...cfg, minor_mode: "issues" } }), "");
});

test("docs or code", () => {
  assert.equal(kindOf([]), "none");
  assert.equal(kindOf(["README.md", "docs/a/b.png"]), "docs");
  for (const f of ["a.kt", "docs/x.js", "img/a.png", "scripts/confidence/config"]) assert.equal(kindOf(["README.md", f]), "code");
});

// ---------- numbers

test("small numbers stay careful", () => {
  assert.equal(wilson(0, 0), null);
  assert.equal(Math.round(100 * wilson(0, 10).high), 28);
  assert.equal(Math.round(100 * wilson(0, 100).high), 4);
  assert.deepEqual([wilson(5, 10).low, wilson(5, 10).high].map((x) => x.toFixed(3)), ["0.237", "0.763"]);
});

test("weeks start on Monday", () => {
  assert.equal(weekOf("2026-01-05T00:00:00Z"), "2026-01-05");
  assert.equal(weekOf("2026-01-11T23:59:59Z"), "2026-01-05");
  assert.equal(weekOf("2026-01-01T12:00:00Z"), "2025-12-29");
});

const run = (sha, at, change = {}) => ({
  type: "run", project: "p", sha, base: "0", at, kind: "code", lines: 10, minutes: 20, author: { tool: "a", model: "one" },
  checks: [{ name: "tests", first: "pass" }], reviews: [{ reviewer: "qa-reviewer", round: 1, tool: "b", model: "two", verdict: "pass" }],
  findings: [], claims: { verified: 1, total: 2 }, ...change,
});
const now = Date.parse("2026-02-01T00:00:00Z");

test("misses, young passes and dropped findings", () => {
  const events = [
    run("1", "2026-01-01T10:00:00Z", { findings: [finding({ status: "fixed" }), finding({ id: "QA-2", status: "dropped" })] }),
    run("2", "2026-01-02T10:00:00Z", { author: { tool: "a", model: "other" }, findings: [finding({ status: "dropped" })] }),
    run("3", "2026-01-30T10:00:00Z"),
    { type: "miss", project: "p", at: "2026-01-20T10:00:00Z", severity: "major", kind: "bug", title: "x", pass: "2" },
    { type: "miss", project: "p", at: "2026-01-20T11:00:00Z", severity: "critical", kind: "bug", title: "y", pass: "2" },
    { type: "miss", project: "p", at: "2026-01-20T12:00:00Z", severity: "minor", kind: "bug", title: "z", pass: "1" },
    { type: "miss", project: "p", at: "2026-01-20T13:00:00Z", severity: "major", kind: "bug", title: "old", pass: null },
    { type: "miss", project: "other", at: "2026-01-20T13:00:00Z", severity: "major", kind: "bug", title: "elsewhere", pass: "1" },
  ];
  const m = measure(events, { now });
  assert.deepEqual([m.all.settled, m.all.leaked, m.all.runs], [2, 1, 3], "two misses in one pass are one bad pass; the young one waits; minors and other projects don't count");
  assert.deepEqual([m.all.caught, m.all.missed, m.unlinked], [1, 4, 1]);
  assert.equal(m.all.clean, 2, "a dropped finding doesn't make a run dirty");
  assert.deepEqual(m.models.map((g) => [g.who, g.runs, g.leaked, g.missed]), [["a / one", 2, 0, 0], ["a / other", 1, 1, 2]]);
  assert.deepEqual(m.reviewers, [{ who: "qa-reviewer (b / two)", findings: 3, real: 1, serious: 1 }]);
  assert.deepEqual(m.weeks.map((w) => [w.week, w.caught, w.missed]), [["2025-12-29", 1, 0], ["2026-01-05", 0, 0], ["2026-01-12", 0, 0], ["2026-01-19", 0, 4], ["2026-01-26", 0, 0]]);
  assert.equal(measure(events, { now, since: "2026-01-29" }).all.runs, 1);
});

test("a commit that's recorded twice counts once, with the last record", () => {
  const m = measure([run("1", "2026-01-01T10:00:00Z"), run("1", "2026-01-01T12:00:00Z", { minutes: 90 })], { now });
  assert.deepEqual([m.all.runs, m.all.minutes], [1, 90]);
});

test("CI: only first attempts count", () => {
  const ci = (id, attempt, ok) => ({ type: "ci", project: "p", at: "2026-01-01", id, attempt, ok });
  assert.deepEqual(measure([ci(1, 1, false), ci(1, 2, true), ci(2, 1, true), ci(2, 1, true)], { now }).ci, { runs: 2, ok: 1 });
});

test("an empty log, a broken line and odd texts are fine", () => {
  const empty = measure([], { now });
  assert.match(markdown(empty), /No passes yet/);
  assert.match(html(empty), /<\/html>/);
  const { events, broken } = parseLog('{"type":"override"}\n{"type":\n', "p");
  assert.deepEqual([events.length, broken], [1, 1]);
  const m = measure([{ type: "miss", project: "p", at: "2026-01-20", severity: "major", kind: "bug", title: "<script>alert(1)</script> | x", pass: null }], { now });
  assert.doesNotMatch(html(m), /<script>alert/);
  assert.match(markdown(m), /\\\| x/);
});

test("tokens saved per prompt", () => {
  const period = (period, tokens, prompts, steps, project = "p") => ({ type: "context", at: "2026-01-01T00:00:00Z", project, period, tokens, prompts, steps });
  const tile = (events) => headline(measure(events, { now })).find(([label]) => / per prompt$/.test(label));
  assert.equal(tile([period("before", 400_000, 5, 50)]), undefined, "one period alone says nothing");
  assert.deepEqual(tile([period("before", 400_000, 5, 50), period("after", 200_000, 10, 100)]).slice(0, 2), ["Tokens saved per prompt", "about 2.0 million"]);
  assert.match(tile([period("before", 400_000, 5, 50), period("after", 200_000, 10, 100)])[2], /400k → 200k .*−50 %/);
  assert.deepEqual(tile([period("before", 100_000, 5, 50), period("after", 150_000, 10, 100)]).slice(0, 2), ["Extra tokens per prompt", "about 500k"]);
  // Two projects count by their size: (100k × 100 + 300k × 100) / 20 prompts.
  assert.equal(tile([period("before", 200_000, 1, 1, "a"), period("after", 100_000, 10, 100, "a"), period("before", 400_000, 1, 1, "b"), period("after", 100_000, 10, 100, "b")])[1], "about 2.0 million");
});

test("the example report is up to date", () => {
  const { events, broken } = parseLog(readFileSync(join(repo, "examples/log.jsonl"), "utf8"));
  assert.equal(broken, 0);
  assert.equal(readFileSync(join(repo, "examples/report.html"), "utf8").replaceAll("\r\n", "\n"), page(events), "run: node examples/make-report.mjs");
});

test("the example log holds nothing but numbers, models and dates", () => {
  const { events } = parseLog(readFileSync(join(repo, "examples/log.jsonl"), "utf8"));
  const known = { run: "v type at sha base kind lines minutes author checks reviews findings claims project", ci: "v type at id attempt sha workflow ok project", block: "v type at reason sha agent project", miss: "v type at severity kind title found_by sha pass project", context: "v type at period prompts steps tokens project" };
  for (const e of events) {
    for (const field of Object.keys(e)) assert.ok(known[e.type]?.split(" ").includes(field), `${e.type}.${field}`);
    assert.equal(e.project, "kmp-app");
    for (const id of [e.sha, e.base, e.pass]) if (id) assert.match(id, /^0{30}[0-9a-f]{10}$/, "commit ids are replaced by numbers");
  }
});

// ---------- the whole way, in a throwaway project

let project;
// Without the variables of the agent that runs these tests.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !cfg.agent_env.split(" ").includes(name)));
const sh = (program, args, input = "") => {
  const r = spawnSync(program, args, { cwd: project, encoding: "utf8", input, env });
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
};
const git = (...args) => sh("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args]);
const confidence = (...args) => sh(process.execPath, ["scripts/confidence/confidence.mjs", ...args]);
const install = (...args) => sh(process.execPath, [join(repo, "install.mjs"), project, ...args]);
const save = (title) => { git("add", "-A"); const r = git("commit", "-q", "-m", title); assert.equal(r.status, 0, r.out); return git("rev-parse", "HEAD").out.trim(); };
const runPath = () => join(project, ".git/confidence/run.json");

before(() => {
  project = mkdtempSync(join(tmpdir(), "confidence-"));
  git("init", "-q", "-b", "main");
});
after(() => rmSync(project, { recursive: true, force: true }));

test("install, twice, and next to files that exist", () => {
  writeFileSync(join(project, "AGENTS.md"), "# My app");
  mkdirSync(join(project, ".claude"));
  writeFileSync(join(project, ".claude/settings.json"), '{"model": "mine"}');
  assert.equal(install().status, 1, "the first time it needs to know the tools");
  assert.match(install("--tools", "claude", "--dry-run").out, /Would add/);
  assert.ok(!existsSync(join(project, "scripts")));

  const first = install("--tools", "claude,codex,cursor,copilot,gemini");
  assert.equal(first.status, 0, first.out);
  assert.match(first.out, /TODO: \.claude\/settings\.json exists already/);
  assert.equal(readFileSync(join(project, ".claude/settings.json"), "utf8"), '{"model": "mine"}');
  for (const f of [".githooks/pre-push", ".codex/hooks.json", ".cursor/hooks.json", ".github/hooks/confidence.json", ".gemini/settings.json",
    ".claude/agents/qa-reviewer.md", ".claude/skills/pre-push-qa/SKILL.md", ".agents/skills/pre-push-qa/SKILL.md"]) assert.ok(existsSync(join(project, f)), f);
  assert.match(readFileSync(join(project, "AGENTS.md"), "utf8"), /^# My app\n\n<!-- agent-confidence -->\n## Before every push/);

  appendFileSync(join(project, "scripts/confidence/config"), "\n# mine\n");
  const again = install("--tools", "claude,codex", "--force");
  assert.match(readFileSync(join(project, "scripts/confidence/config"), "utf8"), /# mine/, "--force never touches the config");
  assert.equal(readFileSync(join(project, "AGENTS.md"), "utf8").split("<!-- agent-confidence -->").length, 2, "one block only");
  assert.doesNotMatch(again.out, /Added \(/);
  assert.match(install("--tools", "claud").out, /Unknown tool: claud/);

  // The lock file: what belongs to the project isn't in it, and an edited shared file is noticed.
  const lock = () => JSON.parse(readFileSync(join(project, ".agents/agent-confidence.json"), "utf8"));
  const check = () => sh(process.execPath, [".agents/agent-confidence.mjs", "check"]);
  assert.deepEqual(lock().choices.tools, ["claude", "codex", "copilot", "cursor", "gemini"], "a later run adds to the tools");
  for (const mine of ["scripts/confidence/config", "docs/qa.md", ".claude/settings.json"]) assert.ok(!(mine in lock().files), mine);
  assert.match(check().out, /files as installed/);
  const gate = join(project, "scripts/confidence/gate.sh");
  const original = readFileSync(gate);
  appendFileSync(gate, "# changed\n");
  assert.match(check().out, /edited {3}scripts\/confidence\/gate\.sh/);
  writeFileSync(gate, original);
  assert.equal(install().status, 0, "without options it repeats the saved choices");
  assert.equal(check().status, 0);
});

test("from a change to a pass, a miss and the summary", () => {
  const base = save("start");
  git("update-ref", "refs/remotes/origin/main", base);
  assert.match(confidence("new").out, /^none/);

  writeFileSync(join(project, "App.kt"), "val a = 1\n");
  const bug = save("Add the app");
  const started = confidence("new");
  assert.match(started.out, /^code: .*1 files/);
  assert.match(started.out, /reviewers: qa-reviewer, code-analyzer/);
  assert.match(confidence("record").out, /No pass:[\s\S]*summary is empty/);

  const run = JSON.parse(readFileSync(runPath(), "utf8"));
  Object.assign(run, { summary: "Adds the app", author: { tool: "agent-a", model: "one" }, claims: [{ text: "It builds", verified: true, evidence: "CI" }] });
  for (const c of run.checks) c.first = c.now = "pass";
  for (const r of run.reviews) Object.assign(r, { tool: "agent-b", model: "two", head: bug.slice(0, 10), verdict: "pass" });
  run.findings = [finding({ title: "Private detail" })];
  writeFileSync(runPath(), JSON.stringify(run));

  writeFileSync(join(project, "App.kt"), "val a = 2\n");
  assert.match(confidence("record").out, /aren't committed/);
  git("checkout", "-q", "--", "App.kt");
  assert.match(confidence("record").out, /^Pass recorded/);
  assert.ok(existsSync(join(project, ".git/confidence/passes", bug)));
  assert.match(readFileSync(join(project, ".git/confidence/reports", `${bug}.md`), "utf8"), /Private detail[\s\S]*QA RESULT: PASS/);
  assert.doesNotMatch(readFileSync(join(project, ".git/confidence/log.jsonl"), "utf8"), /Private detail|App\.kt/, "the log holds no titles or paths of findings");

  writeFileSync(join(project, "App.kt"), "val a = 3\n");
  const next = save("Next");
  assert.match(confidence("record").out, /hasn't seen the last commit/, "the old run isn't a pass for a new commit");

  assert.match(confidence("miss", "--severity", "major", "--kind", "bug", "--title", "Wrong start", "--sha", bug).out, new RegExp(`through the pass of ${bug.slice(0, 7)}`));
  assert.match(confidence("miss", "--severity", "major", "--kind", "bug", "--title", "Later", "--sha", next).out, /without a pass/);
  assert.match(confidence("miss", "--severity", "huge", "--kind", "bug", "--title", "x").out, /--severity must be/);

  const results = JSON.stringify([
    { databaseId: 1, headSha: bug, workflowName: "android", conclusion: "success", attempt: 1, createdAt: "2026-01-01T00:00:00Z" },
    { databaseId: 2, headSha: bug, workflowName: "ios", conclusion: "cancelled", attempt: 1, createdAt: "2026-01-01T00:00:00Z" },
  ]);
  const ci = () => sh(process.execPath, ["scripts/confidence/confidence.mjs", "ci"], results).out;
  assert.match(ci(), /^1 new/);
  assert.match(ci(), /^0 new/, "the same results aren't counted twice");

  const context = (period, tokens) => confidence("context", "--period", period, "--prompts", "10", "--steps", "100", "--tokens", tokens).out;
  assert.match(context("before", "400000"), /^Recorded/);
  assert.match(context("after", "200000"), /^Recorded/);
  assert.match(context("later", "200000"), /--period must be/);
  assert.match(context("after", "200k"), /--tokens must be a whole number/);

  const today = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const text = confidence("summary", "--today", today).out;
  assert.match(text, /let something serious through \| 1 of 1/);
  assert.match(text, /Tokens saved per prompt \| about 2\.0 million/);
  assert.match(text, /agent-a \/ one/);
  assert.match(text, /CI green at the first try \| 100 % \(1 of 1\)/);
  assert.match(confidence("summary", "--html", "report.html").out, /Written/);
  assert.match(confidence("summary", "missing.jsonl").out, /No such log/);
});

test("the scripts also run through a link", () => {
  const temp = mkdtempSync(join(tmpdir(), "confidence-link-"));
  try {
    symlinkSync(repo, join(temp, "link"), "junction");
    for (const script of ["lib/project.mjs", "template/scripts/confidence/confidence.mjs"]) {
      const run = (root) => { const r = spawnSync(process.execPath, [join(root, script), "no-such-command"], { encoding: "utf8" }); return [r.status, r.stdout + r.stderr]; };
      const [status, out] = run(join(temp, "link"));
      assert.notEqual(status, 0, `${script}: ${out}`);
      assert.deepEqual([status, out], run(repo));
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("doctor says what is missing", () => {
  const r = confidence("doctor");
  assert.equal(r.status, 1);
  assert.match(r.out, /TODO the git hooks are on/);
  assert.match(r.out, /TODO docs\/qa\.md names/);
  git("config", "core.hooksPath", ".githooks");
  assert.match(confidence("doctor").out, /ok {3}the git hooks are on/);
});
