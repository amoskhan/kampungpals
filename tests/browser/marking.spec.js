const { test, expect } = require("@playwright/test");
const { openApp, signInAsTeacher } = require("./app");

/*
A Teacher with one Task, School map, and three maps for it: Ali's is handed in
with a Review, Bea's is handed in, Cam's is still being drawn.
arg is the calls that fail: "table op" to an error.
*/
function setUp(arg) {
    const fake = window.fakeSupabase;
    const map = (id, name, status, more) => ({
        id, student_name: name, status,
        task_id: "school", class_id: "class-1", class_name: "TG1", group_name: null,
        primary_student_id: `student-${id}`, submission_number: 1,
        updated_at: "2026-11-20T00:00:00Z",
        submitted_at: status === "submitted" ? "2026-11-20T00:00:00Z" : null,
        map_data: { shapes: [], routes: [], hazards: [{ id: 1, x: 100, y: 100, name: "Wet floor" }] },
        ...more
    });

    fake.tables.classes = [{ id: "class-1", teacher_id: "teacher-1", class_name: "TG1", active: true }];
    fake.tables.tasks = [
        { id: "school", title: "School map", task_code: "SCHL", teacher_id: "teacher-1", allowed_tools: {} },
        { id: "first", title: "First map", task_code: "FRST", teacher_id: "teacher-1", allowed_tools: {} }
    ];
    fake.tables.task_classes = [{ task_id: "school", class_id: "class-1" }];
    fake.tables.submissions = [
        map("ali", "Ali", "submitted", { copied_from_submission_id: "old" }),
        map("bea", "Bea", "submitted"),
        map("cam", "Cam", "draft"),
        map("old", "Ali", "submitted", { task_id: "first" })
    ];
    fake.tables.submission_members = ["ali", "bea", "cam"].map(id => ({
        submission_id: id, student_id: `student-${id}`, task_id: "school"
    }));
    fake.tables.submission_reviews = [
        { submission_id: "ali", verdict: "returned", teacher_feedback: "Add the gate.", teacher_annotations: [], updated_at: "2026-11-20T01:00:00Z" },
        { submission_id: "old", verdict: "approved", teacher_feedback: "Good start.", teacher_annotations: [], updated_at: "2026-11-19T01:00:00Z" }
    ];

    window.failing = arg || {};
    fake.errors = {};
    for (const name of ["submissions", "submission_reviews", "submission_members", "app_feedback"]) {
        fake.errors[name] = op => window.failing[`${name} ${op}`] || null;
    }
    fake.errors.upload = () => window.failing.upload || null;

    window.said = [];
    window.answer = true;
    window.alert = text => { window.said.push(text); };
    window.confirm = text => { window.said.push(text); return window.answer; };
}

const BROKEN = { message: "The database is down" };
const fail = (page, ...names) =>
    page.evaluate(([list, error]) => {
        window.failing = Object.fromEntries(list.map(name => [name, error]));
    }, [names, BROKEN]);
const said = page => page.evaluate(() => window.said);
const rows = (page, table) => page.evaluate(name => window.fakeSupabase.tables[name], table);
const row = async (page, id) => (await rows(page, "submissions")).find(item => item.id === id);
const written = (page, table, op) =>
    page.evaluate(([name, kind]) => window.fakeSupabase.calls
        .filter(call => call.table === name && call.op === kind)
        .map(({ payload, options }) => ({ payload, options })), [table, op]);
const mapRow = (page, name) => page.locator("#submissionList .submission-row").filter({ hasText: name });
const status = page => page.locator("#statusBar");

async function open(page, failing) {
    const errors = await openApp(page, setUp, failing);
    await signInAsTeacher(page);
    await page.locator("#teacherTasksList .teacher-task-item").filter({ hasText: "School map" }).click();
    await expect(page.locator("#submissionList")).not.toBeEmpty();
    return errors;
}

async function openReview(page, name) {
    await mapRow(page, name).getByRole("button", { name: "Review" }).click();
    await expect(page.locator("#reviewStudentName")).toHaveText(name);
}

test.describe("the list of maps for a Task", () => {
    test("shows each map, and which are handed in and Marked", async ({ page }) => {
        const errors = await open(page);

        await expect(page.locator("#submissionList .submission-row")).toHaveCount(3);
        await expect(mapRow(page, "Ali")).toContainText("Marked");
        await expect(mapRow(page, "Bea")).toContainText("submitted");
        await expect(mapRow(page, "Bea")).not.toContainText("Marked");
        await expect(mapRow(page, "Cam")).toContainText("draft");
        expect(errors).toEqual([]);
    });

    for (const call of ["submissions select", "submission_reviews select"]) {
        test(`says why when it can't be loaded: ${call}`, async ({ page }) => {
            await open(page, { [call]: BROKEN });
            await expect(page.locator("#submissionList")).toContainText("The database is down");
        });
    }

    test("a map can be deleted, with its Review and members", async ({ page }) => {
        await open(page);
        await mapRow(page, "Ali").getByRole("button", { name: "Delete" }).click();
        await expect(mapRow(page, "Ali")).toHaveCount(0);

        expect(await row(page, "ali")).toBeUndefined();
        expect((await rows(page, "submissions")).map(item => item.id)).toEqual(["bea", "cam", "old"]);
        expect((await rows(page, "submission_reviews")).map(item => item.submission_id)).toEqual(["old"]);
        expect((await rows(page, "submission_members")).map(item => item.submission_id)).toEqual(["bea", "cam"]);
    });

    for (const table of ["submission_reviews", "submission_members", "submissions"]) {
        test(`says why when a map can't be deleted: ${table}`, async ({ page }) => {
            await open(page);
            await fail(page, `${table} delete`);
            const button = mapRow(page, "Ali").getByRole("button", { name: "Delete" });
            await button.click();
            await expect.poll(async () => (await said(page)).at(-1)).toBe("The database is down");
            await expect(button).toBeEnabled();
            expect(await row(page, "ali")).toBeTruthy();
        });
    }
});

test.describe("opening a map to mark", () => {
    test("shows the map and its saved Review", async ({ page }) => {
        await open(page);
        await openReview(page, "Ali");

        await expect(page.locator("#teacherFeedbackText")).toHaveValue("Add the gate.");
        await expect(page.locator('input[name="reviewVerdict"][value="returned"]')).toBeChecked();
        expect(await page.evaluate(() => mapState.hazards.length)).toBe(1);
    });

    for (const call of ["submissions select", "submission_reviews select"]) {
        test(`says why when it fails: ${call}`, async ({ page }) => {
            await open(page);
            await fail(page, call);
            await mapRow(page, "Ali").getByRole("button", { name: "Review" }).click();
            await expect.poll(async () => (await said(page)).at(-1)).toBe("The database is down");
            await expect(page.locator("#teacherDashboard")).toBeVisible();
        });
    }

    test("shows the earlier map of a Follow-on Task", async ({ page }) => {
        await open(page);
        await openReview(page, "Ali");
        await page.getByRole("button", { name: "Show the earlier map" }).click();

        await expect(page.locator("#earlierMapModal")).toContainText("First map · view only");
        await expect(page.locator("#earlierMapFeedback")).toContainText("Good start.");
    });

    test("shows the earlier map without its Review when that can't be loaded", async ({ page }) => {
        await open(page);
        await openReview(page, "Ali");
        await fail(page, "submission_reviews select");
        await page.getByRole("button", { name: "Show the earlier map" }).click();
        await expect(page.locator("#earlierMapModal")).toContainText("First map · view only");
        await expect(page.locator("#earlierMapFeedback")).not.toContainText("Good start.");
    });
});

test.describe("a map still being drawn", () => {
    test("is followed as the student draws, until it is handed in", async ({ page }) => {
        await open(page);
        await openReview(page, "Cam");
        await expect(page.locator("#saveTeacherFeedbackButton")).toBeDisabled();

        await page.evaluate(async () => {
            Object.assign(window.fakeSupabase.tables.submissions.find(item => item.id === "cam"), {
                status: "submitted",
                updated_at: "2026-11-20T02:00:00Z",
                map_data: { shapes: [], routes: [], hazards: [] }
            });
            await refreshDraftForTeacher();
        });
        expect(await page.evaluate(() => mapState.hazards.length)).toBe(0);
        await expect(page.locator("#saveTeacherFeedbackButton")).toBeEnabled();
    });

    test("can be handed in by the Teacher", async ({ page }) => {
        await open(page);
        await openReview(page, "Cam");
        await page.click("#handInForThemButton");

        await expect(status(page)).toHaveText("Handed in. You can mark it now.");
        const saved = await row(page, "cam");
        expect(saved.status).toBe("submitted");
        expect(Date.parse(saved.submitted_at)).toBeGreaterThan(Date.parse("2026-11-21"));
        await expect(page.locator("#saveTeacherFeedbackButton")).toBeEnabled();
        expect((await row(page, "ali")).submitted_at).toBe("2026-11-20T00:00:00Z");
    });

    test("says why when it can't be handed in", async ({ page }) => {
        await open(page);
        await openReview(page, "Cam");
        await fail(page, "submissions update");
        await page.click("#handInForThemButton");
        await expect.poll(async () => (await said(page)).at(-1)).toBe("The database is down");
        await expect(page.locator("#handInForThemButton")).toBeEnabled();
    });
});

test.describe("saving a Review", () => {
    async function writeReview(page) {
        await open(page);
        await openReview(page, "Bea");
        await page.fill("#teacherFeedbackText", "Well done.");
        await page.check('input[name="reviewVerdict"][value="approved"]');
    }

    const saveButton = page => page.locator("#saveTeacherFeedbackButton");

    test("saves the feedback, ink and choice", async ({ page }) => {
        await writeReview(page);
        await saveButton(page).click();
        await expect(page.locator("#cloudStatus")).toHaveText("Feedback saved");

        const [{ payload, options }] = await written(page, "submission_reviews", "upsert");
        expect(payload).toEqual({
            submission_id: "bea", teacher_id: "teacher-1", teacher_annotations: [],
            teacher_feedback: "Well done.", verdict: "approved", updated_at: expect.any(String)
        });
        expect(options).toEqual({ onConflict: "submission_id" });
    });

    test("says why when it fails, and can be tried again", async ({ page }) => {
        await writeReview(page);
        await fail(page, "submission_reviews upsert");
        await saveButton(page).click();
        await expect.poll(async () => (await said(page)).at(-1)).toBe("The database is down");
        await expect(page.locator("#cloudStatus")).toHaveText("Feedback save failed");
        await expect(saveButton(page)).toBeEnabled();
    });

    const other = page => page.evaluate(() => {
        window.fakeSupabase.tables.submission_reviews.push({
            submission_id: "bea", teacher_feedback: "Mine", updated_at: "2026-11-20T03:00:00Z"
        });
    });

    test("asks first when another Teacher has saved one since", async ({ page }) => {
        await writeReview(page);
        await other(page);
        await page.evaluate(() => { window.answer = false; });
        await saveButton(page).click();

        await expect.poll(async () => (await said(page)).at(-1)).toContain("Another Teacher saved this Review at");
        expect(await written(page, "submission_reviews", "upsert")).toEqual([]);
        await expect(saveButton(page)).toBeEnabled();
    });

    test("asks first when it can't check for one", async ({ page }) => {
        await writeReview(page);
        await fail(page, "submission_reviews select");
        await saveButton(page).click();
        await expect(page.locator("#cloudStatus")).toHaveText("Feedback saved");
        expect((await said(page)).at(-1)).toContain("Could not check whether another Teacher changed this Review.");
    });
});

test.describe("the Gallery", () => {
    test("shows every map", async ({ page }) => {
        await open(page);
        await page.click("#openGalleryButton");
        await expect(page.locator("#galleryContent button")).toHaveCount(3);
    });

    for (const table of ["submission_members", "submissions"]) {
        test(`says so when it can't be loaded: ${table}`, async ({ page }) => {
            await open(page);
            await fail(page, `${table} select`);
            await page.click("#openGalleryButton");
            await expect(page.locator("#galleryContent")).toContainText(/could not|couldn.t|down/i);
        });
    }

    const download = page =>
        page.evaluate(async () => {
            const files = {};
            window.JSZip = class {
                file(name, body) { files[name] = body; }
                async generateAsync() { return new Blob(["zip"]); }
            };
            try {
                await downloadAllMaps("svg" in MAP_FORMATS ? "svg" : Object.keys(MAP_FORMATS)[0]);
            } catch (error) {
                return error.message;
            }
            return Object.keys(files).length;
        });

    test("downloads every handed-in map", async ({ page }) => {
        await open(page);
        expect(await download(page)).toBe(2);
    });

    for (const table of ["submission_members", "submissions"]) {
        test(`says why when the maps can't be downloaded: ${table}`, async ({ page }) => {
            await open(page);
            await fail(page, `${table} select`);
            expect(await download(page)).toBe("The database is down");
        });
    }
});

test.describe("App Feedback", () => {
    const image = {
        name: "screen.png",
        mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")
    };

    async function write(page) {
        await open(page);
        await page.click("#appFeedbackButton");
        await page.fill("#appFeedbackMessage", "Please add a ruler.");
        await page.setInputFiles("#appFeedbackFiles", image);
        await expect(page.locator("#appFeedbackPreviews img")).toHaveCount(1);
    }

    test("is sent with its screenshot and where it was written", async ({ page }) => {
        await write(page);
        await page.click("#sendAppFeedbackButton");
        await expect(page.locator("#appFeedbackSent")).toBeVisible();

        const [{ payload }] = await written(page, "app_feedback", "insert");
        expect(payload).toMatchObject({
            teacher_id: "teacher-1", teacher_email: "teacher@moe.edu.sg",
            message: "Please add a ruler.", task_id: "school", task_title: "School map",
            screenshot_paths: [`teacher-1/${payload.id}/1.png`]
        });
        expect(Object.keys(payload).sort()).toEqual([
            "id", "message", "page_url", "screen", "screenshot_paths", "task_id", "task_title",
            "teacher_email", "teacher_id", "teacher_name", "user_agent"
        ]);
        expect(await page.evaluate(() => window.fakeSupabase.calls.filter(call => call.storage).map(call => call.paths)))
            .toEqual(payload.screenshot_paths);
    });

    for (const call of ["upload", "app_feedback insert"]) {
        test(`says so when it can't be sent: ${call}`, async ({ page }) => {
            await write(page);
            await fail(page, call);
            await page.click("#sendAppFeedbackButton");
            await expect(page.locator("#appFeedbackError")).toHaveText(
                "Could not send your App Feedback. Please check your connection and try again."
            );
            await expect(page.locator("#appFeedbackMessage")).toHaveValue("Please add a ruler.");
            await expect(page.locator("#sendAppFeedbackButton")).toBeEnabled();
        });
    }
});
