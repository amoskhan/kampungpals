const { test, expect } = require("@playwright/test");
const { openApp } = require("./app");

const TEACHER = { id: "teacher-1", email: "amos.tan@moe.edu.sg" };
const STUDENT_SESSION = { id: "anonymous-user", is_anonymous: true };

/*
A Task with two students on its Roster. arg.user is who is already signed in,
arg.guest the Guest this device remembers, arg.errors the calls that fail,
arg.teacherName the saved Teacher Name, and arg.google is true on the way
back from Google.
*/
function setUp(arg) {
    const fake = window.fakeSupabase;
    const ali = { student_id: "student-1", student_name: "Ali", class_name: "TG1", register_no: 1 };
    const bea = { student_id: "student-2", student_name: "Bea", class_name: "TG1", register_no: 2 };
    let guest = arg.guest || null;

    fake.user = arg.user || null;
    fake.errors = arg.errors || {};
    fake.tables.teacher_profiles = arg.teacherName
        ? [{ id: "teacher-1", display_name: arg.teacherName }]
        : [];

    if (arg.google && !sessionStorage.getItem("test-returned")) {
        sessionStorage.setItem("test-returned", "1");
        sessionStorage.setItem("oeMapMakerGoogleSignInV1", "1");
    }

    Object.assign(fake.rpc, {
        student_list_task_roster: ({ p_code }) => p_code === "MAP1" ? [ali, bea] : [],
        student_select_profile: ({ p_student_id }) => [ali, bea].filter(s => s.student_id === p_student_id),
        student_current_profile: () => [ali],
        student_project_history: () => [],
        guest_project_history: () => [],
        guest_current_profile: () => guest ? [guest] : [],
        guest_create_profile: ({ p_guest_name }) => {
            guest = { guest_id: "guest-1", guest_name: p_guest_name, guest_code: "4821" };
            return [guest];
        }
    });
}

const calls = page => page.evaluate(() => window.fakeSupabase.calls);
const callNames = async page =>
    (await calls(page)).map(call => call.rpc || call.auth || `${call.op} ${call.table}`);
const forgetCalls = page =>
    page.evaluate(() => { window.fakeSupabase.calls.length = 0; });

// The app is ready once it knows whether this device has a session.
async function open(page, arg = {}) {
    const errors = await openApp(page, setUp, arg);
    await expect(page.locator("#startupModal")).toBeVisible();
    await page.waitForLoadState("networkidle");
    return errors;
}

async function findNames(page, code = "MAP1") {
    await page.fill("#startupTaskCode", code);
    await page.click("#studentLoginButton");
}

async function chooseName(page, name) {
    await page.selectOption("#startupStudentSelect", { label: name });
    await page.click("#studentLoginButton");
}

async function openTeacherSignIn(page) {
    await page.click("#startupTeacherLink");
    await page.fill("#teacherEmail", ` ${TEACHER.email} `);
    await page.fill("#teacherPassword", "secret");
}

test.describe("a Roster student", () => {
    test("signs in with a Task Code and their name", async ({ page }) => {
        const errors = await open(page);
        await findNames(page, "map1");
        await expect(page.locator("#startupStudentSelect option")).toHaveText([
            "Choose your name", "1 · Ali", "2 · Bea"
        ]);
        await chooseName(page, "2 · Bea");

        await expect(page.locator("#studentProfilePage")).toBeVisible();
        await expect(page.locator("#profileStudentName")).toHaveText("Bea");
        await expect(page.locator("#profileClassName")).toHaveText("TG1");

        const made = await calls(page);
        expect(made.find(call => call.rpc === "student_list_task_roster").args).toEqual({ p_code: "MAP1" });
        expect(made.find(call => call.rpc === "student_select_profile").args).toEqual({ p_student_id: "student-2" });
        expect(made.filter(call => call.auth === "signInAnonymously")).toHaveLength(1);
        expect(errors).toEqual([]);
    });

    test("keeps this device's session when there is one", async ({ page }) => {
        await open(page, { user: STUDENT_SESSION });
        await findNames(page);
        await chooseName(page, "1 · Ali");
        await expect(page.locator("#profileStudentName")).toHaveText("Ali");

        const names = await callNames(page);
        expect(names).not.toContain("signInAnonymously");
        expect(names).not.toContain("signOut");
    });

    test("gets a new session when the remembered one no longer exists", async ({ page }) => {
        await open(page, {
            user: STUDENT_SESSION,
            errors: { getUser: { status: 403, message: "User not found" } }
        });

        const auth = (await calls(page)).filter(call => call.auth && call.auth !== "getSession");
        expect(auth.slice(0, 3)).toEqual([
            { auth: "getUser" },
            { auth: "signOut", args: { scope: "local" } },
            { auth: "signInAnonymously" }
        ]);
    });

    test("keeps their session when it can't be checked", async ({ page }) => {
        await open(page, {
            user: STUDENT_SESSION,
            errors: { getUser: { status: 503, message: "Unavailable" } }
        });
        expect(await callNames(page)).not.toContain("signInAnonymously");
    });

    test("isn't mixed up with a Guest who used this device", async ({ page }) => {
        await open(page, {
            user: STUDENT_SESSION,
            guest: { guest_id: "guest-1", guest_name: "Sam", guest_code: "4821" }
        });
        await findNames(page);
        await forgetCalls(page);
        await chooseName(page, "1 · Ali");
        await expect(page.locator("#profileStudentName")).toHaveText("Ali");

        const names = await callNames(page);
        expect(names.slice(names.indexOf("guest_current_profile"), names.indexOf("student_select_profile") + 1)).toEqual([
            "guest_current_profile", "signOut", "signInAnonymously", "student_select_profile"
        ]);
    });

    test("is signed in again if their session pointed at a deleted user", async ({ page }) => {
        await open(page);
        await findNames(page);
        await page.evaluate(() => {
            const replies = [{ code: "23503", message: "Foreign key" }, null];
            window.fakeSupabase.errors.student_select_profile = () => replies.shift();
        });
        await forgetCalls(page);
        await chooseName(page, "1 · Ali");
        await expect(page.locator("#profileStudentName")).toHaveText("Ali");

        expect((await callNames(page)).filter(name => /signOut|signInAnonymously|select_profile/.test(name))).toEqual([
            "student_select_profile", "signOut", "signInAnonymously", "student_select_profile"
        ]);
    });

    test("gets a new session if theirs ended while the page was open", async ({ page }) => {
        await open(page);
        await page.evaluate(() => localStorage.removeItem("fake-supabase-user"));
        await forgetCalls(page);
        await findNames(page);
        await expect(page.locator("#startupNameStep")).toBeVisible();
        expect((await callNames(page)).slice(0, 3)).toEqual([
            "getSession", "signInAnonymously", "student_list_task_roster"
        ]);
    });

    test("is told when a Task Code has no names", async ({ page }) => {
        await open(page);
        await findNames(page, "NOPE");
        await expect(page.locator("#startupError")).toHaveText(
            "No names found for this code. Check the code with your teacher — your class may not be open yet."
        );
        await expect(page.locator("#startupNameStep")).toBeHidden();
    });

    test("is told when their name can't be opened", async ({ page }) => {
        await open(page, { errors: { student_select_profile: { message: "This name is not on the list." } } });
        await findNames(page);
        await chooseName(page, "1 · Ali");
        await expect(page.locator("#startupError")).toHaveText("This name is not on the list.");
        await expect(page.locator("#studentProfilePage")).toBeHidden();
        await expect(page.locator("#studentLoginButton")).toBeEnabled();
    });

    test("is told when the Task Code can't be checked", async ({ page }) => {
        await open(page, { errors: { student_list_task_roster: { message: "The server is busy." } } });
        await findNames(page);
        await expect(page.locator("#startupError")).toHaveText("The server is busy.");
    });

    test("is signed out when they sign in on another device", async ({ page }) => {
        await open(page);
        await findNames(page);
        await chooseName(page, "1 · Ali");
        await expect(page.locator("#studentProfilePage")).toBeVisible();

        await page.evaluate(() => checkStillSignedIn());
        await expect(page.locator("#studentProfilePage")).toBeVisible();

        await page.evaluate(async () => {
            window.fakeSupabase.rpc.student_current_profile = () => [];
            await checkStillSignedIn();
        });
        await expect(page.locator("#studentProfilePage")).toBeHidden();
        await expect(page.locator("#startupModal")).toBeVisible();
    });
});

test.describe("a Guest", () => {
    async function createGuest(page) {
        await page.click("#openGuestButton");
        await page.fill("#guestNameInput", "  Sam   Lee ");
        await page.click("#createGuestButton");
    }

    test("signs in by typing a name, always with a new session", async ({ page }) => {
        const errors = await open(page, { user: STUDENT_SESSION });
        await forgetCalls(page);
        await createGuest(page);

        await expect(page.locator("#profileStudentName")).toHaveText("Sam Lee");
        await expect(page.locator("#profileClassName")).toHaveText("Guest · G-4821");
        expect((await callNames(page)).slice(0, 3)).toEqual([
            "signOut", "signInAnonymously", "guest_create_profile"
        ]);
        expect(errors).toEqual([]);
    });

    test("still gets a new session when signing out online fails", async ({ page }) => {
        await open(page, { user: STUDENT_SESSION, errors: { signOut: { message: "Offline" } } });
        await forgetCalls(page);
        await createGuest(page);
        await expect(page.locator("#profileStudentName")).toHaveText("Sam Lee");
        expect((await calls(page)).slice(0, 3)).toEqual([
            { auth: "signOut" },
            { auth: "signOut", args: { scope: "local" } },
            { auth: "signInAnonymously" }
        ]);
    });

    test("can carry on as the Guest this device remembers", async ({ page }) => {
        await open(page, {
            user: STUDENT_SESSION,
            guest: { guest_id: "guest-1", guest_name: "Sam", guest_code: "4821" }
        });
        await expect(page.locator("#resumeGuestButton")).toHaveText("Continue Guest: Sam · G-4821");
        await page.click("#resumeGuestButton");
        await expect(page.locator("#profileStudentName")).toHaveText("Sam");
        expect(await callNames(page)).not.toContain("signInAnonymously");
    });

    test("is told when the Guest it remembers has gone", async ({ page }) => {
        await open(page, {
            user: STUDENT_SESSION,
            guest: { guest_id: "guest-1", guest_name: "Sam", guest_code: "4821" }
        });
        await page.evaluate(() => { window.fakeSupabase.rpc.guest_current_profile = () => []; });
        await page.click("#resumeGuestButton");
        await expect(page.locator("#startupError")).toHaveText(
            "This guest session is no longer available. Create a new guest account."
        );
    });

    test("is told when their account can't be created", async ({ page }) => {
        await open(page, { errors: { guest_create_profile: { message: "Too many Guests." } } });
        await createGuest(page);
        await expect(page.locator("#guestError")).toHaveText("Too many Guests.");
        await expect(page.locator("#createGuestButton")).toBeEnabled();
    });
});

test.describe("a Teacher", () => {
    test("signs in by email and chooses a Teacher Name the first time", async ({ page }) => {
        const errors = await open(page);
        await openTeacherSignIn(page);
        await forgetCalls(page);
        await page.click("#teacherLoginButton");

        await expect(page.locator("#teacherNameInput")).toHaveValue("Amos Tan");
        expect((await calls(page)).slice(0, 3)).toEqual([
            { auth: "signOut" },
            { auth: "signInWithPassword", args: { email: TEACHER.email, password: "secret" } },
            {
                table: "teacher_profiles",
                op: "upsert",
                payload: { id: TEACHER.id },
                // An existing Teacher Name is left alone.
                options: { onConflict: "id", ignoreDuplicates: true }
            }
        ]);

        await page.fill("#teacherNameInput", "Amos");
        await page.click("#saveTeacherNameButton");
        await expect(page.locator("#teacherDashboard")).toBeVisible();
        await expect(page.locator("#roleIndicatorDetail")).toHaveText("Amos");
        expect(await page.evaluate(() => window.fakeSupabase.tables.teacher_profiles[0])).toMatchObject({
            id: TEACHER.id, display_name: "Amos"
        });
        expect(errors).toEqual([]);
    });

    test("isn't asked for a Teacher Name again", async ({ page }) => {
        await open(page, { teacherName: "Amos" });
        await openTeacherSignIn(page);
        await page.click("#teacherLoginButton");
        await expect(page.locator("#teacherDashboard")).toBeVisible();
        await expect(page.locator("#teacherNameModal")).toBeHidden();
    });

    test("is told when the password is wrong", async ({ page }) => {
        await open(page, { errors: { signInWithPassword: { message: "Invalid login credentials" } } });
        await openTeacherSignIn(page);
        await page.click("#teacherLoginButton");
        await expect(page.locator("#teacherLoginError")).toHaveText("Invalid login credentials");
        await expect(page.locator("#teacherLoginButton")).toBeEnabled();
        await expect(page.locator("#teacherDashboard")).toBeHidden();
    });

    test("is told when their profile can't be read", async ({ page }) => {
        await open(page, { errors: { teacher_profiles: { message: "No access to profiles." } } });
        await openTeacherSignIn(page);
        await page.click("#teacherLoginButton");
        await expect(page.locator("#teacherLoginError")).toHaveText("No access to profiles.");
    });

    test("is told when their Teacher Name can't be saved", async ({ page }) => {
        await open(page);
        await openTeacherSignIn(page);
        await page.click("#teacherLoginButton");
        await expect(page.locator("#teacherNameModal")).toBeVisible();
        await page.evaluate(() => { window.fakeSupabase.errors.teacher_profiles = { message: "No" }; });
        await page.click("#saveTeacherNameButton");
        await expect(page.locator("#teacherNameError")).toHaveText("Could not save your name. Please try again.");
    });

    test("can carry on after a reload, and sign out", async ({ page }) => {
        await open(page, { user: TEACHER, teacherName: "Amos" });
        await expect(page.locator("#continueTeacherButton")).toHaveText("Continue as Amos");
        expect(await callNames(page)).not.toContain("signInAnonymously");
        await page.click("#continueTeacherButton");
        await expect(page.locator("#teacherDashboard")).toBeVisible();

        await Promise.all([
            page.waitForEvent("load"),
            page.click("#teacherSignOutButton")
        ]);
        await expect(page.locator("#startupModal")).toBeVisible();
        await expect.poll(() => callNames(page)).toContain("signInAnonymously");
        await expect(page.locator("#continueTeacherStep")).toBeHidden();
    });

    test("is sent to Google and asked which account to use", async ({ page }) => {
        await open(page);
        await page.click("#startupTeacherLink");
        await forgetCalls(page);
        await page.click("#teacherGoogleButton");
        await expect.poll(() => calls(page)).toEqual([
            { auth: "signOut" },
            {
                auth: "signInWithOAuth",
                args: {
                    provider: "google",
                    options: {
                        redirectTo: "http://kampungpals.test/",
                        queryParams: { prompt: "select_account" }
                    }
                }
            }
        ]);
    });

    test("is told when Google sign-in can't start", async ({ page }) => {
        await open(page, { errors: { signInWithOAuth: { message: "Google is switched off." } } });
        await page.click("#startupTeacherLink");
        await page.click("#teacherGoogleButton");
        await expect(page.locator("#teacherLoginError")).toHaveText("Google is switched off.");
        await expect(page.locator("#teacherGoogleButton")).toBeEnabled();
    });

    test("goes straight in on the way back from Google", async ({ page }) => {
        await openApp(page, setUp, { user: TEACHER, teacherName: "Amos", google: true });
        await expect(page.locator("#teacherDashboard")).toBeVisible();
    });

    test("is told when Google sign-in didn't finish", async ({ page }) => {
        await openApp(page, setUp, { google: true });
        await expect(page.locator("#teacherLoginError")).toHaveText(
            "Google sign-in did not finish. Please try again, or use your email and password."
        );
    });
});
