# Examples

Copy what fits, and change it. The Kotlin rules are a general version of rules that ran in a real build. **The Swift rules and the CI files are templates that haven't run in a project.**

| File | For |
|---|---|
| [android/ArchitectureTest.kt](android/ArchitectureTest.kt) | Layering rules as tests, with [Konsist](https://github.com/LemonAppDev/konsist) |
| [ios/swiftlint.yml](ios/swiftlint.yml) | The same idea with SwiftLint's custom rules |
| [ci/android.yml](ci/android.yml), [ci/ios.yml](ci/ios.yml) | GitHub Actions: checks first, then the build |
| [log.jsonl](log.jsonl), [report.html](report.html) | A real log and its report, see below |
| [make-report.mjs](make-report.mjs) | Draws the report from the log |

A rule that fails should say three things: what's wrong, where, and which document explains it. Agents read that message and act on it. **Weakening a rule is a hard stop:** the owner decides.

## The real log and its report
From the project in [docs/results.md](../docs/results.md): 54 passes between 19 and 25 December 2026. An earlier version of the process wrote its own reports there, so this log was **converted afterwards** from those reports, the reviewers' answers, the CI runs and the git history.

**Changed for privacy:** the project has a neutral name, commit ids are plain numbers, and times are only days. The seven misses have neutral titles. The findings carry no text, as always.

**Not recorded at the time, so left empty:**
- the results of the checks before the first fix ("Checks green at the first try")
- the list of claims with their evidence ("Claims with evidence")

**Read these with care:**
- **The main number says "too early".** All the passes were younger than 14 days on 28 December.
- **By model:** Opus 5.5 wrote only the first four passes, three of them with more than 2,000 changed lines. That's no fair comparison with 5.6.
- **By reviewer:** a serious problem that both reported counts only for the QA reviewer, so the other one looks weaker than it was. "Real" means that nobody dropped the finding. Not every one was proven.
- **Minutes** run from the first reviewer's answer to the pass. The writing isn't in them.
- **Tokens saved** comes from the session logs of 18 to 28 December, rounded to thousands, and is an estimate. It's the effect of a smaller context, **not of the reviews: those cost tokens** ([both sides](../docs/results.md#what-did-it-cost)).
- **CI** counts first attempts only. Ten iOS runs got a Mac at a later attempt. They were green too, but aren't in the number.
- **"The gate said no"** also contains harmless commands that only looked like a way around it.
