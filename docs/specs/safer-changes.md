# Spec: Safer changes to the app

Status: agreed, steps 1 (safety net) and 2 (App Tutorial) built, step 3 (database calls) started with sign-in, Classes, Rosters, Tasks and Reference Maps · No database changes · Tracked in [issue #45](https://github.com/amoskhan/kampungpals/issues/45)

## Problem Statement

Most of the app lives in one script of about 28,000 lines, with 331 top-level functions and 93 shared variables. Three other scripts replace its functions 27 times as they load. That covers 24 functions, three of them replaced twice. Someone, or an AI agent, can change a function in the main script without knowing that another script wraps it. In four cases the change would do nothing at all, because the version in the main script never runs.

There is little to catch such a mistake. The logic, browser and database tests all pass, but nothing runs them automatically. Anyone with write access can push straight to `main`, and every push to `main` goes live, where Teachers and students are using it.

## Solution

First, put a safety net in place: the existing tests run on every pull request, and `main` accepts only pull requests whose tests pass. A short guide for agents lists the traps, and a test keeps that guide true.

Then take the main script apart one area at a time. Each area moves into its own small, tested file, and its overrides are removed on the way. Teachers and students should notice no difference at any point.

## User Stories

### Teachers and students

1. As a Teacher, I want the app to work exactly as before after each step, so that my lesson is not disrupted.
2. As a Teacher, I want a change that breaks Reviews to be caught before it goes live, so that I don't lose feedback I have written.
3. As a Teacher, I want written feedback and red-pen ink to behave as they do now, so that Reviewing stays familiar.
4. As a Teacher, I want Approved and Returned to keep their current rules, so that Revised Maps are offered only when they should be.
5. As a Teacher, I want Class, Roster and Task pages to load the same data as before, so that I can trust what I see.
6. As a student, I want my map to keep saving while I draw, so that I never lose work because of a tidy-up.
7. As a student, I want undo, Landmarks, Routes and Hazards to behave as they do now, so that I can keep drawing without relearning anything.
8. As a student, I want the App Tutorial to save nothing, hand in nothing and download nothing, so that I can practise safely.
9. As a student, I want my real Project to save normally after I leave the App Tutorial, so that practising has no side effects.
10. As a student in a Group, I want the Editor and Edit Request rules to stay the same, so that we don't overwrite each other.
11. As a student with a Returned map, I want to read my Review and start a Revised Map as I can now, so that I can redo my work.
12. As a Guest, I want everything that works for me now to keep working, so that not being on a Roster doesn't leave me behind.

### Maintainers

13. As a maintainer, I want all the tests to run on every pull request, so that I don't have to remember to run them.
14. As a maintainer, I want merging blocked while a test fails, so that a broken change can't go live.
15. As a maintainer, I want the block to apply to admins too, so that a rushed fix still gets tested.
16. As a maintainer, I want to merge without waiting for someone's approval, so that I am not stuck when the other person is away.
17. As a maintainer, I want the test suites to run side by side, so that I get an answer quickly.
18. As a maintainer, I want to see which suite failed, so that I know where to look.
19. As a maintainer, I want each extraction in its own pull request, so that I can review it and undo it on its own.
20. As a maintainer, I want bug fixes kept out of extraction pull requests, so that a failing test points to the move.
21. As a maintainer, I want to know which area is being extracted, so that I can avoid editing it at the same time.
22. As a maintainer, I want the README to describe the files and tests that exist, so that I can trust it.
23. As a maintainer, I want the reason for not rewriting the app recorded, so that we don't reopen the question without new facts.

### Agents and new contributors

24. As an agent, I want a short guide to the repo, so that I learn the traps before editing.
25. As an agent, I want every overridden function listed with the script that overrides it, so that I edit the version that runs.
26. As an agent, I want the less obvious overrides listed too, so that I am not surprised by a swapped button or a rewritten label.
27. As an agent, I want the script order explained, so that I don't break the app by moving a script.
28. As an agent, I want to be told about the `?v=` rule, so that browsers don't mix old and new files.
29. As an agent, I want a clear warning that a local copy uses real data, so that I never test on a real Class.
30. As an agent, I want a test to fail when the guide is out of date, so that I can rely on it.
31. As an agent, I want a test to fail when I add a new override, so that the number only goes down.
32. As an agent, I want all database calls in one place, so that I can see what the app reads and writes.
33. As an agent, I want a function to call what it needs directly, so that I can follow the code by reading it.

## Implementation Decisions

**Order of work**

1. Safety net (one pull request)
2. App Tutorial (one pull request)
3. Database calls (four pull requests)
4. Review (one or more pull requests)
5. Map state (to be designed after step 4)

Overrides that belong to none of these areas, such as those for Task Code sign-in and My Projects, are removed when a step reaches their area. Any left after step 5 get their own small pull requests.

**Rules for every step**

- Browser tests for the area are added before any code moves.
- Behaviour stays the same. A bug found on the way is fixed in a separate pull request.
- Only one area is extracted at a time, and nobody else edits that area until it is merged.
- New files follow the Reference Fit module: a plain script loaded in order, which Node can also load for testing. There is still no build step.
- An override becomes a direct call by default. A named hook is used only when several features respond to the same moment, such as a Project loading or a Review being shown.

**Safety net**

- The logic, browser and database suites run as separate jobs on every pull request, whichever files changed. Skipping some pull requests would leave the required checks waiting and block the merge.
- The jobs have fixed names: Logic tests, Browser tests and Database tests. GitHub matches required checks by name, so renaming one blocks merging until the rule is updated.
- The workflow can only read the repo. Failed browser tests are not retried, because a retry can hide a real fault.
- `main` accepts changes only through a pull request with all three passing. Admins are included and no approval is required. It is a GitHub ruleset with nobody on its bypass list. An admin could still edit or switch off the ruleset itself.
- A branch must include the latest `main` before merging, because two changes that pass separately can still break each other.
- The rule is switched on after the workflow is merged and all three checks have passed once. Turning it on needs a separate go-ahead, as it affects everyone with write access.
- An agent guide (`CLAUDE.md`) lists the overrides, the hidden overrides, the script order, the `?v=` rule and the real-data warning. The warning also covers Cloudflare's preview sites, which use the real Supabase project.
- A test compares the guide with the code. It fails on a new override, on an out-of-date list, or when the `?v=` numbers differ from each other. It cannot tell that someone forgot to raise the number altogether.
- An architecture decision record explains why the app is being taken apart gradually instead of rewritten or moved to React or TypeScript now.
- The README is corrected to list the scripts and tests it leaves out.
- No app code changes in this step.

**App Tutorial**

- Autosave, local backup, saving, handing in and downloading each check for themselves whether the App Tutorial is running. This replaces five overrides.
- This comes straight after the safety net because a mistake here could write to real data.

**Database calls**

- About 130 calls move behind one file: 123 from the main script and 8 from the Revised Map script.
- The file offers plainly named actions, such as loading a Project. It chooses between the Guest and Roster versions itself, so callers don't have to.
- The work is split into sign-in, Classes and Tasks, Projects, then Reviews and App Feedback.
- When the last part is done, a test fails if any other script calls the database.

**Review**

- Review moves into its own file.
- Four functions that draw red-pen ink are replaced outright today, and the originals never run. The originals are deleted and the running versions kept.
- Applying a Review and clearing it are each replaced twice today. Each becomes one function with a clear order.
- The button label that is watched and rewritten is given the right wording at its source.

**Map state**

- This covers Landmarks, Routes, Hazards and undo. Its design waits until Review is finished, when it will be clear what depends on it.

**Finished means**

- There are no overrides, hidden ones included.
- Database calls live in one file.
- Review and map state each have their own tested file.
- There is no target number of lines for the main script.

## Testing Decisions

**A good test** checks what a Teacher or student would see, or what is sent to the database. It does not check which function was called or which file it lives in, so it passes unchanged before and after an extraction.

**Main seam: the real app in a browser, with only Supabase faked.** This already exists. It runs every script together, overrides included, and the fake sits below the new database file, so the same tests cover the code before and after each move.

**Second seam: a module loaded directly in Node.** This also exists. It is used only for logic that needs no page, as with Reference Fit and Project Access.

**One new check** reads the scripts and `index.html` as text. It covers overrides, the agent guide, the `?v=` numbers and, later, stray database calls.

Tests to add before each step:

- **App Tutorial:** saving, handing in and downloading during the App Tutorial send nothing to the database, and all three work normally after leaving it. If the fake does not record a kind of call these tests need, it is extended first.
- **Database calls:** for each part, the main tasks as a Teacher, a Roster student and a Guest, including what is shown when a call fails.
- **Review:** ink, comments, clearing ink, saving a Review, seeing it as a student, and Revised Maps.
- **Map state:** drawing, moving, deleting, undo and saving, decided in detail with its design.

**Prior art:** the browser tests for Review verdicts, Revised Maps, Hazards-only maps and the Task editor; the Node tests for Reference Fit and Project Access. The database tests are unchanged and run as they are.

## Out of Scope

- Rewriting the app, or moving to React, TypeScript or a build step.
- New features, visual changes and changes to wording that users see.
- Changes to the database, its access rules or the scripts that set it up.
- Giving local copies a separate test database.
- Fixing bugs found during an extraction, which are reported and fixed separately.
- The design of the map state file.

## Further Notes

- The facts behind the merge rule, with sources and untested drafts of the workflow and ruleset, are in `docs/research/merge-gate.md`.
- On 25 December 2026 all 122 tests passed on the current `main`: 63 logic, 31 browser and 28 database.
- The words Review and App Feedback mean different things in the Glossary, and this spec keeps them apart.
