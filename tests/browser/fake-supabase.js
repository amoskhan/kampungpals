/*
An in-memory stand-in for supabase-js, loaded in place of the real library so
the app runs in a browser test without touching the real Supabase project.

Tests set it up before the app loads, through window.fakeSupabase:

tables  rows by table name, used by sb.from(...)
rpc     replies by function name: (args, tables) => data
errors  errors to answer with, by table, function, sign-in or storage call name.
        Each is an error, or a function returning one (or null for none).
        For a table the function is given the kind of call, such as "insert".
user    who is signed in when the app first opens. After that, signing in
        and out is remembered when the page reloads, as in the real library.

Every call is recorded in window.fakeSupabase.calls.
*/
(() => {
    const fake =
        window.fakeSupabase ||
        (window.fakeSupabase = {});

    fake.tables = fake.tables || {};
    fake.rpc = fake.rpc || {};
    fake.errors = fake.errors || {};
    fake.calls = [];

    let nextId = 0;

    const errorFor = (name, op) => {
        const error = fake.errors[name];

        return (typeof error === "function" ? error(op) : error) || null;
    };

    function query(table) {
        const state = {
            op: "select",
            payload: null,
            options: undefined,
            filters: [],
            sorts: [],
            single: false
        };

        function matches(row) {
            return state.filters.every(
                ([column, value, kind]) =>
                    !(column in row) ||
                    (
                        kind === "in"
                            ? value.includes(row[column])
                            : kind === "not in"
                                ? !value.includes(row[column])
                                : row[column] === value
                    )
            );
        }

        // Like the real library: the first column sorts first, nulls last.
        function compare(a, b) {
            for (const [column, ascending] of state.sorts) {
                const [x, y] = [a[column] ?? null, b[column] ?? null];

                if (x === y) {
                    continue;
                }

                if (x === null || y === null) {
                    return x === null ? 1 : -1;
                }

                return (x < y ? -1 : 1) * (ascending ? 1 : -1);
            }

            return 0;
        }

        function run() {
            const rows =
                fake.tables[table] ||
                (fake.tables[table] = []);

            let data;

            fake.calls.push({
                table,
                op: state.op,
                payload: state.payload,
                options: state.options
            });

            const failure = errorFor(table, state.op);

            if (failure) {
                return { data: null, error: failure };
            }

            // An upsert leaves out rows that are already there, if asked to.
            const conflict =
                state.op === "upsert" && state.options?.ignoreDuplicates
                    ? state.options.onConflict.split(",")
                    : null;
            const isNew = item =>
                !conflict ||
                !rows.some(row => conflict.every(column => row[column] === item[column]));

            if (state.op === "insert" || state.op === "upsert") {
                data = [].concat(state.payload).filter(isNew).map(item => ({
                    id: `fake-${++nextId}`,
                    created_at: new Date(Date.now() + nextId).toISOString(),
                    ...item
                }));
                rows.push(...data);
            } else if (state.op === "update") {
                data = rows.filter(matches);
                data.forEach(row => Object.assign(row, state.payload));
            } else if (state.op === "delete") {
                data = rows.filter(matches);
                fake.tables[table] = rows.filter(row => !matches(row));
            } else {
                data = rows.filter(matches).sort(compare);
            }

            data = JSON.parse(JSON.stringify(data));

            if (state.single) {
                data = data[0] ?? null;
            }

            return { data, error: null };
        }

        const builder = new Proxy({}, {
            get(_, method) {
                if (method === "then") {
                    return (resolve, reject) =>
                        Promise.resolve(run()).then(resolve, reject);
                }

                return (...args) => {
                    if (["insert", "update", "upsert", "delete"].includes(method)) {
                        state.op = method;
                        state.payload = args[0];
                        state.options = args[1];
                    } else if (method === "eq") {
                        state.filters.push([args[0], args[1], "eq"]);
                    } else if (method === "in") {
                        state.filters.push([args[0], args[1], "in"]);
                    } else if (method === "not" && args[1] === "in") {
                        // Written as "(a,b)", as in the real library.
                        state.filters.push([args[0], args[2].slice(1, -1).split(","), "not in"]);
                    } else if (method === "order") {
                        state.sorts.push([args[0], args[1]?.ascending !== false]);
                    } else if (method === "single" || method === "maybeSingle") {
                        state.single = true;
                    }

                    return builder;
                };
            }
        });

        return builder;
    }

    const image =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const anonymousUser = {
        id: "anonymous-user",
        is_anonymous: true
    };

    const SESSION_KEY = "fake-supabase-user";

    if (localStorage.getItem(SESSION_KEY) === null) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(fake.user || null));
    }

    const signedInUser = () => JSON.parse(localStorage.getItem(SESSION_KEY));
    const setUser = user => localStorage.setItem(SESSION_KEY, JSON.stringify(user));

    // One sign-in call: recorded, and failing if the test says so.
    const authCall = (name, reply) => async args => {
        fake.calls.push({ auth: name, args });

        const failure = errorFor(name);

        return failure
            ? { data: { user: null, session: null }, error: failure }
            : { data: reply(args), error: null };
    };

    // One storage call, for one path or a list of them.
    const storageCall = (name, reply) => async paths => {
        fake.calls.push({ storage: name, paths });

        const failure = errorFor(name);

        return failure
            ? { data: null, error: failure }
            : { data: reply(paths), error: null };
    };

    const signIn = user => {
        setUser(user);
        return { user, session: { user } };
    };

    const client = {
        from: query,

        async rpc(name, args) {
            fake.calls.push({ rpc: name, args });

            const failure = errorFor(name);

            if (failure) {
                return { data: null, error: failure };
            }

            const reply = fake.rpc[name];

            return {
                data: reply ? reply(args, fake.tables) : null,
                error: null
            };
        },

        storage: {
            from: () => ({
                upload: storageCall("upload", path => ({ path })),
                remove: storageCall("remove", () => []),
                createSignedUrl: storageCall("createSignedUrl", () => ({ signedUrl: image })),
                createSignedUrls: storageCall("createSignedUrls", paths =>
                    paths.map(path => ({ path, signedUrl: image })))
            })
        },

        auth: {
            getSession: authCall("getSession", () => {
                const user = signedInUser();
                return { session: user && { user } };
            }),
            getUser: authCall("getUser", () => ({ user: signedInUser() })),
            signInAnonymously: authCall("signInAnonymously", () => signIn(anonymousUser)),
            signInWithPassword: authCall("signInWithPassword", ({ email }) =>
                signIn({ id: "teacher-1", email })),
            signInWithOAuth: authCall("signInWithOAuth", () => ({})),
            signOut: authCall("signOut", () => {
                setUser(null);
                return {};
            }),
            onAuthStateChange: () => ({
                data: { subscription: { unsubscribe() {} } }
            })
        },

        channel() {
            const channel = {
                on: () => channel,
                subscribe: () => channel,
                unsubscribe() {}
            };

            return channel;
        },

        removeChannel: async () => {}
    };

    window.supabase = {
        createClient: () => client
    };
})();
