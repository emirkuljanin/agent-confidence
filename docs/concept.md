# The ideas

An agent sounds equally sure when it's right and when it's wrong. So confidence has to come from somewhere other than its tone. These are the sources that this process uses, the strongest first:

1. **What a machine checks.** A rule in the build (a test, a linter, an architecture rule) can't be forgotten or talked away. Whenever a rule can become a check, make it one.
2. **What was tried.** "Seen on a phone", "the test failed without the fix". Every claim is either **verified** with evidence or **not verified**. The second one is fine, and useful. Only pretending isn't.
3. **What somebody else looked at.** A reviewer with fresh context doesn't share the writer's assumptions. Another model doesn't share its habits either.
4. **What happened before.** The log says how often a pass was wrong, per model.
5. **What the agent says.** Last.

## Rules that proved useful
- **Reviewers only report, the author fixes.** A reviewer that also edits starts to defend its own changes.
- **No evidence, no finding.** Otherwise reviewers fill the page to look useful.
- **The author checks serious findings before fixing them.** Reviewers are wrong too, and an eager "fix" of a false finding is a new bug.
- **Critical and major get fixed without asking.** Being asked about obvious things teaches people to click "yes".
- **Small things get decided in one table,** not one by one.
- **Look at the fix again, but only at the fix.** Three rounds at most: after that, the plan is probably wrong, not the line.
- **A new reviewer each time.** An old one drags its earlier reviews along, and that costs more than reading the change again ([measured](results.md#what-makes-a-review-expensive)).
- **When unsure, the tool stops.** A gate that lets things through on an error isn't one.
- **Hard stops are few and written down.** Deleting data, money, publishing, weakening a rule, new tools. Everything else the agent decides, and lists under "Decisions I made".
- **Write down where the work stands.** A session can end or get summarised at any time. A short checkpoint that's overwritten each time survives that.

## What it can't do
- **It doesn't stop somebody who wants to cheat.** The agent runs commands as you, so it could write a pass by hand. It stops mistakes, shortcuts and forgetting. For a real wall, use branch protection and CI on the server.
- **The run file is filled in by the agent.** The script can tell that evidence is missing, not that it's made up. Open a report now and then, and check one claim yourself.
- **Reviewers from the same model share blind spots.** Use another model for at least one of them if you can.
- **It costs time and tokens.** Expect a round of fixes on many code pushes. For a throwaway prototype it's too much.
- **It says nothing about whether the feature was a good idea.**
