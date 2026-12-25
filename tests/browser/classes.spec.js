const { test, expect } = require("@playwright/test");
const { openApp, signInAsTeacher } = require("./app");

/*
A Teacher with two Classes. TG1 has Ali and Bea, plus Cam, who was removed
and still holds register number 3. OLD was archived.

arg.errors is the calls that fail, by table and then kind of call. The page's
alerts, confirms and prompts are collected in window.said. window.answer is
the reply to a confirm, and window.typed the reply to a prompt.
*/
function setUp(arg) {
    const fake = window.fakeSupabase;

    fake.tables.classes = [
        { id: "class-2", teacher_id: "teacher-1", class_name: "TG2", active: true },
        { id: "class-1", teacher_id: "teacher-1", class_name: "TG1", active: true },
        { id: "class-old", teacher_id: "teacher-1", class_name: "OLD", active: false, school_year: 2025 }
    ];
    fake.tables.students = [
        { id: "abe", student_name: "Abe", class_id: "class-1", register_no: null, active: true },
        { id: "bea", student_name: "Bea", class_id: "class-1", register_no: 2, active: true },
        { id: "ali", student_name: "Ali", class_id: "class-1", register_no: 1, active: true },
        { id: "cam", student_name: "Cam", class_id: "class-1", register_no: 3, active: false },
        { id: "dan", student_name: "Dan", class_id: "class-2", register_no: 1, active: true },
        { id: "eli", student_name: "Eli", class_id: "class-old", register_no: 1, active: true },
        { id: "fay", student_name: "Fay", class_id: "class-old", register_no: 2, active: false }
    ];
    fake.tables.submissions = [
        { id: "map-ali", class_id: "class-1" },
        { id: "map-dan", class_id: "class-2" },
        { id: "map-shared", class_id: "class-3" }
    ];
    fake.tables.submission_members = [
        { submission_id: "map-ali", student_id: "ali" },
        { submission_id: "map-shared", student_id: "cam" },
        { submission_id: "map-dan", student_id: "dan" }
    ];

    window.failing = arg?.errors || {};

    for (const table of ["classes", "students", "submissions", "submission_members"]) {
        fake.errors = fake.errors || {};
        fake.errors[table] = op => window.failing[table]?.[op] || null;
    }

    window.said = [];
    window.answer = true;
    window.typed = null;
    window.alert = text => { window.said.push(text); };
    window.confirm = text => { window.said.push(text); return window.answer; };
    window.prompt = text => { window.said.push(text); return window.typed; };

    // Stands in for the spreadsheet reader: one name on each line.
    window.XLSX = {
        read: buffer => ({ SheetNames: ["names"], Sheets: { names: new TextDecoder().decode(buffer) } }),
        utils: {
            sheet_to_json: text => text.trim().split("\n").map(line => [line]),
            aoa_to_sheet: rows => ({ rows }),
            book_new: () => ({}),
            book_append_sheet: (book, sheet) => { book.rows = sheet.rows; }
        },
        // The "file" is the rows as JSON, so a test can read them.
        write: book => JSON.stringify(book.rows)
    };
}

const BROKEN = { message: "The database is down" };

const classList = page => page.locator("#teacherClassesList .teacher-task-item");
const archivedList = page => page.locator("#archivedClassesList .teacher-task-item");
const roster = page => page.locator("#classRosterList .class-roster-row");
const said = page => page.evaluate(() => window.said);
const rows = (page, table) => page.evaluate(name => window.fakeSupabase.tables[name], table);
const row = async (page, table, id) => (await rows(page, table)).find(item => item.id === id);
const reply = (page, replies) => page.evaluate(values => Object.assign(window, values), replies);
const fail = (page, failing) => page.evaluate(value => { window.failing = value; }, failing);

async function open(page, arg = {}) {
    const errors = await openApp(page, setUp, arg);
    await signInAsTeacher(page);
    await page.click("#teacherClassesTabButton");
    return errors;
}

async function openClass(page, name = "TG1") {
    await classList(page).filter({ hasText: name }).click();
    await expect(page.locator("#teacherClassHeading")).toHaveText(name);
}

async function openWithClass(page, arg) {
    const errors = await open(page, arg);
    await openClass(page);
    await expect(roster(page)).toHaveCount(3);
    return errors;
}

async function addStudent(page, name) {
    await page.fill("#newStudentName", name);
    await page.click("#addStudentButton");
}

async function chooseFile(page, ...names) {
    await page.setInputFiles("#classListFile", {
        name: "names.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(names.join("\n"))
    });
}

test.describe("the list of Classes", () => {
    test("shows each Class in order, with how many students it has", async ({ page }) => {
        const errors = await open(page);

        await expect(classList(page)).toHaveText([/TG1\s+3\s+students/, /TG2\s+1\s+students/]);
        expect(await said(page)).toEqual([]);
        expect(errors).toEqual([]);
    });

    test("says why when the Classes can't be loaded", async ({ page }) => {
        await open(page, { errors: { classes: { select: BROKEN } } });

        await expect(classList(page)).toHaveCount(0);
        expect(await said(page)).toContain(BROKEN.message);
    });

    test("still shows the Classes when the students can't be counted", async ({ page }) => {
        await open(page, { errors: { students: { select: BROKEN } } });

        await expect(classList(page)).toHaveText([/TG1\s+0\s+students/, /TG2\s+0\s+students/]);
        expect(await said(page)).toContain(BROKEN.message);
    });
});

test.describe("a Class", () => {
    test("shows its Roster by register number, without removed students", async ({ page }) => {
        const errors = await open(page);
        await openClass(page);

        await expect(roster(page)).toHaveText([/1\s+Ali/, /2\s+Bea/, /3\s+Abe/]);
        await expect(page.locator("#teacherClassCount")).toHaveText("3 students");
        expect(errors).toEqual([]);
    });

    test("says why when its Roster can't be loaded", async ({ page }) => {
        await open(page);
        await fail(page, { students: { select: BROKEN } });
        await openClass(page);

        await expect.poll(() => said(page)).toEqual([BROKEN.message]);
    });

    test("can be created, and opens", async ({ page }) => {
        await open(page);
        await reply(page, { typed: " TG3 " });
        await page.click("#createClassButton");

        await expect(page.locator("#teacherClassHeading")).toHaveText("TG3");
        await expect(classList(page)).toHaveCount(3);
        expect((await rows(page, "classes")).find(item => item.class_name === "TG3"))
            .toMatchObject({ teacher_id: "teacher-1", active: true });
    });

    test("says why when it can't be created", async ({ page }) => {
        await open(page, { errors: { classes: { insert: BROKEN } } });
        await reply(page, { typed: "TG3" });
        await page.click("#createClassButton");

        await expect.poll(() => said(page)).toContain(BROKEN.message);
        await expect(classList(page)).toHaveCount(2);
    });

    test("can be renamed", async ({ page }) => {
        await openWithClass(page);
        await page.fill("#teacherClassName", " TG9 ");
        await page.click("#saveClassNameButton");

        await expect(page.locator("#teacherClassHeading")).toHaveText("TG9");
        await expect(classList(page)).toHaveText([/TG2/, /TG9/]);
        expect(await row(page, "classes", "class-2")).toMatchObject({ class_name: "TG2" });
    });

    for (const [error, message] of [
        [{ code: "23505", message: "duplicate key" }, "You already have a Class called TG2. Choose a different name. Other Teachers' Classes don't affect this."],
        [BROKEN, BROKEN.message]
    ]) {
        test(`keeps its name when renaming fails: ${message}`, async ({ page }) => {
            await openWithClass(page);
            await fail(page, { classes: { update: error } });
            await page.fill("#teacherClassName", "TG2");
            await page.click("#saveClassNameButton");

            await expect.poll(() => said(page)).toEqual([message]);
            await expect(page.locator("#teacherClassHeading")).toHaveText("TG1");
        });
    }

    test("says whose name it is when a shared Class can't be renamed", async ({ page }) => {
        await openWithClass(page);
        await page.evaluate(() => { selectedTeacherClass.teacher_id = "teacher-2"; });
        await fail(page, { classes: { update: { code: "23505", message: "duplicate key" } } });
        await page.fill("#teacherClassName", "TG2");
        await page.click("#saveClassNameButton");

        await expect.poll(() => said(page))
            .toEqual(["The Teacher who created this Class already has another one called TG2. Choose a different name."]);
    });

    test("can be archived with its school year, keeping its students", async ({ page }) => {
        await openWithClass(page);
        await reply(page, { typed: " 2026 " });
        await page.click("#archiveClassButton");

        await expect(classList(page)).toHaveText([/TG2/]);
        await expect(archivedList(page)).toHaveText(["TG1 (2026)", "OLD (2025)"]);
        await expect(page.locator("#classEditor")).toBeHidden();
        expect(await row(page, "classes", "class-1")).toMatchObject({ active: false, school_year: 2026 });
        expect(await row(page, "classes", "class-2")).toMatchObject({ active: true });
        expect(await rows(page, "students")).toHaveLength(7);
    });

    for (const [typed, why] of [[null, "the Teacher cancels"], ["last year", "that isn't a year"], ["", "no year is given"]]) {
        test(`isn't archived if ${why}`, async ({ page }) => {
            await openWithClass(page);
            await reply(page, { typed });
            await page.click("#archiveClassButton");

            await expect.poll(async () => (await said(page)).length).toBe(typed === null ? 1 : 2);
            await expect(page.locator("#classEditor")).toBeVisible();
            expect(await row(page, "classes", "class-1")).toMatchObject({ active: true });
        });
    }

    test("stays open when archiving fails", async ({ page }) => {
        await openWithClass(page);
        await fail(page, { classes: { update: BROKEN } });
        await reply(page, { typed: "2026" });
        await page.click("#archiveClassButton");

        await expect.poll(() => said(page)).toContain(BROKEN.message);
        await expect(page.locator("#classEditor")).toBeVisible();
    });
});

test("creating a Class whose name is taken says the clash is with your own", async ({ page }) => {
    await open(page, { errors: { classes: { insert: { code: "23505", message: "duplicate key" } } } });
    await reply(page, { typed: "TG1" });
    await page.click("#createClassButton");

    await expect.poll(() => said(page))
        .toContain("You already have a Class called TG1. Choose a different name. Other Teachers' Classes don't affect this.");
    await expect(classList(page)).toHaveCount(2);
});

test("a new school year: archive TG1, then create a new, empty TG1", async ({ page }) => {
    const errors = await openWithClass(page);
    await reply(page, { typed: "2026" });
    await page.click("#archiveClassButton");
    await expect(archivedList(page)).toHaveCount(2);

    await reply(page, { typed: "TG1" });
    await page.click("#createClassButton");

    await expect(page.locator("#teacherClassHeading")).toHaveText("TG1");
    await expect(page.locator("#teacherClassCount")).toHaveText("0 students");
    await expect(classList(page)).toHaveText([/TG1\s+0\s+students/, /TG2/]);

    // Last year's Class is as it was.
    await archivedList(page).filter({ hasText: "TG1 (2026)" }).click();
    await expect(archivedRoster(page)).toHaveText([/1\s*Ali/, /2\s*Bea/, /3\s*Abe/]);
    expect(errors).toEqual([]);
});

const archivedRoster = page => page.locator("#archivedClassRoster .class-roster-row");

test.describe("an archived Class", () => {
    async function openOld(page, arg) {
        const errors = await open(page, arg);
        await archivedList(page).filter({ hasText: "OLD (2025)" }).click();
        await expect(page.locator("#archivedClassHeading")).toHaveText("OLD (2025)");
        return errors;
    }

    test("opens with its Roster, and nothing that can change it", async ({ page }) => {
        await open(page);
        await openClass(page);
        await archivedList(page).click();

        await expect(archivedRoster(page)).toHaveText([/1\s*Eli/]);
        await expect(page.locator("#archivedClassCount")).toHaveText("1 student");
        await expect(page.locator("#classEditor")).toBeHidden();
        await expect(page.locator("#archivedClassViewer").locator("input, .roster-remove")).toHaveCount(0);
        await expect(page.locator("#archivedClassViewer").getByRole("button"))
            .toHaveText(["Download summary", "Restore Class"]);
        await expect(page.locator("#teacherClassesList .active")).toHaveCount(0);

        await openClass(page);
        await expect(page.locator("#archivedClassViewer")).toBeHidden();
        await expect(page.locator("#archivedClassesList .active")).toHaveCount(0);
    });

    test("without a school year shows just its name", async ({ page }) => {
        await open(page);
        await page.evaluate(async () => {
            delete window.fakeSupabase.tables.classes.find(item => item.id === "class-old").school_year;
            await loadTeacherClasses();
        });

        await expect(archivedList(page)).toHaveText(["OLD"]);
    });

    test("isn't listed when there are none", async ({ page }) => {
        await open(page);
        await page.evaluate(async () => {
            window.fakeSupabase.tables.classes.pop();
            await loadTeacherClasses();
        });

        await expect(page.locator("#archivedClasses")).toBeHidden();
    });

    test("can be restored", async ({ page }) => {
        const errors = await openOld(page);
        await page.click("#restoreClassButton");

        await expect(page.locator("#teacherClassHeading")).toHaveText("OLD");
        await expect(page.locator("#archivedClassViewer")).toBeHidden();
        await expect(page.locator("#archivedClasses")).toBeHidden();
        await expect(classList(page)).toHaveCount(3);
        expect(await row(page, "classes", "class-old")).toMatchObject({ active: true, school_year: null });
        expect(errors).toEqual([]);
    });

    test("stays archived if the Teacher cancels", async ({ page }) => {
        await openOld(page);
        await reply(page, { answer: false });
        await page.click("#restoreClassButton");

        await expect.poll(async () => (await said(page)).length).toBe(1);
        expect(await row(page, "classes", "class-old")).toMatchObject({ active: false });
    });

    for (const [error, message] of [
        [{ code: "23505", message: "duplicate key" }, "You already have an active Class called OLD. Rename or archive that one first, then restore this one."],
        [BROKEN, BROKEN.message]
    ]) {
        test(`stays archived if restoring fails: ${message}`, async ({ page }) => {
            await openOld(page);
            await fail(page, { classes: { update: error } });
            await page.click("#restoreClassButton");

            await expect.poll(() => said(page)).toContain(message);
            await expect(page.locator("#archivedClassViewer")).toBeVisible();
            await expect(page.locator("#restoreClassButton")).toBeEnabled();
        });
    }
});

test.describe("the year-end summary", () => {
    async function withWork(page, open) {
        await page.evaluate(() => {
            Object.assign(window.fakeSupabase.tables, {
                tasks: [
                    { id: "task-2", title: "Hazards", created_at: "2026-05-01" },
                    { id: "task-1", title: "School map", created_at: "2026-03-01" },
                    { id: "task-9", title: "Another Class's Task", created_at: "2026-02-01" }
                ],
                task_classes: [
                    { task_id: "task-1", class_id: "class-1" },
                    { task_id: "task-2", class_id: "class-1" },
                    { task_id: "task-1", class_id: "class-old" }
                ],
                submissions: [
                    { id: "map-1", task_id: "task-1", class_id: "class-1", group_name: "Ali, Bea", status: "submitted", submitted_at: "2026-03-04T04:00:00Z", submission_number: 1 }
                ],
                submission_members: [
                    { submission_id: "map-1", student_id: "ali" },
                    { submission_id: "map-1", student_id: "bea" }
                ],
                submission_reviews: [
                    { submission_id: "map-1", verdict: "approved", teacher_feedback: "Well done", updated_at: "2026-03-05T04:00:00Z" }
                ]
            });
        });
        await open();
    }

    async function download(page, button) {
        const [file] = await Promise.all([page.waitForEvent("download"), page.click(button)]);
        const [headings, ...rows] = JSON.parse(require("node:fs").readFileSync(await file.path(), "utf8"));
        return { name: file.suggestedFilename(), headings, rows };
    }

    test("lists every student, Task and map", async ({ page }) => {
        const errors = await openWithClass(page);
        await withWork(page, async () => {});
        const { name, headings, rows } = await download(page, "#downloadClassSummaryButton");

        expect(name).toBe("TG1 summary.xlsx");
        expect(headings).toHaveLength(9);
        expect(rows).toHaveLength(6);
        expect(rows[0]).toEqual([1, "Ali", "School map", "Ali, Bea", "Original", "Approved", "2026-03-04", "2026-03-05", "Well done"]);
        expect(rows[1]).toEqual([1, "Ali", "Hazards", "", "", "No map", "", "", ""]);
        await expect(page.locator("#downloadClassSummaryButton")).toHaveText("Download summary");
        await expect(page.locator("#downloadClassSummaryButton")).toBeEnabled();
        expect(errors).toEqual([]);
    });

    test("works for an archived Class, with its year in the file name", async ({ page }) => {
        await open(page);
        await withWork(page, () => archivedList(page).click());
        const { name, rows } = await download(page, "#downloadArchivedSummaryButton");

        expect(name).toBe("OLD (2025) summary.xlsx");
        expect(rows).toEqual([[1, "Eli", "School map", "", "", "No map", "", "", ""]]);
    });

    test("downloads nothing if some of it can't be loaded", async ({ page }) => {
        await openWithClass(page);
        await withWork(page, async () => {});
        await page.evaluate(() => {
            window.fakeSupabase.errors.submission_reviews = { message: "The database is down" };
            window.saved = 0;
            saveFile = () => { window.saved += 1; };
        });
        await page.click("#downloadClassSummaryButton");

        await expect.poll(() => said(page))
            .toEqual(["The summary could not be made, so nothing was downloaded. The database is down"]);
        expect(await page.evaluate(() => window.saved)).toBe(0);
        await expect(page.locator("#downloadClassSummaryButton")).toBeEnabled();
    });

    test("says so when the Class has no Tasks", async ({ page }) => {
        await openWithClass(page);
        await page.click("#downloadClassSummaryButton");

        await expect.poll(() => said(page))
            .toEqual(["TG1 has no students with Tasks yet, so there is nothing to put in a summary."]);
    });

    // Supabase stops at 1,000 rows without saying so.
    test("reads every page of a long list, and asks for ids in parts", async ({ page }) => {
        await open(page);
        const result = await page.evaluate(async () => {
            const parts = [];
            const real = sb.from;
            const maps = Array.from({ length: 1250 }, (_, i) => ({ id: `map-${i}` }));
            sb.from = table => {
                let rows = table === "submissions" ? maps : [];
                const query = {
                    range: async (from, to) => ({ data: rows.slice(from, to + 1), error: null }),
                    in: (_, ids) => {
                        if (table === "submission_reviews") {
                            parts.push(ids.length);
                            rows = ids.map(id => ({ submission_id: id }));
                        }
                        return query;
                    },
                    then: resolve => resolve({ data: rows, error: null })
                };
                query.select = query.eq = query.order = () => query;
                return query;
            };
            try {
                const record = await database.loadClassRecord("class-1");
                return { projects: record.projects.length, reviews: record.reviews.length, largest: Math.max(...parts) };
            } finally {
                sb.from = real;
            }
        });

        expect(result).toEqual({ projects: 1250, reviews: 1250, largest: 100 });
    });
});

test.describe("deleting a Class", () => {
    const status = page => page.locator("#cloudStatus");

    test("deletes it with its Projects, once its name is typed", async ({ page }) => {
        await openWithClass(page);
        await reply(page, { typed: "TG1" });
        await page.click("#deleteClassButton");

        await expect(classList(page)).toHaveText([/TG2/]);
        await expect(page.locator("#classEditor")).toBeHidden();
        // Abe, Ali, Bea and Cam, who was removed but had drawn in a group.
        expect((await said(page))[0]).toContain("This deletes 4 students and 2 projects");
        expect((await rows(page, "submissions")).map(item => item.id)).toEqual(["map-dan"]);
        expect((await rows(page, "classes")).map(item => item.id)).toEqual(["class-2", "class-old"]);
    });

    test("deletes nothing if the name doesn't match", async ({ page }) => {
        await openWithClass(page);
        await reply(page, { typed: "TG2" });
        await page.click("#deleteClassButton");

        await expect.poll(() => said(page)).toContain("The name did not match, so nothing was deleted.");
        expect(await rows(page, "submissions")).toHaveLength(3);
        expect(await rows(page, "classes")).toHaveLength(3);
    });

    test("deletes nothing if its students can't be checked", async ({ page }) => {
        await openWithClass(page);
        await fail(page, { students: { select: BROKEN } });
        await reply(page, { typed: "TG1" });
        await page.click("#deleteClassButton");

        await expect.poll(() => said(page)).toEqual([BROKEN.message]);
        expect(await rows(page, "submissions")).toHaveLength(3);
        await expect(page.locator("#deleteClassButton")).toBeEnabled();
    });

    test("says why when it fails", async ({ page }) => {
        await openWithClass(page);
        await fail(page, { classes: { delete: BROKEN } });
        await reply(page, { typed: "TG1" });
        await page.click("#deleteClassButton");

        await expect.poll(() => said(page)).toContain(BROKEN.message);
        await expect(page.locator("#classEditor")).toBeVisible();
        await expect(page.locator("#deleteClassButton")).toHaveText("Delete Class");
    });

    test("says so when the database deleted nothing", async ({ page }) => {
        await openWithClass(page);
        // Someone else deleted it a moment ago.
        await page.evaluate(() => {
            window.fakeSupabase.tables.classes =
                window.fakeSupabase.tables.classes.filter(item => item.id !== "class-1");
        });
        await reply(page, { typed: "TG1" });
        await page.click("#deleteClassButton");

        await expect.poll(() => said(page))
            .toContain("This class could not be deleted. You may no longer have access to it.");
    });
});

test.describe("adding a student", () => {
    const added = async (page, name) =>
        (await rows(page, "students")).find(item => item.student_name === name);

    test("gives them the next register number", async ({ page }) => {
        const errors = await openWithClass(page);
        await addStudent(page, "  Eve   Tan ");

        await expect(roster(page)).toHaveText([/1\s+Ali/, /2\s+Bea/, /4\s+Eve Tan/, /Abe/]);
        await expect(page.locator("#newStudentName")).toHaveValue("");
        expect(await added(page, "Eve Tan")).toMatchObject({ class_id: "class-1", register_no: 4, active: true });
        expect(errors).toEqual([]);
    });

    test("uses the register number typed before the name", async ({ page }) => {
        await openWithClass(page);
        await addStudent(page, "12. Eve");

        await expect(roster(page)).toHaveCount(4);
        expect(await added(page, "Eve")).toMatchObject({ register_no: 12 });
    });

    test("refuses a register number that is in use", async ({ page }) => {
        await openWithClass(page);
        await addStudent(page, "2 Eve");

        await expect.poll(() => said(page)).toEqual(["Register number 2 already belongs to Bea."]);
        expect(await added(page, "Eve")).toBeUndefined();
    });

    test("can take the register number of a removed student", async ({ page }) => {
        await openWithClass(page);
        await addStudent(page, "3 Eve");

        await expect(roster(page)).toHaveCount(4);
        expect((await said(page))[0]).toContain("Register number 3 belonged to Cam");
        expect(await added(page, "Eve")).toMatchObject({ register_no: 3 });
        expect(await row(page, "students", "cam")).toMatchObject({ register_no: null, active: false });
        expect(await row(page, "students", "ali")).toMatchObject({ register_no: 1 });
    });

    test("leaves a removed student's number alone if the Teacher cancels", async ({ page }) => {
        await openWithClass(page);
        await reply(page, { answer: false });
        await addStudent(page, "3 Eve");

        await expect.poll(async () => (await said(page)).length).toBe(1);
        expect(await added(page, "Eve")).toBeUndefined();
        expect(await row(page, "students", "cam")).toMatchObject({ register_no: 3 });
    });

    test("brings back a removed student with the same name", async ({ page }) => {
        await openWithClass(page);
        await addStudent(page, "Cam");

        await expect(roster(page)).toHaveText([/1\s+Ali/, /2\s+Bea/, /3\s+Cam/, /Abe/]);
        expect(await rows(page, "students")).toHaveLength(7);
    });

    test("says so if they are already in the Class", async ({ page }) => {
        await openWithClass(page);
        await addStudent(page, "Ali");

        await expect.poll(() => said(page)).toEqual(["That student is already in this class."]);
        expect(await rows(page, "students")).toHaveLength(7);
    });

    test("ignores a student with that name in another Class", async ({ page }) => {
        await openWithClass(page);
        await addStudent(page, "Dan");

        await expect(roster(page)).toHaveCount(4);
        expect(await rows(page, "students")).toHaveLength(8);
    });

    for (const [when, op, name] of [
        ["looking for them", "select", "Eve"],
        ["adding them", "insert", "Eve"],
        ["bringing them back", "update", "Cam"],
        ["freeing the register number", "update", "3 Eve"]
    ]) {
        test(`says why when ${when} fails`, async ({ page }) => {
            await openWithClass(page);
            await fail(page, { students: { [op]: BROKEN } });
            await addStudent(page, name);

            await expect.poll(() => said(page)).toContain(BROKEN.message);
            await expect(page.locator("#newStudentName")).toHaveValue(name);
            await expect(roster(page)).toHaveCount(3);
            expect(await rows(page, "students")).toHaveLength(7);
        });
    }
});

test.describe("removing a student", () => {
    const removeAli = page =>
        roster(page).filter({ hasText: "Ali" }).getByRole("button", { name: "Remove" }).click();

    test("takes them off the Roster and keeps their record", async ({ page }) => {
        await openWithClass(page);
        await removeAli(page);

        await expect(roster(page)).toHaveText([/2\s+Bea/, /Abe/]);
        expect(await row(page, "students", "ali")).toMatchObject({ active: false });
        expect(await row(page, "students", "bea")).toMatchObject({ active: true });
    });

    test("does nothing if the Teacher cancels", async ({ page }) => {
        await openWithClass(page);
        await reply(page, { answer: false });
        await removeAli(page);

        await expect.poll(async () => (await said(page)).length).toBe(1);
        expect(await row(page, "students", "ali")).toMatchObject({ active: true });
    });

    test("says why when it fails", async ({ page }) => {
        await openWithClass(page);
        await fail(page, { students: { update: BROKEN } });
        await removeAli(page);

        await expect.poll(() => said(page)).toContain(BROKEN.message);
        await expect(roster(page)).toHaveCount(3);
    });
});

test.describe("uploading a class list", () => {
    const importButton = page => page.locator("#importClassListButton");

    test("adds new students, brings back removed ones and skips the rest", async ({ page }) => {
        const errors = await openWithClass(page);
        await chooseFile(page, "Eve", "ali", "Cam", "Fay");
        await expect(page.locator("#classImportPreview")).toContainText("4\nnames found");
        await importButton(page).click();

        await expect(roster(page)).toHaveText([
            /1\s+Ali/, /2\s+Bea/, /3\s+Cam/, /4\s+Eve/, /5\s+Fay/, /Abe/
        ]);
        expect(await rows(page, "students")).toHaveLength(9);
        await expect(page.locator("#classImportPreview")).toBeHidden();
        expect(errors).toEqual([]);
    });

    test("makes no change when everyone is already there", async ({ page }) => {
        await openWithClass(page);
        await chooseFile(page, "Ali", "Bea");
        await importButton(page).click();

        await expect(importButton(page)).toHaveText("✓ Imported");
        const changes = await page.evaluate(() => window.fakeSupabase.calls
            .filter(call => call.table === "students" && call.op !== "select"));
        expect(changes).toEqual([]);
    });

    for (const [when, op, name] of [
        ["reading the Class", "select", "Eve"],
        ["adding students", "insert", "Eve"],
        ["bringing students back", "update", "Cam"]
    ]) {
        test(`says why when ${when} fails, and can be tried again`, async ({ page }) => {
            await openWithClass(page);
            await chooseFile(page, name);
            await expect(importButton(page)).toBeEnabled();
            await fail(page, { students: { [op]: BROKEN } });
            await importButton(page).click();

            await expect.poll(() => said(page)).toEqual([BROKEN.message]);
            await expect(importButton(page)).toHaveText("Import Students");
            await fail(page, {});
            await importButton(page).click();
            await expect(roster(page)).toHaveCount(4);
        });
    }
});
