const { test, expect } = require("@playwright/test");
const { openApp, openProjectAsLearner, drawLandmark } = require("./app");

// Longer than the pause before autosave.
const AUTOSAVE_WAIT = 1300;

function setUpProject() {
    const project = {
        submission_id: "project-1",
        task_id: "task-1",
        task_title: "School map",
        task_code: "MAP1",
        instructions: "Draw the school.",
        reference_path: null,
        allowed_tools: {
            move: true, shapes: true, freehand: true, path: true, road: true,
            colour: true, transform: true, layers: true, hazard: true, download: true
        },
        status: "draft",
        updated_at: "2026-11-21T00:00:00Z",
        submitted_at: null,
        map_data: { shapes: [], routes: [], hazards: [] },
        group_members: [{ student_name: "Ali" }]
    };

    const lock = () => [{ acquired: true }];

    const save = args => {
        project.status = args.p_submit ? "submitted" : "draft";
        return project.status;
    };

    Object.assign(window.fakeSupabase.rpc, {
        student_load_project: () => [project],
        guest_load_project: () => [project],
        student_get_review: () => null,
        student_get_revision_info: () => [
            { submission_number: 1, parent_submission_id: null, correction_submission_id: null }
        ],
        claim_submission_edit_lock: lock,
        renew_submission_edit_lock: lock,
        student_save_project_locked: save,
        guest_save_project_locked: save
    });
}

// Answers every "are you sure?" with yes.
const agreeToEverything = page =>
    page.evaluate(() => { window.confirm = () => true; });

const databaseCalls = page =>
    page.evaluate(() => window.fakeSupabase.calls);

const saves = async page =>
    (await databaseCalls(page)).filter(call => /_save_project_locked$/.test(call.rpc || ""));

const localBackup = page =>
    page.evaluate(() => localStorage.getItem(LOCAL_SAVE_KEY));

function recordDownloads(page) {
    const names = [];
    page.on("download", download => names.push(download.suggestedFilename()));
    return names;
}

async function startTutorial(page) {
    await page.click("#oe-tutorial-entry");
    await expect(page.locator("#taskTitle")).toHaveText("App Tutorial Practice Map");
    await page.evaluate(() => { window.fakeSupabase.calls.length = 0; });
}

async function pressInMoreMenu(page, button) {
    if (await page.locator(button).isHidden()) {
        await page.click("#moreMenuButton");
    }
    await page.click(button);
}

test("the App Tutorial buttons only explain what they would do", async ({ page }) => {
    const errors = await openApp(page, setUpProject);
    const downloads = recordDownloads(page);
    await agreeToEverything(page);
    await startTutorial(page);

    const toast = page.locator(".oe-tutorial-toast");

    for (const [button, message, status] of [
        [
            "#saveNowButton",
            "Save Now would save your latest work.",
            "Tutorial only — nothing was saved."
        ],
        [
            "#submitButton",
            "Submit would hand your map in to your teacher.",
            "Tutorial only — nothing was submitted."
        ],
        [
            "#downloadButton",
            "Download PNG would make an image copy.",
            "Tutorial only — no file was downloaded."
        ],
        [
            "#backToProfileButton",
            "My Projects would return to your task folder.",
            "Tutorial only — staying on the practice map."
        ],
        [
            "#clearButton",
            "Clear Entire Map would remove everything after confirmation.",
            "Tutorial only — your practice map was kept."
        ]
    ]) {
        await pressInMoreMenu(page, button);
        await expect(toast).toHaveText(message);
        await expect(page.locator("#statusBar")).toHaveText(status);
    }

    await page.waitForTimeout(AUTOSAVE_WAIT);
    expect(await databaseCalls(page)).toEqual([]);
    expect(await localBackup(page)).toBeNull();
    expect(downloads).toEqual([]);
    expect(errors).toEqual([]);
});

test("drawing in the App Tutorial is never saved", async ({ page }) => {
    const errors = await openApp(page, setUpProject);
    await startTutorial(page);

    expect(await drawLandmark(page)).toBe(1);
    await page.evaluate(() => scheduleSave());
    await page.waitForTimeout(AUTOSAVE_WAIT);

    expect(await databaseCalls(page)).toEqual([]);
    expect(await localBackup(page)).toBeNull();
    // Autosave stays quiet, so it doesn't interrupt the student.
    await expect(page.locator(".oe-tutorial-toast")).toBeEmpty();
    expect(errors).toEqual([]);
});

/*
The App Tutorial catches the buttons before the app sees them. This checks
that the app is safe without that, even with a real Project still open.
*/
for (const identity of ["registered", "guest"]) {
    test(`the App Tutorial can't save, hand in or download a real Project (${identity})`, async ({ page }) => {
        const errors = await openApp(page, setUpProject);
        const downloads = recordDownloads(page);
        await startTutorial(page);

        await page.evaluate(type => {
            currentIdentityType = type;
            currentStudentProfile = { student_id: "student-1", student_name: "Ali", class_name: "TG1" };
            currentGuestProfile = { guest_id: "guest-1", guest_name: "Guest", class_name: "TG1" };
            currentSubmission = { id: "project-1", status: "draft" };
        }, identity);

        const toast = page.locator(".oe-tutorial-toast");

        for (const [action, message] of [
            ["saveStudentMap", "Tutorial only — nothing was saved."],
            ["submitToTeacher", "Tutorial only — nothing was submitted."],
            ["downloadMapPNG", "Tutorial only — no file was downloaded."]
        ]) {
            await page.evaluate(name => new Function(`return ${name}();`)(), action);
            await expect(toast).toHaveText(message);
        }

        await page.evaluate(() => { saveLocalBackup(); scheduleSave(); });
        await page.waitForTimeout(AUTOSAVE_WAIT);

        expect(await databaseCalls(page)).toEqual([]);
        expect(await localBackup(page)).toBeNull();
        expect(downloads).toEqual([]);
        expect(errors).toEqual([]);
    });

    test(`saving, downloading and handing in work after leaving the App Tutorial (${identity})`, async ({ page }) => {
        const errors = await openApp(page, setUpProject);
        await agreeToEverything(page);
        await startTutorial(page);

        await Promise.all([
            page.waitForEvent("load"),
            page.click(".oe-tutorial-exit")
        ]);
        await agreeToEverything(page);
        await openProjectAsLearner(page, "project-1", identity);

        // Autosave, with its copy on this device.
        expect(await drawLandmark(page)).toBe(1);
        await page.evaluate(() => scheduleSave());
        expect(await localBackup(page)).toContain("task-1");
        await expect.poll(async () => (await saves(page)).length).toBe(1);

        // Clears the Landmark's naming window, which covers the menu.
        await openProjectAsLearner(page, "project-1", identity);
        await page.evaluate(() => { closeFlyouts(); objectModal.hidden = true; });

        await pressInMoreMenu(page, "#saveNowButton");
        await expect(page.locator("#statusBar")).toHaveText("✓ Saved to your project.");

        const download = page.waitForEvent("download");
        await pressInMoreMenu(page, "#downloadButton");
        expect((await download).suggestedFilename()).toMatch(/\.png$/);

        await pressInMoreMenu(page, "#submitButton");
        await expect(page.locator("#statusBar")).toHaveText("✓ Handed in. Your teacher can mark it now.");

        const sent = await saves(page);
        expect(sent.map(call => call.args.p_submit)).toEqual([false, false, true]);
        expect(new Set(sent.map(call => call.rpc))).toEqual(
            new Set([identity === "guest" ? "guest_save_project_locked" : "student_save_project_locked"])
        );
        expect(errors).toEqual([]);
    });
}
