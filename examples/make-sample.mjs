// Makes sample-log.jsonl and sample-report.html. Everything in them is made up: no real project, tool or model.
import { writeFileSync } from "node:fs";
import { html, measure, parseLog } from "../template/scripts/confidence/confidence.mjs";

let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (n) => Math.floor(random() * n);
const lines = [];
const day = (n, hour = 10) => new Date(Date.UTC(2026, 2, 2 + n, hour)).toISOString();
const authors = [{ tool: "agent-a", model: "large" }, { tool: "agent-b", model: "medium" }];
const reviewers = { "qa-reviewer": { tool: "agent-a", model: "large" }, "code-analyzer": { tool: "agent-c", model: "large" } };
let id = 1;
for (let i = 0; i < 46; i++) {
  const n = Math.floor(i * 2.25);
  const author = authors[i % 3 === 0 ? 1 : 0];
  const trouble = (author === authors[1] ? 0.75 : 0.45) - n / 400;
  const findings = [];
  for (const reviewer of Object.keys(reviewers)) {
    if (random() < trouble) findings.push({ id: `F-${id++}`, severity: random() < 0.15 ? "critical" : "major", category: "correctness", reviewer, status: random() < 0.15 ? "dropped" : "fixed" });
    for (let k = pick(3); k > 0; k--) findings.push({ id: `F-${id++}`, severity: random() < 0.6 ? "minor" : "suggestion", category: "tests", reviewer, status: ["fixed", "fixed", "deferred", "dropped"][pick(4)] });
  }
  const serious = findings.some((f) => ["critical", "major"].includes(f.severity) && f.status === "fixed");
  const sha = (i + 1).toString(16).padStart(40, "0");
  const total = 1 + pick(5);
  lines.push({
    v: 1, type: "run", at: day(n), sha, base: "0".repeat(40), kind: "code", lines: 40 + pick(500), minutes: 15 + pick(50) + (serious ? 25 : 0), author,
    checks: ["build", "tests", "lint", "gitleaks"].map((name) => ({ name, first: random() < 0.1 ? "fail" : "pass" })),
    reviews: Object.entries(reviewers).flatMap(([reviewer, who]) => Array.from({ length: serious ? 2 : 1 }, (_, r) => ({ reviewer, round: r + 1, ...who, verdict: serious && r === 0 ? "fail" : "pass" }))),
    findings, claims: { verified: total - (random() < 0.4 ? 1 : 0), total }, project: "sample",
  });
  lines.push({ v: 1, type: "ci", at: day(n, 11), id: i + 1, attempt: 1, sha, workflow: "build", ok: random() > 0.1, project: "sample" });
  if (random() < 0.2) lines.push({ v: 1, type: "block", at: day(n, 9), reason: "no-pass", sha, agent: "hook", project: "sample" });
}
const miss = (n, pass, severity, kind, title, found_by) => lines.push({ v: 1, type: "miss", at: day(n), severity, kind, title, found_by, sha: null, pass: pass && pass.toString(16).padStart(40, "0"), project: "sample" });
miss(11, 4, "major", "bug", "The list shows yesterday's date after midnight", "owner");
miss(30, 7, "critical", "bug", "Crash when the phone has no lock screen", "user");
miss(33, 13, "minor", "rule", "A colour written in a screen", "agent");
miss(52, 22, "major", "claim", "\"Works offline\" was never tried", "owner");
lines.push({ v: 1, type: "override", at: day(40), reason: "confirmed", sha: "", agent: "none", project: "sample" });

const log = `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`;
writeFileSync(new URL("sample-log.jsonl", import.meta.url), log);
const at = new Date("2026-06-15T00:00:00Z");
writeFileSync(new URL("sample-report.html", import.meta.url), html(measure(parseLog(log).events, { now: at.getTime() }), { title: "Agent confidence (made-up example)", at }));
