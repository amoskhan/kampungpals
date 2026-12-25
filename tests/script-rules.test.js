const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { scriptProblems } = require("./script-rules.js");

// Lower this when you remove an override. Never raise it.
const OVERRIDE_COUNT = 13;

const ROOT = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");

test("the real app follows the rules, and CLAUDE.md is up to date", () => {
    const scripts = Object.fromEntries(
        fs.readdirSync(path.join(ROOT, "js")).map(name => [name, read(`js/${name}`)])
    );

    assert.deepEqual(
        scriptProblems({
            html: read("index.html"),
            scripts,
            guide: read("CLAUDE.md"),
            overrideCount: OVERRIDE_COUNT
        }),
        []
    );
});

// A tiny app that follows every rule. Each test breaks one thing.
function app(changes = {}) {
    return {
        html: [
            '<link rel="stylesheet" href="css/style.css?v=1">',
            '<script src="https://cdn.example/library.js"></script>',
            '<script src="js/main.js?v=1"></script>',
            '<script src="js/extra.js?v=1"></script>'
        ].join("\n"),
        scripts: {
            "main.js": "function draw() {}\nasync function save() {}\nfunction undo() {}",
            "extra.js": "const originalDraw = draw;\ndraw =\n    function () { originalDraw(); };"
        },
        guide: [
            "## Script order",
            "1. `main.js`: the app",
            "2. `extra.js`: more tools",
            "## Overrides",
            "| Function | Replaced by |",
            "| --- | --- |",
            "| `draw` | `extra.js` |",
            "## Something else",
            "| `undo` | `extra.js` |"
        ].join("\n"),
        overrideCount: 1,
        ...changes
    };
}

test("an app that follows the rules has no problems", () => {
    assert.deepEqual(scriptProblems(app()), []);
});

test("?v= numbers that differ are a problem", () => {
    const html = app().html.replace("extra.js?v=1", "extra.js?v=2");

    assert.deepEqual(scriptProblems(app({ html })), [
        "index.html: the ?v= numbers differ (1, 2). Give every script and stylesheet the same one."
    ]);
});

test("a script or stylesheet with no ?v= number is a problem", () => {
    const html = app().html.replace("style.css?v=1", "style.css");

    assert.deepEqual(scriptProblems(app({ html })), [
        "index.html: css/style.css has no ?v= number."
    ]);
});

function withExtra(code) {
    const { scripts } = app();

    return app({ scripts: { ...scripts, "extra.js": scripts["extra.js"] + "\n" + code } });
}

const NEW_OVERRIDE = [
    "CLAUDE.md: save is overridden by extra.js, but the Overrides table doesn't say so.",
    "There are 2 overrides, not 1. If you added one, call the code directly instead. " +
        "If you removed one, lower OVERRIDE_COUNT in tests/script-rules.test.js."
];

for (const [how, code] of [
    ["assigning to it", "save = async () => {};"],
    ["assigning through window", "window.save = () => {};"],
    ["assigning through window by name", 'window["save"] = () => {};'],
    ["declaring it again", "function save() {}"],
    ["declaring it again with var", "var save = () => {};"],
    ["unpacking a list", "[save] = [() => {}];"],
    ["unpacking an object", "({ data, save } = tools);"]
]) {
    test(`a new override made by ${how} is a problem`, () => {
        assert.deepEqual(scriptProblems(withExtra(code)), NEW_OVERRIDE);
    });
}

test("using a function, or its name for something else, is not an override", () => {
    const code = [
        "save();",
        "if (save === undo) {}",
        "const tools = { save: 1 };",
        "tools.save = 2;",
        "({ data, error } = tools);",
        "(() => { const undo = 1; let save = undo; })();",
        "const html = '<button data-save=\"1\">';",
        "undo(); // save = nothing",
        "// save = nothing",
        "/* undo = nothing */"
    ].join("\n");

    assert.deepEqual(scriptProblems(withExtra(code)), []);
});

test("a function replaced twice must be listed twice, in order", () => {
    const changed = withExtra("draw = () => {};");

    assert.match(
        scriptProblems(changed)[0],
        /draw is overridden by extra\.js, extra\.js, but the Overrides table says extra\.js\./
    );

    changed.guide = changed.guide.replace(
        "| `draw` | `extra.js` |",
        "| `draw` | `extra.js`, `extra.js` |"
    );
    changed.overrideCount = 2;

    assert.deepEqual(scriptProblems(changed), []);
});

test("an override that is gone must leave the guide and lower the count", () => {
    const { scripts } = app();
    const problems = scriptProblems(app({ scripts: { ...scripts, "extra.js": "" } }));

    assert.equal(
        problems[0],
        "CLAUDE.md: the Overrides table lists draw, but nothing overrides it now."
    );
    assert.match(problems[1], /^There are 0 overrides, not 1\./);
});

test("the guide's script order must match index.html", () => {
    const guide = app().guide
        .replace("1. `main.js`", "1. `extra.js`")
        .replace("2. `extra.js`", "2. `main.js`");

    assert.deepEqual(scriptProblems(app({ guide })), [
        "CLAUDE.md: the script order is extra.js, main.js, but index.html loads main.js, extra.js."
    ]);
});

for (const code of [
    "Object.assign(window, { save() {} });",
    'Object.defineProperty(window, "save", { value: undo });',
    'window["sa" + "ve"] = undo;'
]) {
    test(`replacing functions in a way the check can't follow is a problem: ${code}`, () => {
        assert.deepEqual(scriptProblems(withExtra(code)), [
            "extra.js: this sets shared names in a way the check can't follow: " +
                `${code.slice(0, 40)}. Call the code directly instead.`
        ]);
    });
}

for (const code of [
    'sb.from("tasks").select();',
    'const { rpc } = sb;',
    "const other = window.supabase.createClient(url, key);"
]) {
    test(`calling Supabase outside database.js is a problem: ${code}`, () => {
        assert.deepEqual(scriptProblems(withExtra(code)), [
            "extra.js: this calls Supabase itself. Add an action to js/database.js and call that instead."
        ]);
    });
}

test("database.js may call Supabase, and other scripts may mention it", () => {
    const { html, scripts, guide } = app();

    assert.deepEqual(scriptProblems(app({
        html: `${html}\n<script src="js/database.js?v=1"></script>`,
        scripts: { ...scripts, "database.js": "const sb = window.supabase.createClient();" },
        guide: guide.replace("## Overrides", "3. `database.js`\n## Overrides")
    })), []);
    assert.deepEqual(scriptProblems(withExtra("// sb is in database.js")), []);
});

for (const [how, tag] of [
    ["single quotes", "<script src='js/late.js?v=1'></script>"],
    ["a ./ path", '<script src="./js/late.js?v=1"></script>'],
    ["other attributes first", '<script defer src="js/late.js?v=1"></script>']
]) {
    test(`a script added with ${how} is still checked`, () => {
        const { html, scripts } = app();
        const problems = scriptProblems(app({
            html: `${html}\n${tag}`,
            scripts: { ...scripts, "late.js": "undo = () => {};" }
        }));

        assert.match(problems[0], /index\.html loads main\.js, extra\.js, late\.js\./);
        assert.match(problems[1], /undo is overridden by late\.js/);
    });
}

test("a script written inside index.html is a problem", () => {
    const html = app().html + "\n<script>save = undo;</script>";

    assert.deepEqual(scriptProblems(app({ html })), [
        "index.html: put scripts in js/, not in the page, so they can be checked."
    ]);
});

test("a script that index.html loads but isn't in js/ is a problem", () => {
    const html = app().html + '\n<script src="js/gone.js?v=1"></script>';

    assert.equal(
        scriptProblems(app({ html }))[0],
        "index.html: js/gone.js is loaded, but there is no such file."
    );
});

test("a script tag that is commented out is ignored", () => {
    const html = app().html + '\n<!-- <script src="js/gone.js"></script> -->';

    assert.deepEqual(scriptProblems(app({ html })), []);
});
