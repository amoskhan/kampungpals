/*
Script rules: checks that read index.html, the scripts and CLAUDE.md as text.
script-rules.test.js runs them on the real app.

scriptProblems returns one plain sentence for each problem, or an empty list.
*/
function localFiles(html) {
    return [...html.matchAll(/(?:src|href)\s*=\s*["'](?:\.?\/)?((?:js|css)\/[^"'?]+)(?:\?v=([^"']*))?["']/g)]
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

function pageProblems(html, scripts) {
    const problems = loadOrder(html)
        .filter(name => !(name in scripts))
        .map(name => `index.html: js/${name} is loaded, but there is no such file.`);

    if (/<script(?![^>]*\ssrc\s*=)[^>]*>/i.test(html)) {
        problems.push(
            "index.html: put scripts in js/, not in the page, so they can be checked."
        );
    }

    return problems;
}

function loadOrder(html) {
    return localFiles(html)
        .filter(file => file.path.startsWith("js/"))
        .map(file => file.path.slice("js/".length));
}

// Removes comments that start a line or follow the end of a statement or block.
function withoutComments(code) {
    return code
        .replace(/^[ \t]*\/\*[\s\S]*?\*\//gm, "")
        .replace(/(^|[;,{}()])[ \t]*\/\/.*$/gm, "$1");
}

function topLevelFunctions(code) {
    return [...code.matchAll(/^(?:(?:async )?function\s*\*?|var)\s*([\w$]+)/gm)]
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

    // [a, b] = ... and ({ a, b } = ...)
    const unpacking = /^[ \t]*(?:\[([^\]=;]*)\]|\(\{([^}=;]*)\})\s*=(?![=>])/gm;

    for (const [script, text] of code) {
        for (const [, declares, name] of text.matchAll(assignment)) {
            if (!declares && declaredIn.has(name)) {
                add(name, script);
            }
        }

        for (const [, list, object] of text.matchAll(unpacking)) {
            for (const [name] of (list || object || "").matchAll(/[\w$]+/g)) {
                if (declaredIn.has(name)) {
                    add(name, script);
                }
            }
        }
    }

    return overrides;
}

/*
Ways of setting shared names that findOverrides can't follow, so they are not
allowed at all: Object.assign(window, ...) and a computed window[name].
*/
function untraceableProblems(order, scripts) {
    const patterns = [
        /Object\s*\.\s*(?:assign|definePropert(?:y|ies))\(\s*(?:window|globalThis|self)\b/g,
        /(?<![\w$.])(?:window|globalThis|self)\s*\[(?!\s*(["'`])[\w$]+\1\s*\])[^\]]*\]\s*=(?![=>])/g
    ];

    return order.flatMap(script => {
        const code = withoutComments(scripts[script]);

        return patterns.flatMap(pattern =>
            [...code.matchAll(pattern)].map(match => {
                const line = code.slice(match.index).trimStart().split("\n")[0];

                return `${script}: this sets shared names in a way the check can't follow: ` +
                    `${line.slice(0, 40)}. Call the code directly instead.`;
            })
        );
    });
}

// Only database.js may use sb, the connection to Supabase, or make another one.
function databaseProblems(order, scripts) {
    return order
        .filter(script => script !== "database.js")
        .filter(script => /\b(?:sb|createClient)\b/.test(withoutComments(scripts[script])))
        .map(script =>
            `${script}: this calls Supabase itself. Add an action to js/database.js and call that instead.`);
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
    const page = html.replace(/<!--[\s\S]*?-->/g, "");
    const order = loadOrder(page);
    const found = order.filter(name => name in scripts);

    return [
        ...pageProblems(page, scripts),
        ...versionProblems(page),
        ...orderProblems(guide, order),
        ...untraceableProblems(found, scripts),
        ...databaseProblems(found, scripts),
        ...overrideProblems(guide, findOverrides(found, scripts), overrideCount)
    ];
}

module.exports = { scriptProblems };
