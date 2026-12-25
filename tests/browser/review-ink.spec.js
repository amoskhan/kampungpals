const { test, expect } = require("@playwright/test");
const { openApp, signInAsTeacher, drawLandmark } = require("./app");

// A Teacher marking map-1, which has one line of ink and one comment.
function setUp(arg) {
    window.fakeSupabase.tables.submissions = [{
        id: "map-1", task_id: "task-1", status: arg?.status || "submitted", student_name: "Ali", class_name: "TG1",
        submitted_at: null, updated_at: "2026-11-20T00:00:00Z",
        map_data: { shapes: [], routes: [], hazards: [] }
    }];
    window.fakeSupabase.tables.submission_reviews = arg?.status ? [] : [{
        submission_id: "map-1", verdict: "returned", teacher_feedback: "Look again.", updated_at: "2026-11-20T01:00:00Z",
        teacher_annotations: [
            { type: "ink", points: [{ x: 10, y: 10 }, { x: 90, y: 90 }] },
            { type: "comment", id: "c1", x: 200, y: 200, text: "Gate here" }
        ]
    }];
    window.answer = true;
    window.said = [];
    window.confirm = text => { window.said.push(text); return window.answer; };
    window.alert = text => { window.said.push(text); };
}

async function open(page, arg) {
    const errors = await openApp(page, setUp, arg);
    await signInAsTeacher(page);
    await page.evaluate(async () => {
        selectedTeacherTask = { id: "task-1", title: "School map", allowed_tools: {} };
        await openSubmissionReview("map-1");
    });
    return errors;
}

const toolbar = page => page.locator("#teacherReviewToolbar");
const pen = page => toolbar(page).getByRole("button", { name: "Pen" });
const commentTool = page => toolbar(page).getByRole("button", { name: "Place a point-specific comment" });
const clearInk = page => toolbar(page).getByRole("button", { name: /Clear/ });
const save = page => page.locator("#saveTeacherFeedbackButton");
const ink = page => page.locator("#annotationLayer polyline");
const pins = page => page.locator("#annotationLayer [data-review-comment-id]");
const editor = page => page.getByPlaceholder("Write a comment about this exact point...");
const status = page => page.locator("#statusBar");
const marks = page => page.evaluate(() => JSON.parse(JSON.stringify(annotations)));

async function spot(page, dx = 0, dy = 0) {
    const box = await page.locator("#drawingCanvas").boundingBox();
    return [box.x + box.width / 2 + dx, box.y + box.height / 2 + dy];
}

async function drawInk(page) {
    await page.mouse.move(...await spot(page));
    await page.mouse.down();
    await page.mouse.move(...await spot(page, 40, 20), { steps: 5 });
    await page.mouse.up();
}

test("shows the saved ink and comments", async ({ page }) => {
    const errors = await open(page);
    await expect(ink(page)).toHaveCount(1);
    await expect(ink(page)).toHaveClass("teacher-ink");
    await expect(pins(page)).toHaveCount(1);
    await expect(pins(page).locator("text")).toHaveText("1");
    await expect(pins(page).locator("title")).toHaveText("Gate here");
    await expect(toolbar(page).getByRole("button")).toHaveText([/Pen/, /Comment/, "Clear Ink", /Download/]);
    await expect(page.locator('label[for="teacherFeedbackText"]')).toHaveText("Overall feedback");
    expect(errors).toEqual([]);
});

test("the pen draws ink", async ({ page }) => {
    await open(page);
    await expect(pen(page)).toHaveClass(/active/);
    await drawInk(page);
    await expect(ink(page)).toHaveCount(2);
    const [, , line] = await marks(page);
    expect(line.type).toBe("ink");
    expect(line.points.length).toBeGreaterThan(2);
});

test("a click with the pen leaves no mark", async ({ page }) => {
    await open(page);
    await page.mouse.click(...await spot(page));
    expect(await marks(page)).toHaveLength(2);
});

test("pressing the pen again keeps it chosen", async ({ page }) => {
    await open(page);
    await pen(page).click();
    await expect(pen(page)).toHaveClass(/active/);
    await drawInk(page);
    await expect(ink(page)).toHaveCount(2);
});

test("a comment is added at the point pressed", async ({ page }) => {
    await open(page);
    await commentTool(page).click();
    await expect(commentTool(page)).toHaveClass(/active/);
    await expect(pen(page)).not.toHaveClass(/active/);
    await expect(status(page)).toHaveText("Click the exact point on the student's map where you want to comment.");

    await page.mouse.click(...await spot(page));
    await expect(editor(page)).toBeVisible();
    await page.getByRole("button", { name: "Save comment" }).click();
    await expect(editor(page)).toBeVisible();

    await editor(page).fill("  Add a crossing  ");
    await page.getByRole("button", { name: "Save comment" }).click();
    await expect(editor(page)).toBeHidden();
    await expect(pins(page)).toHaveCount(2);
    await expect(pins(page).nth(1).locator("text")).toHaveText("2");
    await expect(status(page)).toHaveText("Point comment added. Save the review when you are done.");
    const added = (await marks(page))[2];
    expect(added).toEqual({ type: "comment", id: expect.any(String), x: expect.any(Number), y: expect.any(Number), text: "Add a crossing" });
    await expect(ink(page)).toHaveCount(1);
});

test("a comment can be edited, with either tool", async ({ page }) => {
    await open(page);
    await pins(page).click();
    await expect(editor(page)).toHaveValue("Gate here");
    await editor(page).fill("Gate and path here");
    await page.getByRole("button", { name: "Save comment" }).click();
    expect((await marks(page))[1]).toEqual({ type: "comment", id: "c1", x: 200, y: 200, text: "Gate and path here" });
    await expect(pins(page)).toHaveCount(1);
});

test("a comment can be deleted, or left alone", async ({ page }) => {
    await open(page);
    await pins(page).click();
    await page.locator("[data-comment-close]").click();
    await expect(editor(page)).toBeHidden();
    await pins(page).click();
    await page.keyboard.press("Escape");
    await expect(editor(page)).toBeHidden();
    await expect(pins(page)).toHaveCount(1);

    await page.evaluate(() => {
        annotations.push({ type: "comment", id: "c2", x: 700, y: 400, text: "Keep me" });
        renderAnnotations();
    });
    await pins(page).first().click();
    await page.locator("[data-comment-delete]").click();
    await expect(pins(page).locator("title")).toHaveText(["Keep me"]);
    await expect(ink(page)).toHaveCount(1);
    await expect(status(page)).toHaveText("Point comment removed. Save the review to keep this change.");
});

test("Clear Ink keeps the comments, after asking once", async ({ page }) => {
    await open(page);
    await page.evaluate(() => { window.answer = false; });
    await clearInk(page).click();
    await expect(ink(page)).toHaveCount(1);
    await page.evaluate(() => { window.answer = true; });
    await clearInk(page).click();
    await expect(ink(page)).toHaveCount(0);
    await expect(pins(page)).toHaveCount(1);
    await expect(status(page)).toHaveText("Red ink cleared. Point comments were kept.");
    expect(await page.evaluate(() => window.said)).toEqual(
        Array(2).fill("Clear all red ink on this submission? Point comments will stay.")
    );
});

test("ink and comments are saved, and the button says so", async ({ page }) => {
    await open(page);
    await drawInk(page);
    await expect(save(page)).toHaveText("Save review");
    await save(page).click();
    await expect(save(page)).toHaveText("✓ Saved");
    await expect(status(page)).toHaveText(
        "Teacher review saved: red ink, point comments and overall feedback are up to date."
    );
    await expect(save(page)).toHaveText("Save review");
    await expect(save(page)).toBeEnabled();
    const saved = await page.evaluate(() => window.fakeSupabase.calls.findLast(call => call.op === "upsert").payload.teacher_annotations);
    expect(saved).toEqual(await marks(page));
    expect(saved.map(mark => mark.type)).toEqual(["ink", "comment", "ink"]);
});

test("the button goes back to normal when saving fails or is stopped", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
        window.fakeSupabase.errors.submission_reviews = op => op === "upsert" ? { message: "down" } : null;
    });
    await save(page).click();
    await expect.poll(() => page.evaluate(() => window.said.at(-1))).toBe("down");
    await expect(save(page)).toHaveText("Save review");

    await page.evaluate(() => {
        window.fakeSupabase.errors = {};
        window.fakeSupabase.tables.submission_reviews[0].updated_at = "2026-11-21T00:00:00Z";
        window.answer = false;
    });
    await save(page).click();
    await expect(status(page)).toHaveText("Not saved. Your ink and feedback are still on screen.");
    await expect(save(page)).toHaveText("Save review");
});

test("marking is off until the map is handed in", async ({ page }) => {
    await open(page, { status: "draft" });
    for (const button of [pen(page), commentTool(page), clearInk(page), save(page)]) {
        await expect(button).toBeDisabled();
    }
    await expect(page.locator("#teacherFeedbackText")).toBeDisabled();
    await expect(toolbar(page).getByRole("button", { name: /Download/ })).toHaveCount(0);
    await drawInk(page);
    expect(await marks(page)).toEqual([]);

    await page.click("#handInForThemButton");
    for (const button of [pen(page), commentTool(page), clearInk(page), save(page)]) {
        await expect(button).toBeEnabled();
    }
    await expect(toolbar(page).getByRole("button", { name: /Download/ })).toBeVisible();
    await drawInk(page);
    await expect(ink(page)).toHaveCount(1);
});

test("the next map starts with the pen and no comment open", async ({ page }) => {
    await open(page);
    await commentTool(page).click();
    await page.mouse.click(...await spot(page));
    await expect(editor(page)).toBeVisible();
    await page.click("#backToDashboardButton");
    await page.evaluate(() => openSubmissionReview("map-1"));
    await expect(editor(page)).toBeHidden();
    await expect(pen(page)).toHaveClass(/active/);
    await expect(commentTool(page)).not.toHaveClass(/active/);

    // The same when another map opens without going back first.
    await commentTool(page).click();
    await page.evaluate(() => openSubmissionReview("map-1"));
    await expect(pen(page)).toHaveClass(/active/);
});
