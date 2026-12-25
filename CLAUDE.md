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

`index.html` loads these as plain scripts that share one global scope. There is no build step. Keep the order, because later scripts use and override earlier ones. The README says what each one is for.

1. `project-access.js`
2. `reference-fit.js`
3. `follow-on.js`
4. `map-downloads.js`
5. `database.js`
6. `app.js`
7. `review.js`
8. `map-tools.js`
9. `revised-map.js`
10. `tutorial.js`

## Overrides

Each of these functions is declared in `app.js` and replaced as the scripts load. Where two are listed, the last one runs first. To change what a function does, read every version.

"Runs the original" says whether the version in `app.js` still runs.

| Function | Replaced by | Runs the original |
| --- | --- | --- |
| `applyToolPermissions` | `map-tools.js` | Yes |
| `updateToolbarActiveState` | `map-tools.js` | Yes |
| `renderAll` | `map-tools.js` | Yes |

`tests/script-rules.test.js` fails if this table or the script order is out of date, or if the number of overrides changes.

### Hidden overrides

These change what `app.js` does without replacing a function, so the test can't see them. Keep this list up to date by hand.

- **App Tutorial buttons:** while it runs, `tutorial.js` catches clicks on Save Now, hand in, download, My Projects and Clear Entire Map before `app.js` does.

## Adding code

To add to what a function in `app.js` does, edit it to call your code directly. The app is being taken apart one area at a time, and the number of overrides should only go down. The plan is in [docs/specs/safer-changes.md](docs/specs/safer-changes.md), and the reason is in [ADR 0003](docs/adr/0003-take-the-app-apart-gradually.md).

Every Supabase call goes in `js/database.js`, as an action with a plain name that returns the data and throws the error. A test fails if any other script uses `sb`.

Put new logic that needs no page in its own file with a `.test.js` file in `tests/`. Follow `js/reference-fit.js`, which both the browser and Node can load.
