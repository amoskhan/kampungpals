/*
Script rules: checks that read index.html, the scripts and CLAUDE.md as text.
script-rules.test.js runs them on the real app.

scriptProblems returns one plain sentence for each problem, or an empty list.
*/
function localFiles(html) {
    return [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(?:\?v=([^"]*))?"/g)]
        .map(([, path, version]) => ({ path, version }));
}

function versionProblems(html) {
    const files = localFiles(html);
    const versions = [...new Set(files.map(file => file.version).filter(Boolean))];

    const problems = files
        .filter(file => !file.version)
        .map(file => `index.html: ${file.path} has no ?v= number.`);

    if (versions.length > 1) {
        problems.push(
            `index.html: the ?v= numbers differ (${versions.join(", ")}). ` +
            "Give every script and stylesheet the same one."
        );
    }

    return problems;
}

function loadOrder(html) {
    return localFiles(html)
        .filter(file => file.path.startsWith("js/"))
        .map(file => file.path.slice("js/".length));
}

// Removes comments that start a line. A comment after code on the same line stays.
function withoutComments(code) {
    return code
        .replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, "")
        .replace(/^[ \t]*\/\/.*$/gm, "");
}

function topLevelFunctions(code) {
    return [...code.matchAll(/^(?:async )?function\s*\*?\s*([\w$]+)/gm)]
        .map(match => match[1]);
}

/*
An override is a script giving a new value to a top-level function, or
declaring it again, after another script has declared it. Returns the scripts
that override each function, in the order they run.
*/
function findOverrides(order, scripts) {
    const code = order.map(name => [name, withoutComments(scripts[name])]);
    const declaredIn = new Map();
    const overrides = new Map();

    const add = (name, script) =>
        overrides.set(name, [...(overrides.get(name) || []), script]);

    for (const [script, text] of code) {
        for (const name of topLevelFunctions(text)) {
            if (declaredIn.has(name)) {
                add(name, script);
            } else {
                declaredIn.set(name, script);
            }
        }
    }

    const assignment =
        /(\b(?:const|let|var)\s+)?(?<![\w$.-])(?:(?:window|globalThis|self)\s*(?:\.\s*|\[\s*["'`]))?([\w$]+)(?:["'`]\s*\])?\s*(?:\|\||&&|\?\?)?=(?![=>])/g;

    for (const [script, text] of code) {
        for (const [, declares, name] of text.matchAll(assignment)) {
            if (!declares && declaredIn.has(name)) {
                add(name, script);
            }
        }
    }

    return overrides;
}

// The text under one "## " heading of the guide.
function section(guide, heading) {
    const [, text = ""] = guide.split(new RegExp(`^## ${heading}\\s*$`, "m"));

    return text.split(/^## /m)[0];
}

function listedOrder(guide) {
    return [...section(guide, "Script order").matchAll(/^\d+\. `([^`]+)`/gm)]
        .map(match => match[1]);
}

function listedOverrides(guide) {
    return new Map(
        [...section(guide, "Overrides").matchAll(/^\| `([^`]+)` \| ([^|]+) \|/gm)]
            .map(([, name, scripts]) => [
                name,
                [...scripts.matchAll(/`([^`]+)`/g)].map(match => match[1])
            ])
    );
}

function orderProblems(guide, order) {
    const listed = listedOrder(guide).join(", ");

    return listed === order.join(", ")
        ? []
        : [
            `CLAUDE.md: the script order is ${listed || "missing"}, ` +
            `but index.html loads ${order.join(", ")}.`
        ];
}

function overrideProblems(guide, overrides, expectedCount) {
    const listed = listedOverrides(guide);
    const problems = [];

    for (const [name, scripts] of overrides) {
        const found = scripts.join(", ");

        if (!listed.has(name)) {
            problems.push(
                `CLAUDE.md: ${name} is overridden by ${found}, ` +
                "but the Overrides table doesn't say so."
            );
        } else if (listed.get(name).join(", ") !== found) {
            problems.push(
                `CLAUDE.md: ${name} is overridden by ${found}, ` +
                `but the Overrides table says ${listed.get(name).join(", ")}.`
            );
        }
    }

    for (const name of listed.keys()) {
        if (!overrides.has(name)) {
            problems.push(
                `CLAUDE.md: the Overrides table lists ${name}, but nothing overrides it now.`
            );
        }
    }

    const count = [...overrides.values()].flat().length;

    if (count !== expectedCount) {
        problems.push(
            `There are ${count} overrides, not ${expectedCount}. ` +
            "If you added one, call the code directly instead. " +
            "If you removed one, lower OVERRIDE_COUNT in tests/script-rules.test.js."
        );
    }

    return problems;
}

/*
html           index.html
scripts        the text of each script in js/, by file name
guide          CLAUDE.md
overrideCount  how many overrides there should be
*/
function scriptProblems({ html, scripts, guide, overrideCount }) {
    const order = loadOrder(html);

    return [
        ...versionProblems(html),
        ...orderProblems(guide, order),
        ...overrideProblems(guide, findOverrides(order, scripts), overrideCount)
    ];
}

module.exports = { scriptProblems };
