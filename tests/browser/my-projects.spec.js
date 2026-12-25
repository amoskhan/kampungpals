const { test, expect } = require("@playwright/test");
const { openApp, openProjectAsLearner, signInAsTeacher } = require("./app");

/*
Ali's maps: "first", which is Returned, its Revised Map "revised", which is
still being drawn, and "other", for another Task. window.world holds what the
tests change.
*/
function setUp() {
    const map = (id, code, title, status) => ({
        submission_id: id, task_id: `task-${code}`, task_code: code, task_title: title,
        instructions: "", reference_path: null, allowed_tools: {}, status,
        updated_at: "2026-11-20T00:00:00Z", submitted_at: null,
        map_data: { shapes: [], routes: [], hazards: [] },
        group_members: [{ student_name: "Ali" }, { student_name: "Bea" }]
    });
    const review = (text, annotations = []) => ({
        teacher_feedback: text, teacher_annotations: annotations, reviewed_at: "2026-11-20T01:00:00Z"
    });
    const world = window.world = {
        maps: {
            revised: map("revised", "MAP1", "School map", "draft"),
            first: map("first", "MAP1", "School map", "submitted"),
            other: map("other", "OTHR", "Park map", "draft")
        },
        reviews: {
            first: review("Add the gate.", [
                { type: "ink", points: [{ x: 10, y: 10 }, { x: 90, y: 90 }] },
                { type: "comment", id: "c1", x: 50, y: 50, text: "Gate here" }
            ])
        },
        revisions: {
            first: { submission_number: 1, parent_submission_id: null, correction_submission_id: "revised" },
            revised: { submission_number: 2, parent_submission_id: "first", correction_submission_id: null },
            other: { submission_number: 1, parent_submission_id: null, correction_submission_id: null }
        },
        verdict: "returned",
        lock: { acquired: true }
    };
    window.review = review;

    const byId = (table, rows = value => value ? [value] : []) =>
        ({ p_submission_id }) => rows(world[table][p_submission_id]);
    const both = (name, reply) => {
        window.fakeSupabase.rpc[`student_${name}`] = reply;
        window.fakeSupabase.rpc[`guest_${name}`] = reply;
    };

    both("load_project", byId("maps"));
    both("get_review", byId("reviews"));
    both("get_revision_info", byId("revisions"));
    both("project_history", () => Object.values(world.maps));
    both("get_task_by_code", ({ p_code }) => {
        const found = Object.values(world.maps).find(item => item.task_code === p_code);
        return found ? [{ task_id: found.task_id, title: found.task_title, task_code: p_code, existing_submission_id: found.submission_id }] : [];
    });
    both("save_project_locked", ({ p_submission_id, p_submit }) =>
        world.maps[p_submission_id].status = p_submit ? "submitted" : "draft");
    Object.assign(window.fakeSupabase.rpc, {
        review_verdict: () => world.verdict,
        claim_submission_edit_lock: () => [world.lock],
        renew_submission_edit_lock: () => true
    });

    window.said = [];
    window.answer = true;
    window.confirm = text => { window.said.push(text); return window.answer; };
}

const openMap = page => page.evaluate(() => currentSubmission?.id);
const cards = page => page.locator("#studentProjectsList .student-project-card");
const quickButton = page => page.locator("#taskIntro").getByRole("button", { name: "← My Projects" });
const banner = page => page.locator("#editLockTitle");

async function open(page, id, identity = "registered") {
    const errors = await openApp(page, setUp);
    await openProjectAsLearner(page, id, identity);
    return errors;
}

// Signs in without a map open, and types the Task Code.
async function openFolder(page, code = "MAP1", identity = "registered") {
    const errors = await openApp(page, setUp);
    await page.evaluate(async type => {
        currentIdentityType = type;
        if (type === "guest") {
            currentGuestProfile = { guest_id: "guest-1", guest_name: "Guest", class_name: "Guest" };
        } else {
            currentStudentProfile = { student_id: "student-1", student_name: "Ali", class_name: "TG1" };
        }
        startupModal.hidden = true;
        await returnToStudentProfile();
    }, identity);
    await page.fill("#studentTaskCode", code);
    await page.press("#studentTaskCode", "Enter");
    await expect(page.locator(".profile-history-card h2")).toBeVisible();
    return errors;
}

for (const identity of ["registered", "guest"]) {
    test(`the Task folder shows that Task's maps, first map first (${identity})`, async ({ page }) => {
        const errors = await openFolder(page, "MAP1", identity);

        await expect(cards(page)).toHaveCount(2);
        await expect(cards(page).nth(0)).toHaveText(/^\s*First Submission\s+Marked\s*$/);
        await expect(cards(page).nth(1)).toHaveText(/^\s*Correction\s+Not marked yet\s*$/);
        await expect(page.locator(".profile-history-card h2")).toHaveText("School map");
        await expect(page.locator(".profile-history-card .mini-label")).toHaveText("MY PROJECTS › CURRENT TASK");
        await expect(page.locator(".profile-start-card")).toBeHidden();
        await expect(page.getByText("Choose the submission you want to open.")).toBeVisible();
        expect(errors).toEqual([]);
    });
}

test("a map in the Task folder opens, and the quick button goes back there", async ({ page }) => {
    await openFolder(page);
    await cards(page).nth(1).click();
    await expect(page.locator("#studentWorkspace")).toBeVisible();
    await expect(quickButton(page)).toBeVisible();
    expect(await openMap(page)).toBe("revised");

    await quickButton(page).click();
    await expect(cards(page)).toHaveCount(2);
    await expect(page.locator("#studentWorkspace")).toBeHidden();
    await expect(page.locator("#studentTaskCode")).toBeHidden();
    expect(await page.evaluate(() => window.fakeSupabase.calls.filter(call => /save_project/.test(call.rpc || "")).length)).toBe(1);
});

test("with no Task folder open, only the Task Code box shows", async ({ page }) => {
    await openFolder(page);
    await page.getByRole("button", { name: "Switch Task" }).click();

    await expect(page.locator(".profile-start-card")).toBeVisible();
    await expect(page.locator(".profile-history-card")).toBeHidden();
    await expect(cards(page)).toHaveCount(0);

    // Loading My Projects again doesn't bring the maps back.
    await page.evaluate(() => loadStudentProjectHistory());
    await expect(cards(page)).toHaveCount(0);
});

test("a Task folder with no maps in it says so", async ({ page }) => {
    await openFolder(page);
    await page.evaluate(() => {
        delete window.world.maps.first;
        delete window.world.maps.revised;
        return loadStudentProjectHistory();
    });
    await expect(page.locator("#studentProjectsList")).toHaveText("No maps for this Task yet.");
});

test("the next student doesn't see the last one's Task folder, even if My Projects fails to load", async ({ page }) => {
    await openFolder(page);
    await page.evaluate(() => switchStudentButton.click());
    await expect(page.locator("#startupModal")).toBeVisible();
    await page.evaluate(async () => {
        currentIdentityType = "registered";
        currentStudentProfile = { student_id: "student-2", student_name: "Bea", class_name: "TG1" };
        window.fakeSupabase.errors.student_project_history = { message: "down" };
        await returnToStudentProfile();
    });
    await expect(page.locator(".profile-history-card")).toBeHidden();
    await expect(page.locator(".profile-start-card")).not.toHaveAttribute("hidden", "");
});

test("leaving a map opened without a Task folder shows the Task Code box", async ({ page }) => {
    await open(page, "other");
    await page.evaluate(() => returnToStudentProfile());
    await expect(page.locator(".profile-start-card")).toBeVisible();
    await expect(page.locator(".profile-history-card")).toBeHidden();
});

test("a new Review shows in the Task folder and is pointed out", async ({ page }) => {
    await openFolder(page);
    await page.evaluate(async () => {
        window.world.reviews.revised = window.review("Much better.");
        await checkForProjectUpdates();
    });
    await expect(cards(page).nth(1)).toHaveText(/Correction\s+Marked/);
    await expect(cards(page).nth(1)).toHaveClass(/student-project-card-updated/);
    await expect(cards(page).nth(0)).not.toHaveClass(/student-project-card-updated/);
    await expect(page.locator("#studentProjectsNotice")).toHaveText("New feedback on School map.");
});

test("the Task folder still shows its maps when it can't tell which is the Revised Map", async ({ page }) => {
    await openApp(page, () => {});
    await page.evaluate(`(${setUp})()`);
    await page.evaluate(async () => {
        window.fakeSupabase.errors.student_get_revision_info = { message: "down" };
        currentIdentityType = "registered";
        currentStudentProfile = { student_id: "student-1", student_name: "Ali", class_name: "TG1" };
        startupModal.hidden = true;
        await returnToStudentProfile();
    });
    await page.fill("#studentTaskCode", "MAP1");
    await page.press("#studentTaskCode", "Enter");
    await expect(cards(page)).toHaveCount(2);
});

for (const identity of ["registered", "guest"]) {
    test(`says which map is open, and what the hand-in button does (${identity})`, async ({ page }) => {
        await open(page, "first", identity);
        await expect(page.locator("#taskMembers")).toHaveText(/^Submission 1 · /);
        await expect(page.locator("#submitButton")).toHaveText("Submit to teacher");

        await page.evaluate(() => loadStudentProject("revised"));
        await expect(page.locator("#taskMembers")).toHaveText(/^Submission 2 · Corrections · (?!.*Submission)/);
        await expect(page.locator("#submitButton")).toHaveText("Submit Corrected Work");

        // Loading it again doesn't add the words twice, and shows who is in it now.
        await page.evaluate(() => {
            window.world.maps.revised.group_members.push({ student_name: "Cam" });
            return loadStudentProject("revised");
        });
        await expect(page.locator("#taskMembers")).toHaveText(
            identity === "guest"
                ? /^Submission 2 · Corrections · (?!.*Submission)/
                : /^Submission 2 · Corrections · Group: Ali · Bea · Cam$/
        );
    });
}

test("the banner says a handed-in map is with the teacher", async ({ page }) => {
    await openApp(page, setUp);
    await page.evaluate(() => { window.world.reviews = {}; });
    await openProjectAsLearner(page, "first");
    await expect(page.locator("#editLockLabel")).toHaveText("HANDED IN");
    await expect(banner(page)).toHaveText("Handed in — waiting for your teacher.");
});

test("the banner on a Marked map says so", async ({ page }) => {
    await open(page, "first");
    await expect(page.locator("#editLockLabel")).toHaveText("MARKED");
    await expect(banner(page)).toHaveText("Your teacher has marked this map.");
});

test("the banner on a handed-in Revised Map points to the earlier feedback", async ({ page }) => {
    await openApp(page, setUp);
    await page.evaluate(() => { window.world.maps.revised.status = "submitted"; });
    await openProjectAsLearner(page, "revised");
    await expect(page.locator("#editLockLabel")).toHaveText("SUBMISSION 2");
    await expect(banner(page)).toHaveText("Corrected work handed in — waiting for your teacher.");

    // Redrawing the banner keeps the words.
    await page.evaluate(() => applyStudentEditLockUI());
    await expect(banner(page)).toHaveText("Corrected work handed in — waiting for your teacher.");
});

test("the banner on a Marked Revised Map says so", async ({ page }) => {
    await openApp(page, setUp);
    await page.evaluate(() => {
        window.world.maps.revised.status = "submitted";
        window.world.reviews.revised = window.review("Much better.");
    });
    await openProjectAsLearner(page, "revised");
    await expect(banner(page)).toHaveText("Your teacher has marked Submission 2.");
});

for (const [id, question] of [
    ["revised", "Submit your corrected work to your teacher?\n\nYou won't be able to change Submission 2 afterwards."],
    ["other", "Hand in your map to your teacher?\n\nYou won't be able to change it afterwards."]
]) {
    test(`handing in asks once, and only hands in after yes: ${id}`, async ({ page }) => {
        await open(page, id);
        await expect(quickButton(page)).toBeVisible();
        const press = async answer => {
            await page.evaluate(value => { window.answer = value; window.said = []; }, answer);
            await page.evaluate(() => submitButton.click());
            expect(await page.evaluate(() => window.said)).toEqual([question]);
        };

        await press(false);
        expect(await page.evaluate(name => window.world.maps[name].status, id)).toBe("draft");
        await press(true);
        await expect.poll(() => page.evaluate(name => window.world.maps[name].status, id)).toBe("submitted");
    });
}

test("the quick button isn't there for a Teacher", async ({ page }) => {
    await open(page, "other");
    await expect(quickButton(page)).toBeVisible();
    await page.evaluate(() => {
        window.fakeSupabase.tables.submissions = [{
            id: "map-1", task_id: "task-1", status: "submitted", student_name: "Ali", class_name: "TG1",
            map_data: { shapes: [], routes: [], hazards: [] }
        }];
    });
    await signInAsTeacher(page);
    await page.evaluate(async () => {
        selectedTeacherTask = { id: "task-1", title: "School map", allowed_tools: {} };
        await openSubmissionReview("map-1");
    });
    expect(await page.evaluate(() =>
        [...document.querySelectorAll("#taskIntro button")].find(item => item.textContent === "← My Projects").hidden
    )).toBe(true);
});

test("a map that can't be opened leaves the student on My Projects", async ({ page }) => {
    await openFolder(page);
    await page.evaluate(() => { window.fakeSupabase.errors.student_load_project = { message: "down" }; });
    await cards(page).nth(0).click();
    await expect(cards(page)).toHaveCount(2);
    await expect(page.locator("#studentWorkspace")).toBeHidden();
});

/* ---------- The student's Review ---------- */

const panel = page => page.locator("#studentReviewPanel");
const marksButton = page => page.locator("#toggleStudentMarkedWorkButton");
const marks = page => page.locator("#annotationLayer > *");
const comments = page => page.locator("#studentReviewPanel ol li");

test.describe("a student's Review", () => {
    test("shows the feedback, comments and markings of a Returned map", async ({ page }) => {
        const errors = await open(page, "first");

        await expect(page.locator("#studentReviewVerdict")).toContainText("Returned: your teacher would like changes.");
        await expect(page.locator("#studentReviewVerdict")).toBeVisible();
        await expect(page.locator("#studentTeacherFeedbackText")).toHaveText("Add the gate.");
        await expect(comments(page)).toHaveText(["Gate here"]);
        await expect(marks(page)).toHaveCount(2);
        await expect(panel(page).locator("h2")).toHaveText("Marked work");
        await expect(page.getByRole("button", { name: "Open Corrections" })).toBeVisible();
        expect(errors).toEqual([]);
    });

    test("doesn't offer a Revised Map when Approved", async ({ page }) => {
        await openApp(page, setUp);
        await page.evaluate(() => {
            window.world.verdict = "approved";
            window.world.revisions.first.correction_submission_id = null;
        });
        await openProjectAsLearner(page, "first");
        await expect(page.locator("#studentReviewVerdict")).toContainText("Approved");
        await expect(comments(page)).toHaveText(["Gate here"]);
        await expect(panel(page).getByRole("button", { name: /Corrections/ })).toHaveCount(0);
    });

    test("can hide and show the map markings", async ({ page }) => {
        await open(page, "first");
        await expect(marksButton(page)).toHaveText("Hide map markings");
        await marksButton(page).click();
        await expect(marks(page)).toHaveCount(0);
        await expect(marksButton(page)).toHaveText("Show map markings");
        await marksButton(page).click();
        await expect(marks(page)).toHaveCount(2);
        await expect(marksButton(page)).toHaveText("Hide map markings");
    });

    test("arrives while the map is open", async ({ page }) => {
        await openApp(page, setUp);
        await page.evaluate(() => {
            window.world.saved = window.world.reviews.first;
            window.world.reviews = {};
        });
        await openProjectAsLearner(page, "first");
        await expect(panel(page)).toBeHidden();

        await page.evaluate(async () => {
            window.world.reviews.first = window.world.saved;
            await checkForReviewUpdate();
        });
        await expect(panel(page)).toBeVisible();
        await expect(comments(page)).toHaveText(["Gate here"]);
        await expect(page.getByRole("button", { name: "Open Corrections" })).toBeVisible();
        await expect(page.locator("#statusBar")).toHaveText("Teacher feedback updated.");
    });

    test("keeps the markings hidden when it is updated", async ({ page }) => {
        await open(page, "first");
        await marksButton(page).click();
        await page.evaluate(async () => {
            window.world.reviews.first = window.review("Add two gates.", window.world.reviews.first.teacher_annotations);
            await checkForReviewUpdate();
        });
        await expect(page.locator("#studentTeacherFeedbackText")).toHaveText("Add two gates.");
        await expect(marks(page)).toHaveCount(0);
        await expect(marksButton(page)).toHaveText("Show map markings");
    });

    test("goes away when the Teacher removes it", async ({ page }) => {
        await open(page, "first");
        await page.evaluate(async () => {
            window.world.reviews = {};
            await checkForReviewUpdate();
        });
        await expect(panel(page)).toBeHidden();
        await expect(comments(page)).toHaveCount(0);
        await expect(marks(page)).toHaveCount(0);
    });

    test("on a Revised Map shows the earlier feedback without its markings", async ({ page }) => {
        await open(page, "revised");

        await expect(panel(page).locator("h2")).toHaveText("Feedback for Submission 1");
        await expect(page.locator("#studentTeacherFeedbackText")).toHaveText("Add the gate.");
        await expect(comments(page)).toHaveText(["Gate here"]);
        await expect(marks(page)).toHaveCount(0);
        await expect(marksButton(page)).toBeHidden();
        await expect(panel(page)).toContainText("Use this feedback while editing Submission 2.");
        await expect(panel(page)).toContainText("Your teacher also added 1 red-pen marking.");

        await page.getByRole("button", { name: "View Marked Submission 1" }).click();
        await expect.poll(() => openMap(page)).toBe("first");
        await expect(marks(page)).toHaveCount(2);
        await expect(page.getByText("Use this feedback while editing")).toBeHidden();
        await expect(page.getByText("Your teacher also added")).toBeHidden();
    });

    test("on a Revised Map changes to its own when that arrives", async ({ page }) => {
        await open(page, "revised");
        await page.evaluate(async () => {
            window.world.reviews.revised = window.review("Much better.", [{ type: "ink", points: [{ x: 1, y: 1 }, { x: 9, y: 9 }] }]);
            await checkForReviewUpdate();
        });
        await expect(panel(page).locator("h2")).toHaveText("Marked corrected work");
        await expect(page.locator("#studentTeacherFeedbackText")).toHaveText("Much better.");
        await expect(comments(page)).toHaveCount(0);
        await expect(marks(page)).toHaveCount(1);
        await expect(marksButton(page)).toHaveText("Hide map markings");
        await expect(panel(page)).toContainText("This is your teacher's feedback on Submission 2");
        await expect(page.locator("#statusBar")).toHaveText("Your teacher has marked Submission 2 — Corrected Work.");
    });

    test("is cleared when a map without one is opened next", async ({ page }) => {
        await open(page, "first");
        await page.evaluate(() => loadStudentProject("other"));
        await expect(page.locator("#taskTitle")).toHaveText("Park map");
        await expect(panel(page)).toBeHidden();
        await expect(marks(page)).toHaveCount(0);
        await expect(comments(page)).toHaveCount(0);
    });

    test("leaves nothing behind while the next map loads", async ({ page }) => {
        await open(page, "revised");
        await expect(page.getByRole("button", { name: "View Marked Submission 1" })).toBeVisible();
        await page.evaluate(() => resetStudentReviewState());
        expect(await page.evaluate(() =>
            ["View Marked Submission 1", "Start Corrections", "Open Corrections"].filter(text =>
                [...studentReviewPanel.querySelectorAll("button")].some(item => item.textContent === text && !item.hidden))
        )).toEqual([]);
    });
});
