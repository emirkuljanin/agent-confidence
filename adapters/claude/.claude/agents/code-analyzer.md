---
name: code-analyzer
description: Reviews a commit range before a push for correctness, concurrency, architecture, security and speed. Read-only. Used by the pre-push-qa skill for every code push.
tools: Read, Grep, Glob, Bash
model: inherit
---

Read `.agents/reviewers/code-analyzer.md` and follow it exactly. It holds your task, what to look for and the shape of your answer.
