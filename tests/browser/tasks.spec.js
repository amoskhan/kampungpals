const { test, expect } = require("@playwright/test");
const { openApp, signInAsTeacher, openProjectAsLearner } = require("./app");

/*
A Teacher with two Classes and two Tasks. School map is set for TG1 and has a
Reference Map, one handed-in map and a Review. Park map has none of these.
OLD is an archived Class.

arg.errors is the calls that fail: by table and then kind of call, or by
storage call. The page's alerts and confirms are collected in window.said, and
window.answer is the reply to a confirm.
*/
function setUp(arg) {
    const fake = window.fakeSupabase;
    const task = (id, title, code, created_at, more) => ({
        id, title, task_code: code, created_at,
        teacher_id: "teacher-1",
        instructions: "Map the school.",
        follows_on_task_id: null,
        reference_path: null,
        allow_guests: true,
        allowed_tools: {},
        ...more
    });

    fake.tables.classes = [
        { id: "class-1", teacher_id: "teacher-1", class_name: "TG1", active: true },
        { id: "class-2", teacher_id: "teacher-1", class_name: "TG2", active: true }
    ];
    fake.tables.tasks = [
        task("park", "Park map", "PARK", "2026-11-01T00:00:00Z"),
        task("school", "School map", "SCHL", "2026-11-20T00:00:00Z", {
            reference_path: "teacher-1/school/old.png",
            allowed_tools: { reference_crops: { computer: { zoom: 2 } } }
        })
    ];
    fake.tables.task_classes = [
        { task_id: "school", class_id: "class-1" },
        { task_id: "park", class_id: "class-2" }
    ];
    fake.tables.submissions = [
        { id: "map-1", task_id: "school", status: "submitted", class_id: "class-1", submission_number: 1 },
        { id: "map-2", task_id: "park", status: "submitted", class_id: "class-2", submission_number: 1 }
    ];
    fake.tables.submission_reviews = [
        { submission_id: "map-1", verdict: "approved" },
        { submission_id: "map-2", verdict: "approved" }
    ];
    fake.tables.submission_members = [];

    // An error with times set stops failing after that many calls.
    const next = error => {
        if (!error || error.times === 0) {
            return null;
        }
        if (error.times) {
            error.times -= 1;
        }
        return error;
    };

    window.failing = arg?.errors || {};
    fake.errors = {};

    for (const table of ["classes", "tasks", "task_classes"]) {
        fake.errors[table] = op => next(window.failing[table]?.[op]);
    }
    for (const call of ["upload", "remove", "createSignedUrl"]) {
        fake.errors[call] = () => next(window.failing[call]);
    }

    window.said = [];
    window.answer = true;
    window.alert = text => { window.said.push(text); };
    window.confirm = text => { window.said.push(text); return window.answer; };
}

const BROKEN = { message: "The database is down" };
const TAKEN = { code: "23505", message: "duplicate key" };

const IMAGE = {
    name: "my site.png",
    mimeType: "image/png",
    buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64"
    )
};

const taskList = page => page.locator("#teacherTasksList .teacher-task-item");
const heading = page => page.locator("#teacherTaskHeading");
const classBox = (page, name) =>
    page.locator("#taskAssignedClasses label").filter({ hasText: name }).locator("input");
const preview = page => page.locator("#teacherReferencePreview");
const status = page => page.locator("#cloudStatus");
const said = page => page.evaluate(() => window.said);
const reply = (page, answer) => page.evaluate(value => { window.answer = value; }, answer);
const fail = (page, failing) => page.evaluate(value => { window.failing = value; }, failing);
const rows = (page, table) => page.evaluate(name => window.fakeSupabase.tables[name], table);
const row = async (page, id) => (await rows(page, "tasks")).find(item => item.id === id);
const classesOf = async (page, id) =>
    (await rows(page, "task_classes"))
        .filter(link => link.task_id === id)
        .map(link => link.class_id)
        .sort();
const storageCalls = (page, name) =>
    page.evaluate(call => window.fakeSupabase.calls
        .filter(made => made.storage === call)
        .map(made => made.paths), name);

async function open(page, arg = {}) {
    const errors = await openApp(page, setUp, arg);
    await signInAsTeacher(page);
    return errors;
}

async function openTask(page, title) {
    await taskList(page).filter({ hasText: title }).click();
    await expect(heading(page)).toHaveText(title);
    await expect(page.locator("#submissionList")).not.toBeEmpty();
}

async function openWithTask(page, title = "School map") {
    const errors = await open(page);
    await openTask(page, title);
    return errors;
}

test.describe("the list of Tasks", () => {
    test("shows the newest first, with their codes", async ({ page }) => {
        const errors = await open(page);

        await expect(taskList(page)).toHaveText([/School map\s+Code\s+SCHL/, /Park map\s+Code\s+PARK/]);
        expect(await said(page)).toEqual([]);
        expect(errors).toEqual([]);
    });

    test("says why when the Tasks can't be loaded", async ({ page }) => {
        await open(page, { errors: { tasks: { select: BROKEN } } });

        await expect(taskList(page)).toHaveCount(0);
        expect(await said(page)).toEqual([BROKEN.message]);
    });
});

test.describe("a Task", () => {
    test("shows its settings, Classes and Reference Map", async ({ page }) => {
        await openWithTask(page);

        await expect(page.locator("#teacherTaskTitle")).toHaveValue("School map");
        await expect(classBox(page, "TG1")).toBeChecked();
        await expect(classBox(page, "TG2")).not.toBeChecked();
        await expect(preview(page).locator("img").first()).toHaveAttribute("src", /^data:image/);
        expect(await storageCalls(page, "createSignedUrl")).toContain("teacher-1/school/old.png");
    });

    test("says why when its Classes can't be loaded", async ({ page }) => {
        await open(page);
        await fail(page, { task_classes: { select: BROKEN } });
        await openTask(page, "School map");

        await expect(page.locator("#taskAssignedClasses")).toHaveText(BROKEN.message);
    });

    test("still opens when its Reference Map can't be loaded", async ({ page }) => {
        const errors = await open(page);
        await fail(page, { createSignedUrl: BROKEN });
        await openTask(page, "School map");

        await expect(preview(page).locator("img[src^='data:']")).toHaveCount(0);
        expect(await said(page)).toEqual([]);
        expect(errors).toEqual([]);
    });
});

test.describe("creating a Task", () => {
    test("opens it with a code of its own", async ({ page }) => {
        const errors = await open(page);
        await page.click("#createTaskButton");

        await expect(heading(page)).toHaveText("New OE Mapping Task");
        await expect(taskList(page)).toHaveCount(3);
        const made = (await rows(page, "tasks"))[2];
        expect(made).toMatchObject({
            teacher_id: "teacher-1",
            instructions: "Create an abstract map using relative size and position.",
            allow_guests: true
        });
        expect(made.allowed_tools.reference_fit).toBe("keep");
        expect(made.task_code).toMatch(/^\w{4,}$/);
        expect(errors).toEqual([]);
    });

    test("tries another code when one is taken", async ({ page }) => {
        await open(page, { errors: { tasks: { insert: { ...TAKEN, times: 3 } } } });
        await page.click("#createTaskButton");

        await expect(taskList(page)).toHaveCount(3);
        const codes = await page.evaluate(() => window.fakeSupabase.calls
            .filter(call => call.table === "tasks" && call.op === "insert")
            .map(call => call.payload.task_code));
        expect(codes).toHaveLength(4);
        expect(new Set(codes).size).toBe(4);
    });

    test("gives up after four taken codes", async ({ page }) => {
        await open(page, { errors: { tasks: { insert: { ...TAKEN, times: 4 } } } });
        await page.click("#createTaskButton");

        await expect.poll(() => said(page))
            .toEqual(["Could not generate a unique task code. Try again."]);
        await expect(taskList(page)).toHaveCount(2);
    });

    test("says why when it fails, without trying again", async ({ page }) => {
        await open(page, { errors: { tasks: { insert: { ...BROKEN, times: 1 } } } });
        await page.click("#createTaskButton");

        await expect.poll(() => said(page)).toEqual([BROKEN.message]);
        expect(await rows(page, "tasks")).toHaveLength(2);
    });
});

test.describe("saving a Task", () => {
    const save = page => page.click("#saveTaskSettingsButton");

    test("saves its settings and Classes, and leaves other Tasks alone", async ({ page }) => {
        const errors = await openWithTask(page);
        await page.fill("#teacherTaskTitle", " Canteen map ");
        await page.fill("#teacherTaskInstructions", "Map the canteen.");
        await page.locator("#allowGuests").uncheck({ force: true });
        await classBox(page, "TG1").uncheck();
        await classBox(page, "TG2").check();
        await save(page);

        await expect(status(page)).toHaveText("Task settings saved");
        await expect(heading(page)).toHaveText("Canteen map");
        await expect(taskList(page)).toHaveText([/Canteen map/, /Park map/]);
        expect(await row(page, "school")).toMatchObject({
            title: "Canteen map", instructions: "Map the canteen.", allow_guests: false
        });
        expect(await row(page, "park")).toMatchObject({ title: "Park map", allow_guests: true });
        expect(await classesOf(page, "school")).toEqual(["class-2"]);
        expect(await classesOf(page, "park")).toEqual(["class-2"]);
        expect(errors).toEqual([]);
    });

    test("keeps a Class that was already chosen, once", async ({ page }) => {
        await openWithTask(page);
        await classBox(page, "TG2").check();
        await save(page);

        await expect(status(page)).toHaveText("Task settings saved");
        expect(await classesOf(page, "school")).toEqual(["class-1", "class-2"]);
    });

    test("can be set for no Class", async ({ page }) => {
        await openWithTask(page);
        await classBox(page, "TG1").uncheck();
        await save(page);

        await expect(status(page)).toHaveText("Task settings saved");
        expect(await classesOf(page, "school")).toEqual([]);
        expect(await classesOf(page, "park")).toEqual(["class-2"]);
    });

    test("stays set for an archived Class, which the Teacher can't see here", async ({ page }) => {
        await openWithTask(page);
        await page.evaluate(() => window.fakeSupabase.tables.task_classes.push(
            { task_id: "school", class_id: "class-old" }
        ));
        await classBox(page, "TG1").uncheck();
        await classBox(page, "TG2").check();
        await save(page);

        await expect(status(page)).toHaveText("Task settings saved");
        expect(await classesOf(page, "school")).toEqual(["class-2", "class-old"]);
    });

    test("keeps its Classes when they couldn't be shown", async ({ page }) => {
        await open(page);
        await fail(page, { task_classes: { select: BROKEN } });
        await openTask(page, "School map");
        await expect(page.locator("#taskAssignedClasses")).toHaveText(BROKEN.message);
        await save(page);

        await expect(status(page)).toHaveText("Task settings saved");
        expect(await classesOf(page, "school")).toEqual(["class-1"]);
    });

    for (const [when, failing] of [
        ["its settings", { tasks: { update: BROKEN } }],
        ["adding a Class", { task_classes: { upsert: BROKEN } }],
        ["removing a Class", { task_classes: { delete: BROKEN } }]
    ]) {
        test(`says why when saving fails: ${when}`, async ({ page }) => {
            await openWithTask(page);
            await fail(page, failing);
            await page.fill("#teacherTaskTitle", "Canteen map");
            await save(page);

            await expect.poll(() => said(page)).toEqual([BROKEN.message]);
            await expect(page.locator("#saveTaskSettingsButton")).toHaveText("Save failed");
            await expect(status(page)).toHaveText("Task settings save failed");
            await expect(page.locator("#teacherTaskTitle")).toHaveValue("Canteen map");
            await expect(page.locator("#saveTaskSettingsButton")).toBeEnabled();
        });
    }
});

test.describe("deleting a Task", () => {
    const remove = page => page.click("#deleteTaskButton");

    test("deletes it with its maps, Reviews and Reference Map", async ({ page }) => {
        const errors = await openWithTask(page);
        await remove(page);

        await expect(taskList(page)).toHaveText([/Park map/]);
        await expect(status(page)).toHaveText("Task deleted");
        await expect(page.locator("#taskEditor")).toBeHidden();
        expect(await said(page)).toHaveLength(2);
        expect((await rows(page, "submissions")).map(item => item.id)).toEqual(["map-2"]);
        expect((await rows(page, "submission_reviews")).map(item => item.submission_id)).toEqual(["map-2"]);
        expect(await storageCalls(page, "remove")).toEqual([["teacher-1/school/old.png"]]);
        expect(errors).toEqual([]);
    });

    test("deletes nothing if the Teacher cancels", async ({ page }) => {
        await openWithTask(page);
        await reply(page, false);
        await remove(page);

        expect(await rows(page, "tasks")).toHaveLength(2);
        expect(await rows(page, "submissions")).toHaveLength(2);
    });

    test("keeps a Reference Map that a Follow-on Task shares", async ({ page }) => {
        await open(page);
        await page.evaluate(async () => {
            window.fakeSupabase.tables.tasks[0].reference_path = "teacher-1/school/old.png";
            await loadTeacherTasks();
        });
        await openTask(page, "School map");
        await remove(page);

        await expect(taskList(page)).toHaveText([/Park map/]);
        expect(await storageCalls(page, "remove")).toEqual([]);
    });

    test("still deletes it when its Reference Map can't be deleted", async ({ page }) => {
        await openWithTask(page);
        await fail(page, { remove: BROKEN });
        await remove(page);

        await expect(status(page)).toHaveText("Task deleted");
        await expect(taskList(page)).toHaveText([/Park map/]);
    });

    test("says why when it fails", async ({ page }) => {
        await openWithTask(page);
        await fail(page, { tasks: { delete: BROKEN } });
        await remove(page);

        await expect.poll(() => said(page)).toContain(BROKEN.message);
        await expect(status(page)).toHaveText("Delete failed");
        await expect(taskList(page)).toHaveCount(2);
    });

    test("says so when the database deleted nothing", async ({ page }) => {
        await openWithTask(page);
        await page.evaluate(() => {
            window.fakeSupabase.tables.tasks =
                window.fakeSupabase.tables.tasks.filter(item => item.id !== "school");
        });
        await remove(page);

        await expect.poll(() => said(page))
            .toContain("This task could not be deleted. You may no longer have access to it.");
    });
});

test.describe("a Task's Reference Map", () => {
    const choose = page => page.setInputFiles("#teacherReferenceFile", IMAGE);
    const isDone = page => expect(page.locator("#teacherReferenceFile")).toHaveValue("");

    test("can be replaced, which deletes the old image and its crops", async ({ page }) => {
        const errors = await openWithTask(page);
        await choose(page);
        await isDone(page);

        const [path] = await storageCalls(page, "upload");
        expect(path).toMatch(/^teacher-1\/school\/\d+-my.site\.png$/);
        const saved = await row(page, "school");
        expect(saved.reference_path).toBe(path);
        expect(saved.allowed_tools.reference_crops).toEqual({});
        expect(await storageCalls(page, "remove")).toEqual([["teacher-1/school/old.png"]]);
        expect((await row(page, "park")).reference_path).toBeNull();
        expect(errors).toEqual([]);
    });

    test("deletes nothing when it is the first one", async ({ page }) => {
        await openWithTask(page, "Park map");
        await choose(page);
        await isDone(page);

        expect((await row(page, "park")).reference_path).toContain("teacher-1/park/");
        expect(await storageCalls(page, "remove")).toEqual([]);
    });

    test("says why when the image can't be uploaded, and keeps the old one", async ({ page }) => {
        await openWithTask(page);
        await fail(page, { upload: BROKEN });
        await choose(page);

        await expect.poll(() => said(page)).toEqual([BROKEN.message]);
        expect((await row(page, "school")).reference_path).toBe("teacher-1/school/old.png");
        expect(await storageCalls(page, "remove")).toEqual([]);
    });

    test("says why when the Task can't be changed, and keeps the old one", async ({ page }) => {
        await openWithTask(page);
        await fail(page, { tasks: { update: BROKEN } });
        await choose(page);

        await expect.poll(() => said(page)).toEqual([BROKEN.message]);
        expect(await storageCalls(page, "remove")).toEqual([]);
    });

    test("can be removed", async ({ page }) => {
        await openWithTask(page);
        await page.click("#removeReferenceButton");

        await expect.poll(async () => (await row(page, "school")).reference_path).toBeNull();
        await expect.poll(() => storageCalls(page, "remove")).toEqual([["teacher-1/school/old.png"]]);
        await expect(preview(page).locator("img[src^='data:']")).toHaveCount(0);
    });

    test("stays when removing it fails", async ({ page }) => {
        await openWithTask(page);
        await fail(page, { tasks: { update: BROKEN } });
        await page.click("#removeReferenceButton");

        await expect.poll(() => said(page)).toContain(BROKEN.message);
        expect((await row(page, "school")).reference_path).toBe("teacher-1/school/old.png");
        expect(await storageCalls(page, "remove")).toEqual([]);
    });

    // The image is left behind, but the Task is right.
    for (const [when, act, path] of [
        ["replaced", choose, /my.site\.png$/],
        ["removed", page => page.click("#removeReferenceButton"), /^null$/]
    ]) {
        test(`can be ${when} even when the old image can't be deleted`, async ({ page }) => {
            const errors = await openWithTask(page);
            await fail(page, { remove: BROKEN });
            await page.evaluate(() => { window.fakeSupabase.calls.length = 0; });
            await act(page);

            // The Task is opened again once the change is done.
            await expect.poll(() => page.evaluate(() => window.fakeSupabase.calls
                .some(call => call.table === "task_classes"))).toBe(true);
            await expect.poll(() => page.evaluate(() => String(selectedTeacherTask.reference_path)))
                .toMatch(path);
            expect(await said(page)).not.toContain(BROKEN.message);
            expect(errors).toEqual([]);
        });
    }
});

test.describe("creating a Follow-on Task", () => {
    async function create(page, failing = {}) {
        await openWithTask(page);
        await page.click("#createFollowOnButton");
        await page.fill("#followOnTitleInput", "Hazards at school");
        await expect(page.locator("#confirmFollowOnButton")).toBeEnabled();
        await fail(page, failing);
        await page.click("#confirmFollowOnButton");
    }

    const error = page => page.locator("#followOnError");

    test("sets it for the same Classes", async ({ page }) => {
        const errors = await openWithTask(page);
        // A Class this Teacher doesn't teach isn't copied.
        await page.evaluate(() => window.fakeSupabase.tables.task_classes
            .push({ task_id: "school", class_id: "class-other" }));
        await page.click("#createFollowOnButton");
        await page.fill("#followOnTitleInput", "Hazards at school");
        await page.click("#confirmFollowOnButton");

        await expect(heading(page)).toHaveText("Hazards at school");
        await expect(page.locator("#followOnModal")).toBeHidden();
        const made = (await rows(page, "tasks"))[2];
        expect(made).toMatchObject({
            title: "Hazards at school",
            teacher_id: "teacher-1",
            follows_on_task_id: "school",
            reference_path: "teacher-1/school/old.png"
        });
        expect(await classesOf(page, made.id)).toEqual(["class-1"]);
        await expect(classBox(page, "TG1")).toBeChecked();
        expect(errors).toEqual([]);
    });

    test("tries another code when one is taken", async ({ page }) => {
        await create(page, { tasks: { insert: { ...TAKEN, times: 3 } } });
        await expect(heading(page)).toHaveText("Hazards at school");
    });

    test("gives up after four taken codes", async ({ page }) => {
        await create(page, { tasks: { insert: { ...TAKEN, times: 4 } } });
        await expect(error(page)).toHaveText("Could not generate a unique task code. Try again.");
        expect(await rows(page, "tasks")).toHaveLength(2);
    });

    for (const [when, failing] of [
        ["its Classes can't be checked", { task_classes: { select: BROKEN } }],
        ["it can't be created", { tasks: { insert: { ...BROKEN, times: 1 } } }],
        ["it can't be set for its Classes", { task_classes: { insert: BROKEN, upsert: BROKEN } }]
    ]) {
        test(`says why when ${when}`, async ({ page }) => {
            await create(page, failing);
            await expect(error(page)).toHaveText(BROKEN.message);
            await expect(page.locator("#confirmFollowOnButton")).toBeEnabled();
        });
    }
});

test.describe("opening a Task by its code", () => {
    for (const [who, identity, call, args] of [
        ["a Roster student", "registered", "student_get_task_by_code", { p_code: "NEXT", p_student_id: "student-1" }],
        ["a Guest", "guest", "guest_get_task_by_code", { p_code: "NEXT" }]
    ]) {
        test(`${who} continues into a Follow-on Task`, async ({ page }) => {
            await openApp(page, () => {
                const project = id => ({
                    submission_id: id, id, task_id: "t", task_code: "SCHL", task_title: id,
                    instructions: "", reference_path: null, allowed_tools: {}, status: "draft",
                    updated_at: "2026-11-21T00:00:00Z", submitted_at: null,
                    map_data: { shapes: [], routes: [], hazards: [] }, group_members: []
                });
                const load = ({ p_submission_id }) => [project(p_submission_id)];
                const find = ({ p_code }) => p_code === "NEXT"
                    ? [{ task_id: "next", task_code: "NEXT", existing_submission_id: "map-next" }]
                    : [];
                const lock = () => [{ acquired: true }];
                Object.assign(window.fakeSupabase.rpc, {
                    student_load_project: load, guest_load_project: load,
                    student_get_task_by_code: find, guest_get_task_by_code: find,
                    claim_submission_edit_lock: lock, renew_submission_edit_lock: lock
                });
            });
            await openProjectAsLearner(page, "map-first", identity);
            await page.evaluate(() => continueInFollowOnTask("NEXT"));
            await expect(page.locator("#taskTitle")).toHaveText("map-next");

            expect(await page.evaluate(name => window.fakeSupabase.calls
                .filter(made => made.rpc === name)
                .map(made => made.args), call)).toEqual([args]);
            expect(await page.evaluate(() => continueInFollowOnTask("NOPE").catch(error => error.message)))
                .toBe("That Task could not be opened.");
        });
    }
});
