# Results from one project

An earlier version of this process ran on a Kotlin Multiplatform app (Android and iOS) from 19 to 25 December 2026: one developer, Claude Code only, Claude Opus 5.5 and 5.6. The numbers come from its QA reports, session logs and CI runs, and were counted afterwards. **One project and one week: read them as an example, not as proof.**

## Did it work?

| | |
|---|---|
| Pushes with a recorded pass | 54 |
| Different critical or major problems the reviewers reported before a push | about 45, 6 of them critical |
| Of those, reported by both reviewers | about 12. The other 33 came from only one of the two |
| Smaller findings | about 550, including repeats |
| CI after a pass, Android | 53 of 53 green |
| CI after a pass, iOS | 32 of 32 green where GitHub had a free Mac. 16 commits never got one |
| Serious problems known to have got through a pass | at least 7, 1 of them critical |

"About", because the same problem often has two numbers, and somebody has to decide what counts as the same. Not every report was checked again for this count.

**What got through:** five of the seven came from the development setup. The app reads a Bluetooth device, and the agent mostly worked without one: an emulator without Bluetooth, a simulated device and made-up data. So nobody could see before the push that background work didn't run (once per platform), or that real measurements were read wrongly (three times). The owner found them on real phones. The other two were wrong advice in the app's own texts, which a later review found.

If your agent can't reach the real device either, expect the same: let it write "not verified on a device" in every report, and try those things yourself.

The same data as a page: [examples/report.html](../examples/report.html), with [what's in it](../examples/README.md#the-real-log-and-its-report).

**What's missing:** the main number, passes that let something serious through, needs passes older than 14 days. There were none yet.

## How many prompts did it save?
The rule in that project: **don't ask what a request means, look it up in the product doc, decide, and list the choice under "Decisions I made".**

| | |
|---|---|
| Choices made and listed instead of asked | 97, in 29 replies (about 3 per reply) |
| **Estimate: prompts saved** | **29 to 97.** The low end is one message with all the questions per reply, the high end one message per question |
| Prompts the owner wrote in total | about 190 |
| Questions about what a feature should do | none found. One question, asked twice, was about which of three designs to build |

The agent still ended about 120 turns with a question. More than half of those were "should I fix these small findings, and push?". The answer was nearly always yes. So the project changed its rule on 28 December: the agent fixes small findings without asking and lists them, and still asks about real choices and hard stops. That's `minor_mode=fix` here. How many prompts it saves isn't measured yet.

## What did it cost?
The process doesn't save tokens. It spends them on finding problems earlier.

- **About 2.8 million tokens per push** for both reviewers and all their rounds. About three quarters of that is the same text read again from the cache, which costs much less than new text.
- **14 % of all tokens** in the project, and **a third of all the text the models wrote**.

## What makes a review expensive?
Counted on 2 January 2027, over all 318 review runs of that project since 19 December. It had often sent the next review to the **same** two reviewers instead of starting new ones. Their context held about 155,000 tokens of older reviews by then, and their cache had expired in 172 of 212 cases, so all of it was paid for again. That was 57 % of everything the reviewers wrote to the cache.

| Changed lines | Runs (new / resumed) | Cost, new reviewer | Cost, resumed reviewer | Serious findings per run (new / resumed) | Small findings per run (new / resumed) |
|---|---|---|---|---|---|
| 60 to 250 | 15 / 62 | 158,000 | 255,000 | 0.00 / 0.19 | 2.5 / 0.8 |
| 250 to 800 | 12 / 35 | 242,000 | 349,000 | 0.25 / 0.14 | 2.8 / 2.1 |
| over 800 | 18 / 19 | 278,000 | 451,000 | 0.17 / 0.16 | 4.3 / 3.8 |

The cost is in tokens at the price of new input: writing to the cache counts 1.25, reading from it 0.05, output 5, as in the price list of Claude Opus 5.6. The table leaves out runs whose range or size couldn't be worked out, and the 59 under 60 lines, which were all resumed.

**Estimate: about 20 % less for the reviews** (15 to 30 %, depending on how much a new reviewer has to read again) when every review and every round starts new reviewers. The playbook says so since that day. Whether they find as much isn't proven: the groups are small, the changes were different, and in the smallest group only resumed reviewers found something serious.

## What saved tokens?
An agent sends its whole context again with **every step**, and one prompt takes many steps. So the size of the context matters more than the length of an answer.

| | Before | After |
|---|---|---|
| Average context per step | 462,000 tokens | 210,000 tokens (**−55 %**) |
| Median context per step | 381,000 tokens | 208,000 tokens (−45 %) |
| Measured over | 35 prompts, 924 steps | 157 prompts, 2,184 steps |

**Estimate: about 3.5 million fewer tokens per prompt** (252,000 × 14 steps). Nearly all of them would have been cheap reads from the cache, so the bill shrinks by less than this number suggests. The work was different before and after, so not all of the difference has to come from the change.

What changed was one setting: summarise the session at 300,000 tokens instead of near the limit of the model (`autoCompactWindow` in Claude Code). That's only safe when nothing important lives only in the conversation. These two make it safe:
- **The checkpoint** (`scripts/confidence/checkpoint.sh`) brings back where the work stands.
- **Skills and docs that load when they're needed.** That project has about 70,000 tokens of them, but only about 4,500 are always loaded (estimated at 4 characters per token).
