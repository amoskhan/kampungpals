# Kampung Pals: guide for agents

A live app used by Teachers and students. `js/app.js` is about 26,000 lines.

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

`index.html` loads these as plain scripts that share one global scope. There is no build step. Keep the order, because later scripts use earlier ones as they load. The README says what each one is for.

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

## No overrides

A script must never replace a function that another script declares. `tests/script-rules.test.js` fails if one does. It can't see a script that catches a click before `app.js` does, or that watches a button and rewrites its label, so don't do those either.

`app.js` calls into the later scripts directly: `review.js` has ordinary functions, and `map-tools.js` and `revised-map.js` return their actions as `mapTools` and `revisedMaps`. That is why the app starts on `DOMContentLoaded`, once they have all loaded.

## Adding code

To add to what a function in `app.js` does, edit it to call your code directly. The app is being taken apart one area at a time. The plan is in [docs/specs/safer-changes.md](docs/specs/safer-changes.md), and the reason is in [ADR 0003](docs/adr/0003-take-the-app-apart-gradually.md).

Every Supabase call goes in `js/database.js`, as an action with a plain name that returns the data and throws the error. A test fails if any other script uses `sb`.

Put new logic that needs no page in its own file with a `.test.js` file in `tests/`. Follow `js/reference-fit.js`, which both the browser and Node can load.
