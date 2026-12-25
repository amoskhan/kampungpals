<p align="center">
  <img src="assets/logo.svg" alt="Kampung Pals logo" width="96">
</p>

<h1 align="center">Kampung Pals</h1>

<p align="center">
  A map-making app for Outdoor Education lessons.<br>
  <a href="https://kampungpals.app"><strong>Open Kampung Pals</strong></a>
</p>

Students walk a real site and build an abstract map of it. Teachers set the Task, watch the maps take shape and give feedback on them. It runs in the browser on phones, tablets and computers, with nothing to install.

## What it does

**Students**

- Open a Task with a Task Code and choose their name, with no password. Anyone not on a Roster can join as a Guest.
- Draw Landmarks, Paths, Roads and Hazards. The Legend builds itself as they go.
- Work alone or in a Group, sharing one map. One device draws at a time, and others can ask for a turn.
- Hold a button to compare their map with a Reference Map.
- Hand in their map, read their Teacher's feedback, and do one redo after it is Marked.
- Practise every tool in the App Tutorial, where nothing is saved.

**Teachers**

- Create Classes and Tasks, and choose which tools students can use.
- Upload a Reference Map and preview it on an iPhone, an iPad or a computer. They can stretch it, keep its shape, or crop it separately for each device.
- See every Group's latest map for a Task in the Gallery, updating as students draw.
- Review handed-in maps with written feedback and red-pen ink.
- Send App Feedback to the people who build the app.

The words used here have exact meanings, defined in the [Glossary](GLOSSARY.md).

## Run it locally

There is no build step or dependency to install. From the top folder of the repo, start any static file server:

```sh
python -m http.server 8000
```

Then open <http://127.0.0.1:8000/>.

> [!WARNING]
> A local copy connects to the **real Supabase project**, so anything you save changes real data. Use a throwaway Task or a Guest account, and never test on a real Class.

## Run the tests

GitHub runs all three sets of tests below on every pull request.

### Logic tests

These need only [Node.js](https://nodejs.org), and have been run on version 22:

```sh
node --test
```

They cover the logic in `js/project-access.js`, `js/reference-fit.js`, `js/follow-on.js`, `js/map-downloads.js`, `js/class-records.js` and `js/map-state.js`. They also check the scripts themselves: that the `?v=` numbers match, and that [CLAUDE.md](CLAUDE.md) lists the right script order, that no script replaces another's functions, that only `js/database.js` calls Supabase, and that only `js/map-state.js` changes the open map.

### Database tests

`tests/sql/` runs the scripts in `docs/sql/` in [PGlite](https://pglite.dev) (Postgres inside Node) against a minimal stand-in for the Supabase schema (`schema.sql`), so nothing touches real data. They cover Class names and school years, Follow-on Tasks and their Groups, Approved and Returned Reviews, and the rules for Revised Maps. Set them up once, then run them:

```sh
cd tests/sql
npm install
npm test
```

### Browser tests

`tests/browser/` runs the real app in Chromium with Supabase replaced by an in-memory fake (`fake-supabase.js`), so nothing touches real data. They cover signing in, entering a Task Code, the App Tutorial, the Task editor, opening a Task, Reviews, Revised Maps, Follow-on Tasks and getting a Class ready for one. Set them up once, then run them:

```sh
cd tests/browser
npm install
npx playwright install chromium
npm test
```

Each test sets up the rows, server replies and errors it needs in `window.fakeSupabase`. `app.js` there has the shared steps: open the app, sign in as a Teacher, open a Project as a student or Guest, and draw a Landmark. The rest of the app has no automated tests yet, so check other changes in a browser.

## How the code is arranged

```text
kampungpals/
├── CLAUDE.md               # guide for AI agents
├── index.html              # the app's single page
├── privacy.html            # privacy policy
├── css/
│   └── style.css
├── js/                     # loaded in this order by index.html
│   ├── project-access.js   # what a device may do with a Project
│   ├── reference-fit.js    # how a Reference Map fills the map area
│   ├── follow-on.js        # rules and wording for Follow-on Tasks
│   ├── map-downloads.js    # file names, sizes and formats for map downloads
│   ├── class-records.js    # school years, and the year-end summary of a Class
│   ├── database.js         # every call to Supabase
│   ├── map-state.js        # the open map, and undo
│   ├── app.js              # the main app
│   ├── review.js           # marking a map, and what a student sees of their Review
│   ├── map-tools.js        # extra drawing tools
│   ├── revised-map.js      # Task folders and Revised Maps
│   └── tutorial.js         # the App Tutorial
├── assets/                 # logo and images
├── tests/                  # logic tests, run with node --test
│   ├── browser/            # browser tests, run with npm test (see above)
│   └── sql/                # database tests, run with npm test (see above)
├── tools/                  # App Feedback email script (Google Apps Script)
├── docs/
│   ├── adr/                # decisions and why they were made
│   ├── research/           # facts we looked up, with sources
│   ├── specs/              # what each feature was meant to do
│   └── sql/                # database changes, each with a check and an undo
└── GLOSSARY.md             # what the app's words mean
```

Later scripts use earlier ones as they load, so the order in `index.html` matters.

## Publishing

Every push to `main` goes live straight away:

- **[kampungpals.app](https://kampungpals.app)** is built by Cloudflare Pages, which publishes the top folder of the repo. Moving `index.html` needs a matching change to the Cloudflare settings, or the site goes down.
- A second copy is published to [GitHub Pages](https://amoskhan.github.io/kampungpals/).

When you change the CSS or a script, also change the `?v=` number on its link in `index.html`. Otherwise, a browser can mix old and new files and break the layout.

## Backend

Sign-in, data and image storage use [Supabase](https://supabase.com). **The database setup is not in this repo**, so a fresh copy of this code cannot create its own backend. App Feedback emails come from a separate Google Apps Script, set up using [this guide](docs/app-feedback-email-setup.md).

## Documentation

- [Glossary](GLOSSARY.md)
- [Architecture decisions](docs/adr/)
- [Feature specs](docs/specs/)
- [Privacy policy](privacy.html)

## Credits

Kampung Pals is a prototype created by **Muhammad Akid Durrani Bin Imran** and **Khan Jun Ming, Amos**.

## Licence

No licence has been chosen yet, so the authors keep all rights to this code.
