#!/usr/bin/env node
// Records QA runs and turns them into numbers (docs/qa.md). Needs Node 18 or newer and git, nothing else.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const usage = `node scripts/confidence/confidence.mjs <command>

  new                 start a run: prints the range, checks and reviewers, and creates the run file
  record [file]       check the run file and record the pass, which unlocks the push
  miss --severity critical|major|minor --kind bug|rule|claim --title "..."
       [--sha <commit that brought it in>] [--found-by owner|user|ci|agent]
  ci                  read CI results on stdin:
                      gh run list --limit 200 --json databaseId,headSha,workflowName,conclusion,attempt,createdAt
  context --period before|after --prompts <n> --steps <n> --tokens <average context per step>
                      what a smaller context saves (docs/metrics.md in the agent-confidence repository)
  summary [log ...]   the numbers as Markdown. Several logs = several projects together
       [--html <file>] [--since YYYY-MM-DD]
  doctor              is everything in place in this clone?`;

export const SEVERITIES = ["critical", "major", "minor", "suggestion"];
const SERIOUS = ["critical", "major"];
const STATUSES = ["fixed", "deferred", "dropped", "issue"];
const DAY = 86_400_000;

// ---------- git and files

const git = (...args) => execFileSync("git", ["-C", here, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const tryGit = (...args) => { try { return git(...args); } catch { return null; } };
const store = () => join(git("rev-parse", "--path-format=absolute", "--git-common-dir"), "confidence");
const runFile = () => join(store(), "run.json");

export function parseConfig(text) {
  return Object.fromEntries(text.split(/\r?\n/).filter((l) => /^[a-z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
}
const config = () => parseConfig(readFileSync(join(here, "config"), "utf8"));
const list = (value) => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);

function append(event) {
  mkdirSync(store(), { recursive: true });
  const project = basename(dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir")));
  appendFileSync(join(store(), "log.jsonl"), `${JSON.stringify({ v: 1, ...event, project })}\n`);
}

/** Bad lines are counted, never skipped in silence. */
export function parseLog(text, project) {
  const events = [];
  let broken = 0;
  for (const line of text.split(/\r?\n/).filter(Boolean)) {
    try {
      const event = JSON.parse(line);
      events.push({ ...event, project: event.project ?? project });
    } catch {
      broken++;
    }
  }
  return { events, broken };
}

// ---------- one run

export const kindOf = (files) =>
  files.length === 0 ? "none"
    : files.every((f) => /\.md$/i.test(f) || /^docs\/.*\.(png|jpe?g|gif|svg|webp)$/i.test(f)) ? "docs" : "code";

const changedFiles = (base) => git("diff", "--name-only", "--no-renames", `${base}..HEAD`).split("\n").filter(Boolean);

function startRun() {
  const cfg = config();
  const base = git("merge-base", cfg.base, "HEAD");
  const files = changedFiles(base);
  const kind = kindOf(files);
  if (kind === "none") return console.log(`none: nothing to push since ${cfg.base}`);
  const tool = cfg.agent_env.split(" ").find((name) => process.env[name]) ?? "";
  const run = {
    started: new Date().toISOString(),
    base,
    kind,
    summary: "",
    author: { tool, model: "" },
    checks: list(cfg[`checks_${kind}`]).map((name) => ({ name, first: "", now: "" })),
    reviews: list(cfg[`reviewers_${kind}`]).map((reviewer) => ({ reviewer, round: 1, tool: "", model: "", fresh_context: true, head: "", verdict: "" })),
    findings: [],
    claims: [],
    owner_decision: "",
  };
  mkdirSync(store(), { recursive: true });
  if (existsSync(runFile())) writeFileSync(join(store(), "run.previous.json"), readFileSync(runFile()));
  writeFileSync(runFile(), `${JSON.stringify(run, null, 2)}\n`);
  console.log(`${kind}: ${base.slice(0, 7)}..${git("rev-parse", "--short", "HEAD")}, ${files.length} files
checks:    ${run.checks.map((c) => c.name).join(", ")}
reviewers: ${run.reviews.map((r) => r.reviewer).join(", ")}
minor findings: ${cfg.minor_mode}
fill in:   ${runFile()}

A finding: {"id":"QA-1","reviewer":"qa-reviewer","round":1,"severity":"major","category":"behaviour","where":"path:line","title":"...","status":"fixed|deferred|dropped|issue","note":"reason or link"}
A claim:   {"text":"...","verified":true,"evidence":"test, command, picture or person"}`);
}

/** All reasons why this run is no pass. An empty list means that it is one. */
export function problems(run, { head, dirty, kind, cfg }) {
  const out = [];
  const text = (value) => typeof value === "string" && value.trim() !== "";
  const each = (name) => (Array.isArray(run[name]) ? run[name] : (out.push(`${name} must be a list`), []));
  if (dirty) out.push("there are changes that aren't committed: the pass is for a commit");
  if (run.kind !== kind) out.push(`the range is "${kind}" now, not "${run.kind}": start again with "new"`);
  if (!text(run.summary)) out.push("summary is empty");
  if (!text(run.author?.tool) || !text(run.author?.model)) out.push("author needs a tool and a model");

  const checks = each("checks");
  for (const name of list(cfg[`checks_${kind}`])) if (!checks.some((c) => c.name === name)) out.push(`check "${name}" is missing`);
  for (const c of checks) {
    if (!["pass", "fail"].includes(c.first)) out.push(`check "${c.name}": first must be pass or fail`);
    if (c.now !== "pass") out.push(`check "${c.name}" doesn't pass`);
  }

  const reviews = each("reviews");
  for (const r of reviews) {
    if (!text(r.tool) || !text(r.model)) out.push(`review by ${r.reviewer}: tool and model are needed (a person: "person" and a role)`);
    if (r.fresh_context !== true) out.push(`review by ${r.reviewer}: it must start with fresh context`);
    if (!Number.isInteger(r.round) || r.round < 1) out.push(`review by ${r.reviewer}: round must be 1 or more`);
    if (!["pass", "fail"].includes(r.verdict)) out.push(`review by ${r.reviewer}: verdict must be pass or fail`);
  }
  for (const name of list(cfg[`reviewers_${kind}`])) {
    const last = reviews.filter((r) => r.reviewer === name).sort((a, b) => a.round - b.round).at(-1);
    if (!last) out.push(`review by ${name} is missing`);
    else if (!text(last.head) || last.head.length < 7 || !head.startsWith(last.head)) out.push(`${name} hasn't seen the last commit ${head.slice(0, 7)}`);
    else if (last.verdict !== "pass") out.push(`${name}'s last verdict isn't a pass`);
  }
  const rounds = Math.max(0, ...reviews.map((r) => r.round || 0));
  if (rounds > Number(cfg.max_rounds) && !text(run.owner_decision)) out.push(`${rounds} rounds, more than ${cfg.max_rounds}: the owner has to decide`);

  const findings = each("findings");
  const ids = findings.map((f) => f.id);
  if (new Set(ids).size !== ids.length) out.push("two findings have the same id");
  for (const f of findings) {
    const serious = SERIOUS.includes(f.severity);
    for (const field of ["id", "reviewer", "where", "title"]) if (!text(f[field])) out.push(`finding ${f.id ?? "?"}: ${field} is missing`);
    if (!SEVERITIES.includes(f.severity)) out.push(`finding ${f.id}: unknown severity "${f.severity}"`);
    if (!STATUSES.includes(f.status)) out.push(`finding ${f.id} is still open`);
    else if (serious && !["fixed", "dropped"].includes(f.status)) out.push(`finding ${f.id} is ${f.severity}: fix it, or drop it if it's false`);
    // In fix mode nobody was asked, so the note has to say why it isn't fixed.
    const explain = ["dropped", "issue", ...(cfg.minor_mode === "fix" ? ["deferred"] : [])];
    if (explain.includes(f.status) && !text(f.note)) out.push(`finding ${f.id}: note must give the ${f.status === "issue" ? "link" : "reason"}`);
  }
  if (cfg.minor_mode === "ask" && findings.some((f) => ["deferred", "issue"].includes(f.status)) && !text(run.owner_decision)) {
    out.push("something is put off, but owner_decision is empty");
  }

  const claims = each("claims");
  if (kind === "code" && claims.length === 0) out.push("claims is empty: say what the change does, and what proves it");
  for (const c of claims) {
    if (!text(c.text)) out.push("a claim has no text");
    if (typeof c.verified !== "boolean") out.push(`claim "${c.text}": verified must be true or false`);
    if (c.verified && !text(c.evidence)) out.push(`claim "${c.text}" is marked as verified without evidence`);
  }
  return out;
}

const cell = (value) => String(value ?? "").replaceAll("|", "\\|").replace(/\s+/g, " ");
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");

function runReport(run, head) {
  return `# QA report ${head.slice(0, 7)}

${run.summary}

- Range: ${run.base.slice(0, 7)}..${head.slice(0, 7)} (${run.kind})
- Written by: ${run.author.tool} / ${run.author.model}

## Checks
${table(["Check", "First run", "Now"], run.checks.map((c) => [c.name, c.first, c.now]))}

## Reviews
${table(["Reviewer", "Round", "Tool", "Model", "Commit", "Verdict"], run.reviews.map((r) => [r.reviewer, r.round, r.tool, r.model, r.head.slice(0, 7), r.verdict]))}

## Findings
${run.findings.length ? table(["Id", "Severity", "Where", "Finding", "Status", "Note"], run.findings.map((f) => [f.id, f.severity, f.where, f.title, f.status, f.note])) : "None."}

## Claims
${run.claims.length ? run.claims.map((c) => `- ${c.verified ? `**Verified:** ${c.text} (${c.evidence})` : `**Not verified:** ${c.text}`}`).join("\n") : "None."}

## Owner
${run.owner_decision || "Nothing to decide."}

QA RESULT: PASS
`;
}

function record(file = runFile()) {
  const cfg = config();
  const run = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  const head = git("rev-parse", "HEAD");
  if (!run.base || tryGit("merge-base", "--is-ancestor", run.base, "HEAD") === null) throw new Error('No pass: base isn\'t part of this branch. Start again with "new".');
  const kind = kindOf(changedFiles(run.base));
  const found = problems(run, { head, dirty: git("status", "--porcelain") !== "", kind, cfg });
  if (found.length) throw new Error(`No pass:\n${found.map((p) => `  - ${p}`).join("\n")}`);

  let lines = 0;
  for (const row of git("diff", "--numstat", `${run.base}..HEAD`).split("\n").filter(Boolean)) {
    const [plus, minus] = row.split("\t");
    lines += (Number(plus) || 0) + (Number(minus) || 0);   // "-" for binary files
  }
  // Titles, places and texts stay in the report. The log only gets what the numbers need.
  append({
    type: "run", at: new Date().toISOString(), sha: head, base: run.base, kind, lines,
    minutes: Math.max(0, Math.round((Date.now() - Date.parse(run.started)) / 60_000)) || 0,
    author: { tool: run.author.tool, model: run.author.model },
    checks: run.checks.map(({ name, first }) => ({ name, first })),
    reviews: run.reviews.map(({ reviewer, round, tool, model, verdict }) => ({ reviewer, round, tool, model, verdict })),
    findings: run.findings.map(({ id, severity, category, reviewer, status }) => ({ id, severity, category, reviewer, status })),
    claims: { verified: run.claims.filter((c) => c.verified).length, total: run.claims.length },
  });
  for (const dir of ["reports", "passes"]) mkdirSync(join(store(), dir), { recursive: true });
  writeFileSync(join(store(), "reports", `${head}.md`), runReport(run, head));
  writeFileSync(join(store(), "passes", head), `${new Date().toISOString()}\n`);   // last, so that a crash leaves no pass
  console.log(`Pass recorded for ${head.slice(0, 7)}. Report: ${join(store(), "reports", `${head}.md`)}`);
}

function miss(o) {
  if (!["critical", "major", "minor"].includes(o.severity)) throw new Error("--severity must be critical, major or minor");
  if (!["bug", "rule", "claim"].includes(o.kind)) throw new Error("--kind must be bug, rule or claim");
  if (!o.title) throw new Error("--title is missing");
  let sha = null;
  let pass = null;
  if (o.sha) {
    sha = tryGit("rev-parse", "-q", "--verify", `${o.sha}^{commit}`);
    if (!sha) throw new Error(`No such commit: ${o.sha}`);
    // The first pass that contains the commit is the one that let it through.
    const path = join(store(), "log.jsonl");
    const runs = existsSync(path) ? parseLog(readFileSync(path, "utf8")).events.filter((e) => e.type === "run") : [];
    pass = runs.find((r) => tryGit("merge-base", "--is-ancestor", sha, r.sha) !== null
      && tryGit("merge-base", "--is-ancestor", sha, r.base) === null)?.sha ?? null;
  }
  append({ type: "miss", at: new Date().toISOString(), severity: o.severity, kind: o.kind, title: o.title, found_by: o["found-by"] ?? "owner", sha, pass });
  console.log(pass ? `Recorded. It got through the pass of ${pass.slice(0, 7)}.`
    : "Recorded, without a pass that let it through (no --sha, or the commit was never in a recorded run).");
}

function ci(text) {
  const path = join(store(), "log.jsonl");
  const known = new Set((existsSync(path) ? parseLog(readFileSync(path, "utf8")).events : [])
    .filter((e) => e.type === "ci").map((e) => `${e.id}/${e.attempt}`));
  let added = 0;
  for (const r of JSON.parse(text.replace(/^\uFEFF/, ""))) {
    // Still running, or no machine: says nothing about the code.
    if (!["success", "failure", "timed_out", "startup_failure"].includes(r.conclusion)) continue;
    if (known.has(`${r.databaseId}/${r.attempt}`)) continue;
    append({ type: "ci", at: r.createdAt, id: r.databaseId, attempt: r.attempt, sha: r.headSha, workflow: r.workflowName, ok: r.conclusion === "success" });
    added++;
  }
  console.log(`${added} new CI results.`);
}

function context(o) {
  if (!["before", "after"].includes(o.period)) throw new Error("--period must be before or after");
  const [prompts, steps, tokens] = ["prompts", "steps", "tokens"].map((name) => {
    if (!/^[1-9]\d*$/.test(o[name] ?? "")) throw new Error(`--${name} must be a whole number above 0`);
    return Number(o[name]);
  });
  append({ type: "context", at: new Date().toISOString(), period: o.period, prompts, steps, tokens });
  console.log("Recorded. The summary shows the difference as soon as it has both periods.");
}

// ---------- numbers

/** 95 % Wilson interval: honest for small numbers, where "0 of 5" doesn't mean "never". */
export function wilson(hits, n) {
  if (!n) return null;
  const z = 1.96;
  const p = hits / n;
  const mid = p + (z * z) / (2 * n);
  const half = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  const scale = 1 + (z * z) / n;
  return { low: Math.max(0, (mid - half) / scale), high: Math.min(1, (mid + half) / scale) };
}

const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? Math.round((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2) : null;
};
const count = (items, test) => items.filter(test).length;
const serious = (x) => SERIOUS.includes(x.severity);
const key = (project, sha) => `${project}/${sha}`;

export function weekOf(at) {
  const d = new Date(Date.parse(at));
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
  return monday.toISOString().slice(0, 10);
}

/** Tokens saved per prompt: less context per step × steps per prompt since the change. Null without both periods. */
function contextSaving(events) {
  const projects = new Map();
  for (const e of events.filter((x) => x.type === "context")) projects.set(e.project, { ...projects.get(e.project), [e.period]: e });   // the last one counts
  const both = [...projects.values()].filter((p) => p.before && p.after);
  if (!both.length) return null;
  const sum = (value) => both.reduce((n, p) => n + value(p), 0);
  const steps = sum((p) => p.after.steps);
  return {
    before: sum((p) => p.before.tokens * p.after.steps) / steps,
    after: sum((p) => p.after.tokens * p.after.steps) / steps,
    perPrompt: sum((p) => (p.before.tokens - p.after.tokens) * p.after.steps) / sum((p) => p.after.prompts),
  };
}

export function measure(events, { now = Date.now(), settleDays = 14, since } = {}) {
  const inTime = events.filter((e) => !since || e.at >= since);
  // Recorded twice for one commit: the last one counts.
  const runs = [...new Map(inTime.filter((e) => e.type === "run").map((r) => [key(r.project, r.sha), r])).values()];
  const misses = inTime.filter((e) => e.type === "miss");
  const ofPass = new Map();
  for (const m of misses.filter((x) => serious(x) && x.pass)) ofPass.set(key(m.project, m.pass), (ofPass.get(key(m.project, m.pass)) ?? 0) + 1);

  const numbers = (some, group) => {
    const settled = some.filter((r) => now - Date.parse(r.at) >= settleDays * DAY);
    const leaked = count(settled, (r) => ofPass.has(key(r.project, r.sha)));
    const findings = some.flatMap((r) => r.findings);
    const caught = count(findings, (f) => serious(f) && f.status === "fixed");
    const missed = group ? some.reduce((n, r) => n + (ofPass.get(key(r.project, r.sha)) ?? 0), 0) : count(misses, serious);
    const checks = some.flatMap((r) => r.checks);
    return {
      runs: some.length,
      settled: settled.length,
      leaked,
      leakRange: wilson(leaked, settled.length),
      clean: count(some, (r) => !r.findings.some((f) => serious(f) && f.status !== "dropped")),
      caught,
      missed,
      claims: some.reduce((n, r) => n + r.claims.total, 0),
      verified: some.reduce((n, r) => n + r.claims.verified, 0),
      checks: checks.length,
      checksFirst: count(checks, (c) => c.first === "pass"),
      rounds: median(some.map((r) => Math.max(1, ...r.reviews.map((x) => x.round)))),
      minutes: median(some.map((r) => r.minutes)),
      lines: median(some.map((r) => r.lines)),
    };
  };
  const by = (items, name) => {
    const groups = new Map();
    for (const item of items) groups.set(name(item), [...(groups.get(name(item)) ?? []), item]);
    return [...groups].sort(([a], [b]) => (a < b ? -1 : 1));
  };

  const reviewers = by(runs.flatMap((r) => r.findings.map((f) => {
    const review = r.reviews.find((x) => x.reviewer === f.reviewer);
    return { ...f, who: `${f.reviewer} (${review ? `${review.tool} / ${review.model}` : "unknown"})` };
  })), (f) => f.who).map(([who, f]) => ({
    who, findings: f.length, real: count(f, (x) => x.status !== "dropped"), serious: count(f, (x) => serious(x) && x.status !== "dropped"),
  }));

  const weeks = new Map();
  const week = (at) => {
    if (!weeks.has(weekOf(at))) weeks.set(weekOf(at), { week: weekOf(at), caught: 0, missed: 0, runs: 0 });
    return weeks.get(weekOf(at));
  };
  for (const r of runs) {
    week(r.at).runs++;
    week(r.at).caught += count(r.findings, (f) => serious(f) && f.status === "fixed");
  }
  for (const m of misses.filter(serious)) week(m.at).missed++;
  // Weeks without anything stay visible as a gap.
  const known = [...weeks.keys()].sort();
  for (let t = Date.parse(known[0]); t < Date.parse(known.at(-1)); t += 7 * DAY) week(new Date(t).toISOString());

  const ciFirst = [...new Map(inTime.filter((e) => e.type === "ci" && e.attempt === 1).map((e) => [key(e.project, e.id), e])).values()];
  return {
    all: numbers(runs, false),
    models: by(runs, (r) => `${r.author.tool} / ${r.author.model}`).map(([who, some]) => ({ who, ...numbers(some, true) })),
    reviewers,
    weeks: [...weeks.values()].sort((a, b) => (a.week < b.week ? -1 : 1)),
    ci: { runs: ciFirst.length, ok: count(ciFirst, (e) => e.ok) },
    unlinked: count(misses, (m) => serious(m) && !m.pass),
    overrides: count(inTime, (e) => e.type === "override"),
    blocks: count(inTime, (e) => e.type === "block"),
    context: contextSaving(events),   // compares two periods, so --since doesn't cut it
    misses: misses.map(({ at, project, severity, kind, title, found_by, pass }) => ({ at, project, severity, kind, title, found_by, pass })),
    settleDays,
  };
}

const pct = (part, whole) => (whole ? `${Math.round((100 * part) / whole)} %` : "–");
const ratio = (part, whole) => (whole ? `${pct(part, whole)} (${part} of ${whole})` : "no data yet");
const upTo = (range) => (range ? `could be up to ${Math.round(100 * range.high)} %` : "too early to say");

const short = (n) => (Math.abs(n) >= 999_500 ? `${(n / 1e6).toFixed(1)} million` : `${Math.round(n / 1000)}k`);
const contextRow = ({ before, after, perPrompt }) => [
  perPrompt < 0 ? "Extra tokens per prompt" : "Tokens saved per prompt",
  `about ${short(Math.abs(perPrompt))}`,
  `estimate: ${short(before)} → ${short(after)} context per step (${after > before ? "+" : "−"}${Math.abs(Math.round(100 * (after - before) / before))} %). Mostly cheap cache reads`,
];

/** [label, value, what it means] in the order of importance. */
export function headline(m) {
  const a = m.all;
  return [
    ["Passes that let something serious through", a.settled ? `${a.leaked} of ${a.settled}` : "–", a.settled ? `${pct(a.leaked, a.settled)}, ${upTo(a.leakRange)}. ${a.runs - a.settled} more are younger than ${m.settleDays} days` : `all ${a.runs} passes are younger than ${m.settleDays} days: too early to say`],
    ["Serious problems caught before the push", ratio(a.caught, a.caught + a.missed), "of all the serious ones we know about"],
    ["Claims with evidence", ratio(a.verified, a.claims), a.claims ? "the rest was honestly marked as not verified" : "no claims were recorded"],
    ["Clean at the first review", ratio(a.clean, a.runs), "no critical or major finding"],
    ["Checks green at the first try", ratio(a.checksFirst, a.checks), a.checks ? "before anything was fixed" : "no first results were recorded"],
    ["CI green at the first try", ratio(m.ci.ok, m.ci.runs), "after the push"],
    ["Pushed without a pass", String(m.overrides), `and ${m.blocks} times the gate said no`],
    ["A typical run", a.runs ? `${a.rounds} ${a.rounds === 1 ? "round" : "rounds"}, ${a.minutes} min` : "–", `median, for ${a.lines ?? 0} changed lines, waiting included`],
    ...(m.context ? [contextRow(m.context)] : []),
  ];
}

const modelHead = ["Written by", "Passes", "Let something through", "At most (95 %)", "Clean first review", "Caught / missed", "Claims with evidence"];
const modelRow = (g) => [g.who, g.runs, g.settled ? `${g.leaked} of ${g.settled}` : "too early", g.leakRange ? `${Math.round(100 * g.leakRange.high)} %` : "–", pct(g.clean, g.runs), `${g.caught} / ${g.missed}`, pct(g.verified, g.claims)];
const reviewerHead = ["Reviewer", "Findings", "Real", "Serious and real"];
const reviewerRow = (r) => [r.who, r.findings, ratio(r.real, r.findings), r.serious];
const warnings = (m, broken) => [
  m.all.runs < 20 && `Only ${m.all.runs} passes so far. Differences between models or weeks can be chance.`,
  m.misses.length === 0 && m.all.runs > 0 && "No miss was ever recorded. Either nothing got through, or nobody wrote it down.",
  m.unlinked > 0 && `${m.unlinked} serious misses aren't tied to a pass, so they count as missed, but in no pass and for no model.`,
  broken > 0 && `${broken} lines of the log couldn't be read.`,
].filter(Boolean);

export function markdown(m, broken = 0) {
  return `# Agent confidence

${table(["", "", "What it means"], headline(m))}

${warnings(m, broken).map((w) => `> ${w}\n`).join("\n")}
## By model
${m.models.length ? table(modelHead, m.models.map(modelRow)) : "No passes yet."}

## By reviewer
${m.reviewers.length ? table(reviewerHead, m.reviewers.map(reviewerRow)) : "No findings yet."}

## What got through
${m.misses.length ? table(["Date", "Project", "Severity", "Kind", "What", "Found by"], m.misses.map((x) => [x.at.slice(0, 10), x.project, x.severity, x.kind, x.title, x.found_by])) : "Nothing recorded."}
`;
}

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const htmlTable = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

function chart(allWeeks) {
  const weeks = allWeeks.slice(-26);
  const height = 180;
  const slot = Math.max(28, Math.min(64, 640 / weeks.length));
  const bar = Math.min(18, (slot - 8) / 2);
  const max = Math.max(1, ...weeks.flatMap((w) => [w.caught, w.missed]));
  const step = [1, 2, 5, 10, 20, 50, 100].find((s) => max / s <= 4) ?? Math.ceil(max / 4);
  const top = Math.ceil(max / step) * step;
  const y = (v) => 10 + height - (v / top) * height;
  const width = 36 + slot * weeks.length + 8;
  const column = (x, v, name) => {
    if (!v) return "";
    const r = Math.min(4, height * v / top);
    return `<path class="${name}" d="M${x} ${y(0)}V${y(v) + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${y(0)}z"/>`;
  };
  const grid = Array.from({ length: top / step + 1 }, (_, i) => i * step)
    .map((v) => `<line x1="32" x2="${width}" y1="${y(v)}" y2="${y(v)}" class="${v ? "grid" : "axis"}"/><text x="26" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const every = Math.ceil(52 / slot);
  const bars = weeks.map((w, i) => {
    const x = 36 + slot * i;
    const tip = `Week of ${w.week}: ${w.caught} caught, ${w.missed} got through, ${w.runs} passes`;
    return `<g class="week" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}"><rect class="hit" x="${x}" y="10" width="${slot}" height="${height}"/>${column(x + slot / 2 - bar - 1, w.caught, "caught")}${column(x + slot / 2 + 1, w.missed, "missed")}</g>${i % every ? "" : `<text x="${x + slot / 2}" y="${height + 28}" text-anchor="middle">${w.week.slice(5)}</text>`}`;
  }).join("");
  return `<div class="legend"><span><i class="caught"></i>Caught before the push</span><span><i class="missed"></i>Got through</span></div>
<div class="scroll"><svg width="${width}" height="${height + 36}" role="group" aria-label="Serious problems per week">${grid}${bars}</svg></div>`;
}

export function html(m, { broken = 0, title = "Agent confidence", at = new Date() } = {}) {
  const [first, ...rest] = headline(m);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;--bg:#f7f7f5;--card:#fcfcfb;--ink:#1c1c1a;--soft:#5f5f5a;--line:#dededa;--caught:#257de0;--missed:#f47230}
@media(prefers-color-scheme:dark){:root{--bg:#121211;--card:#1a1a19;--ink:#f1f1ee;--soft:#a9a9a2;--line:#383835;--caught:#338ced;--missed:#e76624}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{max-width:960px;margin:auto;padding:32px 20px 64px}h1{font-size:26px;margin:0}h2{font-size:18px;margin:36px 0 10px}
.soft,.note,small{color:var(--soft)}.note{border-left:3px solid var(--line);padding-left:12px;margin:10px 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px 18px}
.hero{margin:22px 0 12px}.hero b{display:block;font-size:44px;line-height:1.15;font-weight:650}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}.tiles b{display:block;font-size:20px;margin:2px 0;font-weight:650}small{display:block;font-size:13px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:8px 12px 8px 0;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--soft);font-weight:500}
svg{display:block}svg text{fill:var(--soft);font-size:12px}.grid{stroke:var(--line)}.axis{stroke:var(--soft)}path.caught{fill:var(--caught)}path.missed{fill:var(--missed)}
.hit{fill:transparent}.week{outline:none}.week:hover .hit,.week:focus .hit{fill:var(--line);opacity:.45}
.legend{display:flex;gap:18px;font-size:14px;margin-bottom:8px}.legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}i.caught{background:var(--caught)}i.missed{background:var(--missed)}
#tip{position:fixed;display:none;pointer-events:none;background:var(--ink);color:var(--bg);font-size:13px;padding:6px 10px;border-radius:6px;max-width:260px}summary{cursor:pointer;margin-top:10px;font-size:14px}
</style></head><body><main>
<h1>${esc(title)}</h1><div class="soft">${esc(at.toISOString().slice(0, 10))} · ${m.all.runs} passes</div>
<div class="card hero">${esc(first[0])}<b>${esc(first[1])}</b><small>${esc(first[2])}</small></div>
<div class="tiles">${rest.map(([label, value, meaning]) => `<div class="card">${esc(label)}<b>${esc(value)}</b><small>${esc(meaning)}</small></div>`).join("")}</div>
${warnings(m, broken).map((w) => `<p class="note">${esc(w)}</p>`).join("")}
${m.weeks.length ? `<h2>Serious problems per week</h2><div class="card">${chart(m.weeks)}<details><summary>As a table</summary>${htmlTable(["Week of", "Caught", "Got through", "Passes"], m.weeks.map((w) => [w.week, w.caught, w.missed, w.runs]))}</details></div>` : ""}
<h2>By model</h2><div class="card">${htmlTable(modelHead, m.models.map(modelRow))}</div>
<h2>By reviewer</h2><div class="card">${htmlTable(reviewerHead, m.reviewers.map(reviewerRow))}</div>
<h2>What got through</h2><div class="card">${m.misses.length ? htmlTable(["Date", "Project", "Severity", "Kind", "What", "Found by"], m.misses.map((x) => [x.at.slice(0, 10), x.project, x.severity, x.kind, x.title, x.found_by])) : "Nothing recorded."}</div>
</main><div id="tip"></div><script>
const tip=document.getElementById("tip");
for(const w of document.querySelectorAll(".week")){
  const show=(x,y)=>{tip.textContent=w.dataset.tip;tip.style.display="block";tip.style.left=Math.max(8,Math.min(x+12,innerWidth-tip.offsetWidth-8))+"px";tip.style.top=Math.max(8,y-tip.offsetHeight-10)+"px"};
  w.addEventListener("pointermove",e=>show(e.clientX,e.clientY));
  w.addEventListener("focus",()=>{const b=w.getBoundingClientRect();show(b.left,b.top+40)});
  for(const e of ["pointerleave","blur"])w.addEventListener(e,()=>tip.style.display="none");
}
</script></body></html>
`;
}

function summary(o) {
  const paths = o._.length ? o._.map((p) => resolve(p)) : [join(store(), "log.jsonl")];
  let broken = 0;
  const events = paths.flatMap((path) => {
    if (!existsSync(path)) {
      if (o._.length) throw new Error(`No such log: ${path}`);
      return [];
    }
    // <project>/.git/confidence/log.jsonl: the lines of the shell scripts don't name the project themselves.
    const log = parseLog(readFileSync(path, "utf8"), basename(resolve(path, "../../..")));
    broken += log.broken;
    return log.events;
  });
  if (o.since && !/^\d{4}-\d\d-\d\d$/.test(o.since)) throw new Error("--since must be YYYY-MM-DD");
  const now = o.today ? Date.parse(o.today) : Date.now();
  const m = measure(events, { now, settleDays: Number(config().settle_days) || 14, since: o.since });
  if (o.html) {
    writeFileSync(resolve(o.html), html(m, { broken, title: o.title, at: new Date(now) }));
    console.log(`Written: ${resolve(o.html)}`);
  } else console.log(markdown(m, broken));
}

// ---------- doctor

function doctor() {
  const runs = (program, ...args) => { try { execFileSync(program, args, { stdio: "ignore" }); return true; } catch { return false; } };
  const top = git("rev-parse", "--show-toplevel");
  const cfg = config();
  const modes = (git("ls-files", "-s", "--", `${top}/.githooks`) || "").split("\n").filter(Boolean);
  const hooks = tryGit("config", "--get", "core.hooksPath") ?? "";
  const results = [
    [hooks === ".githooks" || hooks.replaceAll("\\", "/").endsWith("/.githooks"), "the git hooks are on", "the owner runs once per clone: git config core.hooksPath .githooks"],
    [modes.length >= 2 && modes.every((l) => l.startsWith("100755")), "the hooks are in git, and executable", "git add --chmod=+x .githooks/pre-commit .githooks/pre-push   (macOS and Linux skip them otherwise)"],
    [runs("bash", "--version") && runs("bash", "-c", "perl -MJSON::PP -e 1"), "bash and perl work", "on Windows: Git for Windows, with its bash first in PATH"],
    [runs("bash", "-c", "command -v gitleaks") || runs("gitleaks", "version"), "gitleaks is installed", "winget install Gitleaks.Gitleaks / brew install gitleaks"],
    [tryGit("rev-parse", "-q", "--verify", cfg.base) !== null, `${cfg.base} exists`, "push the branch once, or change base in scripts/confidence/config"],
    [!/<add yours>/.test(existsSync(join(top, "docs/qa.md")) ? readFileSync(join(top, "docs/qa.md"), "utf8") : "<add yours>"), "docs/qa.md names what's always critical here", "fill in the line with <add yours>"],
  ];
  for (const [ok, what, help] of results) console.log(`${ok ? "ok  " : "TODO"} ${what}${ok ? "" : `\n     ${help}`}`);
  if (results.some(([ok]) => !ok)) process.exitCode = 1;
}

// ---------- command line

function options(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const [, name, inline] = argv[i].match(/^--([a-z-]+)(?:=(.*))?$/s) ?? [];
    if (!name) { out._.push(argv[i]); continue; }
    if (!["severity", "kind", "title", "sha", "found-by", "html", "since", "today", "period", "prompts", "steps", "tokens"].includes(name)) throw new Error(`Unknown option --${name}`);
    out[name] = inline ?? argv[++i];
    if (out[name] === undefined) throw new Error(`--${name} needs a value`);
  }
  return out;
}

// Real paths, so that it also runs when it is started through a link.
if (existsSync(process.argv[1] ?? "") && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const [command, ...rest] = process.argv.slice(2);
    const o = options(rest);
    if (command === "new") startRun();
    else if (command === "record") record(o._[0]);
    else if (command === "miss") miss(o);
    else if (command === "ci") ci(readFileSync(0, "utf8"));
    else if (command === "context") context(o);
    else if (command === "summary") summary(o);
    else if (command === "doctor") doctor();
    else {
      console.log(usage);
      process.exitCode = command === "help" ? 0 : 1;
    }
  } catch (error) {
    console.error(error.stderr?.toString().trim() || error.message);
    process.exitCode = 1;
  }
}
