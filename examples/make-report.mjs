// Draws report.html from log.jsonl. The log is real, see README.md in this folder.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { html, measure, parseLog } from "../template/scripts/confidence/confidence.mjs";

// A fixed day: with today's date the page would change by itself.
const at = new Date("2026-12-28T12:00:00Z");
export const page = (events) => html(measure(events, { now: at.getTime() }), { title: "Agent confidence: one real project, 19 to 25 December 2026", at });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { events } = parseLog(readFileSync(new URL("log.jsonl", import.meta.url), "utf8"));
  writeFileSync(new URL("report.html", import.meta.url), page(events));
}
