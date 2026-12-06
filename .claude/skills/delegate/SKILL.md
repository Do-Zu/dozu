---
name: delegate
description: Delegate work to subagents, on Sonnet by default. Use when starting a GitHub issue or task, when a request splits into independent parts that can run in parallel, or when the user says "subagent", "delegate" or "in parallel".
---

Run the work in subagents. Keep only their reports in this context.

## Steps

1. **Split** the request into tasks. A task is independent when it touches no file another task touches and needs no other task's output. Put dependent tasks in order; run the independent ones together. Done when every part of the request belongs to exactly one task.

2. **Brief** each task so a cold agent can finish it without asking anything. Every brief carries:
   - the goal, plus the issue number and its acceptance criteria (read them with `gh issue view <n> --repo Do-Zu/dozu`);
   - the docs to read first: `GLOSSARY.md`, the relevant `docs/adr/*`, `planning/desktop/*`;
   - the skill the agent should invoke (Skill tool), picked from the table below;
   - where its output goes, and that it does not commit, push, or edit GitHub issues;
   - the report: what was done, what was verified (with the command output), what is still open, and the files changed.

3. **Launch**: one Agent call per task, all independent tasks in a single message.
   - `model: "sonnet"`. Use another model only when the user names one.
   - `run_in_background: true`.
   - `isolation: "worktree"` when the agent edits code, or when two agents could touch the same files.
   - `subagent_type`: `general-purpose` for building, `Explore` for read-only searches, `Plan` for design.

4. **Collect**: call Yield until every agent has reported. Check each claim against its acceptance criteria. Read the changed files and rerun the checks the agent says passed.
   - If an agent says a write was blocked, ask the user before writing the file yourself.
   - A failing or unfinished task stays failing in your report.

5. **Report** to the user, one line per task: its result and the issue's criteria it met. Commit, push and update issues only when the user asks.

## Skill for each kind of task

| Task | Skill |
|---|---|
| Throwaway experiment that answers a question | `mattpocock-skills:prototype` |
| Feature or bug fix in the app | `mattpocock-skills:tdd` |
| Broken, failing or slow behaviour | `mattpocock-skills:diagnosing-bugs` |
| Reading docs or researching a question | `mattpocock-skills:research` |
| ADR or glossary change | `mattpocock-skills:domain-modeling` |
| Module or interface design | `mattpocock-skills:codebase-design` |
| Review of a branch | `mattpocock-skills:code-review` |
