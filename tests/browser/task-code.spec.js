const { test, expect } = require("@playwright/test");
const { openApp } = require("./app");

/*
Two Tasks: MAP1, with a map already started, and NEW1, with none. arg.user
is who is already signed in when the app opens.
*/
function setUp(arg) {
    const fake = window.fakeSupabase;
    const ali = { student_id: "student-1", student_name: "Ali", class_name: "TG1", class_id: "class-1", register_no: 1 };

    const project = (id, code, title) => ({
        submission_id: id,
        id,
        task_id: `task-${code}`,
        task_code: code,
        task_title: title,
        instructions: "",
        reference_path: null,
        allowed_tools: {},
        status: "draft",
        updated_at: "2026-11-21T00:00:00Z",
        submitted_at: null,
        map_data: { shapes: [], routes: [], hazards: [] },
        group_members: [{ student_name: "Ali" }]
    });

    const projects = {
        "map-1": project("map-1", "MAP1", "School map"),
        "map-new": project("map-new", "NEW1", "Park map")
    };

    const findTask = ({ p_code }) => ({
        MAP1: [{ task_id: "task-MAP1", title: "School map", task_code: "MAP1", existing_submission_id: "map-1" }],
        NEW1: [{ task_id: "task-NEW1", title: "Park map", task_code: "NEW1", existing_submission_id: null }]
    })[p_code] || [];

    const load = ({ p_submission_id }) => [projects[p_submission_id]];
    const history = () => [projects["map-1"]];
    const lock = () => [{ acquired: true }];

    fake.user = arg?.user || null;

    Object.assign(fake.rpc, {
        student_list_task_roster: args => findTask(args).length ? [ali] : [],
        student_select_profile: () => [ali],
        student_current_profile: () => [ali],
        student_list_roster: ({ p_class_id }) => p_class_id === "class-1"
            ? [
                { id: "student-1", student_name: "Ali", register_no: 1 },
                { id: "student-2", student_name: "Bea", register_no: 2 }
            ]
            : [],
        guest_create_profile: ({ p_guest_name }) => [{ guest_id: "guest-1", guest_name: p_guest_name, guest_code: "4821" }],
        student_get_task_by_code: findTask,
        guest_get_task_by_code: findTask,
        student_project_history: history,
        guest_project_history: history,
        student_load_project: load,
        guest_load_project: load,
        guest_start_project: () => "map-new",
        follow_on_start_info: () => [],
        student_get_revision_info: () => [
            { submission_number: 1, parent_submission_id: null, correction_submission_id: null }
        ],
        claim_submission_edit_lock: lock,
        renew_submission_edit_lock: lock
    });
}

const codeBox = page => page.locator("#studentTaskCode");
const codeButton = page => page.locator("#openStudentTaskButton");
const taskError = page => page.locator("#studentTaskError");

const lookups = page =>
    page.evaluate(() => window.fakeSupabase.calls
        .filter(call => /_get_task_by_code$/.test(call.rpc || ""))
        .map(call => call.args.p_code));

async function open(page, arg = {}) {
    const errors = await openApp(page, setUp, arg);
    await expect(page.locator("#startupModal")).toBeVisible();
    await page.waitForLoadState("networkidle");
    return errors;
}

async function signInAsAli(page, code = "MAP1") {
    await page.fill("#startupTaskCode", code);
    await page.click("#studentLoginButton");
    await page.selectOption("#startupStudentSelect", "student-1");
    await page.click("#studentLoginButton");
    await expect(page.locator("#studentProfilePage")).toBeVisible();
}

async function signInAsGuest(page) {
    await page.click("#openGuestButton");
    await page.fill("#guestNameInput", "Sam");
    await page.click("#createGuestButton");
    await expect(page.locator("#studentProfilePage")).toBeVisible();
}

// Leaves the open Task folder, so the Task Code box shows again.
async function closeTaskFolder(page) {
    await expect(page.locator("#studentProjectsList .student-project-card")).toHaveCount(1);
    await page.getByRole("button", { name: "Switch Task" }).click();
    await expect(codeBox(page)).toBeVisible();
    await expect(codeBox(page)).toHaveValue("");
    await expect(codeBox(page)).toBeFocused();
    await page.evaluate(() => { window.fakeSupabase.calls.length = 0; });
}

// The two ways to send the code.
const WAYS = {
    "the button": page => codeButton(page).click(),
    "Enter": page => codeBox(page).press("Enter")
};

test.describe("signing in with a Task Code", () => {
    test("the button says what it will do at each step", async ({ page }) => {
        await open(page);
        const button = page.locator("#studentLoginButton");
        await expect(button).toHaveText("Student Log In");
        await expect(page.locator("#startupTeacherLink")).toHaveText("Teacher Log In");

        await button.click();
        await expect(page.locator("#startupError")).toHaveText("Type the task code from your teacher.");
        await expect(button).toHaveText("Student Log In");

        await page.fill("#startupTaskCode", "NOPE");
        await button.click();
        await expect(page.locator("#startupError")).toContainText("No names found for this code.");
        await expect(button).toHaveText("Student Log In");

        await page.fill("#startupTaskCode", "map1");
        await page.press("#startupTaskCode", "Enter");
        await expect(page.locator("#startupStudentSelect")).toBeVisible();
        await expect(button).toHaveText("Continue");

        await page.click("#startupChangeCodeButton");
        await expect(button).toHaveText("Student Log In");
        await expect(page.locator("#startupTaskCode")).toBeEnabled();
        await expect(page.locator("#startupStudentSelect")).toBeHidden();
    });

    test("the button says it is checking while it waits", async ({ page }) => {
        await open(page);
        await page.evaluate(() => {
            const names = window.fakeSupabase.rpc.student_list_task_roster;
            const wait = new Promise(resolve => { window.answer = resolve; });
            const rpc = sb.rpc;
            sb.rpc = async (name, args) => {
                if (name === "student_list_task_roster") {
                    await wait;
                }
                return rpc(name, args);
            };
        });
        await page.fill("#startupTaskCode", "MAP1");
        await page.click("#studentLoginButton");
        await expect(page.locator("#studentLoginButton")).toHaveText("Checking…");
        await expect(page.locator("#studentLoginButton")).toBeDisabled();
        await page.evaluate(() => window.answer());
        await expect(page.locator("#studentLoginButton")).toHaveText("Continue");
    });

    test("the Teacher link changes when a Teacher is signed in on this device", async ({ page }) => {
        await open(page, { user: { id: "teacher-1", email: "teacher@moe.edu.sg" } });
        await expect(page.locator("#continueTeacherStep")).toBeVisible();
        await page.click("#studentLoginButton");
        await expect(page.locator("#startupTeacherLink")).toHaveText("Teacher Portal");
    });

    test("a student signed out by a Teacher in another tab sees the Teacher Portal link", async ({ page }) => {
        await open(page);
        await signInAsAli(page);
        await page.evaluate(async () => {
            localStorage.setItem("fake-supabase-user", JSON.stringify({ id: "teacher-1", email: "teacher@moe.edu.sg" }));
            window.fakeSupabase.rpc.student_current_profile = () => [];
            await checkStillSignedIn();
        });
        await expect(page.locator("#startupModal")).toBeVisible();
        await expect(page.locator("#startupTeacherLink")).toHaveText("Teacher Portal");
        await expect(page.locator("#studentLoginButton")).toHaveText("Student Log In");
    });

    test("switching student starts again from the Task Code", async ({ page }) => {
        await open(page);
        await signInAsAli(page);
        await page.click("#switchStudentButton");
        await expect(page.locator("#startupModal")).toBeVisible();
        await expect(page.locator("#startupTaskCode")).toHaveValue("");
        await expect(page.locator("#studentLoginButton")).toHaveText("Student Log In");
        await expect(page.locator("#startupTeacherLink")).toHaveText("Teacher Log In");
    });

    test("a Roster student with a map lands in its Task folder, not on the map", async ({ page }) => {
        const errors = await open(page);
        await signInAsAli(page);
        await expect(page.locator(".profile-history-card h2")).toHaveText("School map");
        await expect(page.locator("#studentProjectsList .student-project-card")).toHaveCount(1);
        await expect(codeBox(page)).toBeHidden();
        await expect(page.locator("#studentWorkspace")).toBeHidden();
        expect(await lookups(page)).toEqual(["MAP1"]);
        expect(errors).toEqual([]);
    });

    test("a Guest who typed a Task Code first goes straight to that Task", async ({ page }) => {
        await open(page);
        await page.fill("#startupTaskCode", "map1");
        await signInAsGuest(page);
        await expect(page.locator(".profile-history-card h2")).toHaveText("School map");
        expect(await lookups(page)).toEqual(["MAP1"]);
    });

    test("a Guest who didn't is ready to type one", async ({ page }) => {
        await open(page);
        await signInAsGuest(page);
        await expect(codeBox(page)).toBeFocused();
    });
});

for (const [way, send] of Object.entries(WAYS)) {
    test.describe(`entering another Task Code with ${way}`, () => {
        test("a Roster student opens their Task folder", async ({ page }) => {
            const errors = await open(page);
            await signInAsAli(page);
            await closeTaskFolder(page);
            await codeBox(page).fill(" map1 ");
            await send(page);
            await expect(page.locator(".profile-history-card h2")).toHaveText("School map");
            await expect(codeBox(page)).toBeHidden();
            // Once: a listener left over from an old button would ask again.
            expect(await lookups(page)).toEqual(["MAP1"]);
            expect(errors).toEqual([]);
        });

        test("a Roster student starts a new Task by choosing their Group", async ({ page }) => {
            const errors = await open(page);
            await signInAsAli(page);
            await closeTaskFolder(page);
            await codeBox(page).fill("new1");
            await send(page);
            await expect(page.locator("#groupModal")).toBeVisible();
            await expect(page.locator("#groupTaskTitle")).toHaveText("Park map");

            await page.click("#cancelGroupButton");
            await expect(codeBox(page)).toBeVisible();
            await expect(codeBox(page)).toHaveValue("");
            await expect(codeBox(page)).toBeEnabled();
            await expect(codeButton(page)).toBeEnabled();
            await expect(codeButton(page)).toHaveText("Continue");
            expect(errors).toEqual([]);
        });

        test("a Guest starts a new Task on their own", async ({ page }) => {
            const errors = await open(page);
            await signInAsGuest(page);
            await codeBox(page).fill("NEW1");
            await send(page);
            await expect(page.locator("#studentWorkspace")).toBeVisible();
            await expect(page.locator("#taskTitle")).toHaveText("Park map");
            expect(await page.evaluate(() => window.fakeSupabase.calls
                .filter(call => call.rpc === "guest_start_project")
                .map(call => call.args))).toEqual([{ p_task_code: "NEW1" }]);
            expect(errors).toEqual([]);
        });

        test("a wrong Task Code says so, and can be corrected", async ({ page }) => {
            await open(page);
            await signInAsAli(page);
            await closeTaskFolder(page);
            await codeBox(page).fill("NOPE");
            await send(page);
            await expect(taskError(page)).toHaveText("Task code not found for your class.");
            await expect(codeBox(page)).toBeEnabled();
            await expect(codeBox(page)).toHaveValue("NOPE");
            await expect(codeButton(page)).toHaveText("Continue");

            await codeBox(page).fill("MAP1");
            await send(page);
            await expect(page.locator(".profile-history-card h2")).toHaveText("School map");
        });

        test("a Guest's wrong Task Code says Guests may not be allowed", async ({ page }) => {
            await open(page);
            await signInAsGuest(page);
            await codeBox(page).fill("NOPE");
            await send(page);
            await expect(taskError(page)).toHaveText("Task code not found, or this task does not allow guest students.");
        });
    });
}

test("the Task Code box waits while a code is checked", async ({ page }) => {
    await open(page);
    await signInAsGuest(page);
    await page.evaluate(() => {
        const wait = new Promise(resolve => { window.answer = resolve; });
        const rpc = sb.rpc;
        sb.rpc = async (name, args) => {
            await wait;
            return rpc(name, args);
        };
    });
    await codeBox(page).fill("NOPE");
    await codeButton(page).click();
    await expect(codeButton(page)).toHaveText("Checking…");
    await expect(codeButton(page)).toBeDisabled();
    await expect(codeBox(page)).toBeDisabled();
    await page.evaluate(() => window.answer());
    await expect(codeButton(page)).toHaveText("Continue");
});

test("a Task Code typed while My Projects is still loading isn't wiped", async ({ page }) => {
    await open(page);
    await signInAsAli(page);
    await page.locator("#studentProjectsList .student-project-card").first().click();
    await expect(page.locator("#studentWorkspace")).toBeVisible();
    await page.evaluate(() => {
        const wait = new Promise(resolve => { window.answer = resolve; });
        const rpc = sb.rpc;
        sb.rpc = async (name, args) => {
            if (name === "student_project_history") {
                await wait;
            }
            return rpc(name, args);
        };
        window.returned = returnToStudentProfile();
    });
    await page.getByRole("button", { name: "Switch Task" }).click();
    await codeBox(page).fill("NEW1");
    await page.evaluate(async () => {
        window.answer();
        await window.returned;
    });
    await expect(codeBox(page)).toHaveValue("NEW1");
});

test.describe("choosing a Group", () => {
    const options = page => page.locator("#groupMembersList .group-member-option");

    async function askForGroup(page) {
        await signInAsAli(page);
        await closeTaskFolder(page);
        await codeBox(page).fill("NEW1");
        await codeButton(page).click();
    }

    test("lists the student's Class, with the student already chosen", async ({ page }) => {
        const errors = await open(page);
        await askForGroup(page);

        await expect(options(page)).toHaveText([/Ali\s+· You/, /Bea/]);
        await expect(options(page).nth(0).locator("input")).toBeChecked();
        await expect(options(page).nth(0).locator("input")).toBeDisabled();
        await expect(options(page).nth(1).locator("input")).not.toBeChecked();
        expect(errors).toEqual([]);
    });

    test("says why when the Class can't be loaded, and can be tried again", async ({ page }) => {
        await open(page);
        await page.evaluate(() => {
            window.fakeSupabase.errors.student_list_roster = { message: "The database is down" };
        });
        await askForGroup(page);

        await expect(page.getByText("This Task couldn't be opened. The database is down")).toBeVisible();
        await expect(page.locator("#groupModal")).toBeHidden();

        await page.evaluate(() => { window.fakeSupabase.errors = {}; });
        await page.getByRole("button", { name: "Switch Task" }).click();
        await codeBox(page).fill("NEW1");
        await codeButton(page).click();
        await expect(options(page)).toHaveCount(2);
    });
});
