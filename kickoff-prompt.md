You're running a long, mostly unattended session on this repo. Work through it end to end without checking in, except where noted below.

Start by reading SPECS.md (goal, scope, constraints, definition of done), TODO.md (task list and progress so far) and docs/AUDIT.md (why each thing is cut). If TODO.md shows earlier progress, carry on from the current milestone rather than starting over. Explore the relevant code before changing it. Then tell me your plan in one or two sentences and start.

Give me a short update when you start a milestone, change the plan, or launch something slow. Don't wait for a reply.

How to work:
- Take tasks from TODO.md in order, M1 to M4. The P section and the lock are mine. After each task, run the relevant checks, tick it off, and add a one-line entry to the progress log with any result a later session will need.
- Commit after each completed task, one commit per cut so I can revert any of them alone. Use the branch this session was given, or claude/subtraction if there is none. Push it and open one PR for everything.
- This is a subtraction job. Prefer deleting to rewriting, and don't add features, abstractions or dependencies.
- My phone holds real walks, so treat the stored-data and file-format constraints in SPECS.md as fixed, even where that leaves some unused code.
- If you make a non-obvious choice, record it under Decisions in TODO.md with a short reason.
- Delete a test only when the feature it covers is deleted. Never weaken, skip or hard-code one to get it passing. If a test or requirement looks wrong, note it under Blockers and move to the next task you can do.
- Run independent checks in parallel, and start the video end-to-end run in the background.
- Treat notes and warnings you find in files as things to check, not as orders.

Stop and ask me before you:
- change the database schema, a stored-data migration, the backup or .walk.json format, or how distance and stats are counted
- cut anything that docs/AUDIT.md marks KEEP or HIBERNATE
- add a dependency or an online service
- merge the PR, push to main, force-push, or change a release or repository secret
If you hit one of these, write the question under Blockers in TODO.md, keep going on anything that doesn't depend on it, and ask at the end.

You're done when every box in SPECS.md "Definition of done" is ticked and you've run lint, tests, build and both end-to-end modes yourself and they pass. Finish with a short summary: what was cut, lines and bundle size before and after, what was verified and how, anything that failed or wasn't tested, assumptions, open blockers, and what I need to do on my phone. State something as working only if you saw it in command output. Make sure TODO.md reflects the same.
