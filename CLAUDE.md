# Kampung Pals: guide for agents

A live app used by Teachers and students. `js/app.js` is about 28,000 lines, and later scripts override some of its functions. Check the Overrides table before editing any function in it.

Use the words in [GLOSSARY.md](GLOSSARY.md). The README explains how to run the app and its tests.

## Real data

These all use the **real Supabase project**, with real students' work:

- a local copy of the app
- a Cloudflare preview site of a branch
- the live site

Check your changes with the browser tests, which use a fake Supabase. If you must open the app itself, use a throwaway Task or a Guest, never a real Class.

## Publishing

Every push to `main` goes live straight away. Work on a branch and open a pull request.

When you change any script or stylesheet, raise the `?v=` number on **all** of them in `index.html`, keeping them the same. Otherwise browsers mix old and new files. A test checks that the numbers match, but it can't tell whether you forgot to raise them.

## Script order

`index.html` loads these as plain scripts that share one global scope. There is no build step. Keep the order, because later scripts use and override earlier ones.

1. `project-access.js`: what a device may do with a Project
2. `reference-fit.js`: how a Reference Map fills the map area
3. `follow-on.js`: rules and wording for Follow-on Tasks
4. `map-downloads.js`: file names, sizes and formats for map downloads
5. `app.js`: the main app
6. `map-tools.js`: extra drawing tools and Review comments
7. `revised-map.js`: Task folders and Revised Maps
8. `tutorial.js`: the App Tutorial

## Overrides

Each of these functions is declared in `app.js` and replaced as the scripts load. Where two are listed, the last one runs first. To change what a function does, read every version.

"Runs the original" says whether the version in `app.js` still runs.

| Function | Replaced by | Runs the original |
| --- | --- | --- |
| `applyToolPermissions` | `map-tools.js` | Yes |
| `updateToolbarActiveState` | `map-tools.js` | Yes |
| `renderAll` | `map-tools.js` | Yes |
| `renderAnnotations` | `map-tools.js` | **Never** |
| `beginTeacherAnnotation` | `map-tools.js` | **Never** |
| `moveTeacherAnnotation` | `map-tools.js` | **Never** |
| `endTeacherAnnotation` | `map-tools.js` | **Never** |
| `applyReviewMarkingState` | `map-tools.js` | Yes |
| `applyStudentReviewSnapshot` | `map-tools.js`, `revised-map.js` | Yes |
| `resetStudentReviewState` | `map-tools.js`, `revised-map.js` | Yes |
| `showStartupCodeStep` | `revised-map.js` | Yes |
| `prepareStudentLogin` | `revised-map.js` | Yes |
| `findStudentNamesForTaskCode` | `revised-map.js` | Yes |
| `loadStudentProject` | `revised-map.js`, `revised-map.js` | Yes |
| `openSubmissionReview` | `revised-map.js` | Yes |
| `fetchStudentProjects` | `revised-map.js` | Yes |
| `renderStudentProjectHistory` | `revised-map.js` | Only when a Task folder with maps is open |
| `applyStudentEditLockUI` | `revised-map.js` | Yes |
| `showUpdatedStudentReview` | `revised-map.js` | Except on a Revised Map |
| `scheduleSave` | `tutorial.js` | Except in the App Tutorial |
| `saveLocalBackup` | `tutorial.js` | Except in the App Tutorial |
| `saveStudentMap` | `tutorial.js` | Except in the App Tutorial |
| `submitToTeacher` | `tutorial.js` | Except in the App Tutorial |
| `downloadMapPNG` | `tutorial.js` | Except in the App Tutorial |

`tests/script-rules.test.js` fails if this table or the script order is out of date, or if the number of overrides changes.

### Hidden overrides

These change what `app.js` does without replacing a function, so the test can't see them. Keep this list up to date by hand.

- **Task Code box and button:** `revised-map.js` swaps both for copies, so listeners added to them in `app.js` never run.
- **Handing in a Revised Map:** `revised-map.js` catches the click on the hand-in button and stops `app.js` from seeing it.
- **App Tutorial buttons:** while it runs, `tutorial.js` catches clicks on Save Now, hand in, download, My Projects and Clear Entire Map before `app.js` does.
- **"Hide map markings" button:** `map-tools.js` watches its label and rewrites "teacher markings" as "map markings".
- **Save button on a Review:** `map-tools.js` watches its label, rewrites "Save feedback + ink" as "Save review", and changes the status message after saving.
- **My Projects page:** `revised-map.js` watches for the page being shown and then updates the Task folder.

## Adding code

To add to what a function in `app.js` does, edit it to call your code directly. The app is being taken apart one area at a time, and the number of overrides should only go down. The plan is in [docs/specs/safer-changes.md](docs/specs/safer-changes.md), and the reason is in [ADR 0003](docs/adr/0003-take-the-app-apart-gradually.md).

Put new logic that needs no page in its own file with a `.test.js` file in `tests/`. Follow `js/reference-fit.js`, which both the browser and Node can load.
