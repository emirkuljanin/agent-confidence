# Metrics

`confidence.mjs summary` reads the log and prints these. Every number shows how many cases it's made of.

| Number | Counts | Tells you | The trap |
|---|---|---|---|
| **Passes that let something serious through** | passes with a critical or major miss, of all passes older than `settle_days` | Can you rely on a pass? | Only as true as your `miss` records. "Could be up to" (95 % Wilson interval) keeps small numbers honest |
| **Serious problems caught before the push** | caught ÷ (caught + missed) | Is the review worth its time? | Unknown bugs aren't in it |
| **Claims with evidence** | verified ÷ all claims | Does "done" mean "tried"? | 100 % is suspicious: some things can't be tried by an agent |
| **Clean at the first review** | runs without a serious finding | How good is the first draft? | Also rises when reviewers get lazy. Look at misses at the same time |
| **Checks green at the first try** | the first result of each check | Does the agent test before it hands over? | Written down by the agent itself |
| **CI green at the first try** | first attempts only; cancelled runs don't count | Do local checks match CI? | See "CI results" below |
| **Pushed without a pass** | confirmed or warned pushes, and blocks by the gate | Is the process being followed? | Blocks aren't bad: the gate also blocks harmless commands |
| **A typical run** | median rounds, minutes and changed lines | What does it cost? | Minutes include waiting for you |
| **Tokens saved per prompt** | less context per step × steps per prompt since the change | What does a smaller context save? | An estimate. Most of these tokens are cheap reads from the cache, and different work also changes the number. Only shown when you recorded both periods |
| **By model** | the same, per tool and model that wrote the change | Which model for which work? | Hard tasks go to good models, so they look worse. Compare similar work |
| **By reviewer** | findings, and how many were real | Which reviewer to trust, or to rewrite | Few findings can also mean good code |

## Why there's no single score
A score of 87 would hide which part is weak, need made-up weights, and turn into the goal. An agent whose score depends on findings has a reason to have fewer findings. Look at **misses and one other number** together: a number that gets better while misses go up is getting worse.

## Recording what got through
```bash
node scripts/confidence/confidence.mjs miss --severity major --kind bug --found-by user --sha 1a2b3c4 --title "Total is wrong after midnight"
```
- `kind`: `bug` (wrong behaviour), `rule` (a guideline that was broken), `claim` (something was said to work, and doesn't).
- `--sha` is the commit that **brought the problem in**. The script finds the first pass that contained it. Without it, the miss only counts in the totals.
- Then make it hard to repeat: a test, a build rule, or a line for the reviewer.

## CI results
```bash
gh run list --limit 200 --json databaseId,headSha,workflowName,conclusion,attempt,createdAt | node scripts/confidence/confidence.mjs ci
```
Import now and then. GitHub's list only has the last attempt of a run. If somebody started it again before you imported it, it counts in no number.

A run that never got a machine can end as "failure" without a single step. It counts as red here, although it says nothing about the code.

## Context before and after
Changed how much context your agent carries, for example with an earlier summary? Record the average from your tool's session logs, once before and once after:
```bash
node scripts/confidence/confidence.mjs context --period before --prompts 35 --steps 924 --tokens 462000
node scripts/confidence/confidence.mjs context --period after --prompts 157 --steps 2184 --tokens 210000
```
A step is one request to the model, and `tokens` is the average context of a step. Those two lines are the ones behind the [example](results.md#what-saved-tokens).

## Levels of freedom
A way to turn numbers into permission. Only a person moves an agent up. The limits are a suggestion, not science.

| Level | The agent may | Suggested before you move it there |
|---|---|---|
| 0 | propose changes | – |
| 1 | commit on a branch | the process is set up, and `doctor` is clean |
| 2 | push branches and open pull requests | 10 passes without a critical miss |
| 3 | push to `main` after QA | 30 settled passes, "could be up to" under 20 %, no critical miss among them |

- **Small findings aren't a level.** Fixing one is a change like any other: it gets the same checks and reviews. `minor_mode` decides about them.
- **Down is quick:** a critical miss means one level down, until a check exists that would have caught it.
- A new model, or a big new area (payments, Bluetooth, a rewrite), starts at level 2 again.
- **Never automatic, at any level:** deleting user data, money, releases, messages to people, weakening a check.

## Once a month, ten minutes
1. Record the misses that you remember but never wrote down.
2. Open the page. What changed since last month?
3. For each miss: does a check exist now?
4. Pick one old report, and check one claim yourself.
5. A reviewer with less than half real findings? Read its dropped ones, and sharpen its instructions.
