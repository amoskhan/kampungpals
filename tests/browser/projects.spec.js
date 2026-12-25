const { test, expect } = require("@playwright/test");
const { openApp, openProjectAsLearner, drawLandmark } = require("./app");

/*
One Task with a Project shared by Ali and Bea. The state that tests change is
in window.world: the Project's row, who the Editor is, and the reply to an
Edit Request check.
*/
function setUp() {
    const fake = window.fakeSupabase;
    const project = {
        submission_id: "map-1",
        task_id: "task-1",
        task_title: "My school",
        task_code: "ABC123",
        instructions: "Map the canteen.",
        reference_path: null,
        allowed_tools: {},
        status: "draft",
        updated_at: "2026-11-20T00:00:00Z",
        submitted_at: null,
        map_data: { shapes: [], routes: [], hazards: [] },
        group_members: [{ student_name: "Ali" }, { student_name: "Bea" }]
    };
    const world = window.world = {
        project,
        lock: { acquired: true },
        renewed: true,
        turn: { state: "editing" },
        asked: "waiting",
        answered: "granted",
        found: { title: "My school", task_code: "ABC123", existing_submission_id: null },
        startInfo: null,
        links: null
    };
    const load = ({ p_submission_id }) => [{ ...world.project, submission_id: p_submission_id }];
    const save = ({ p_submit }) => {
        if (p_submit) {
            world.project.status = "submitted";
        }
        return p_submit ? "submitted" : "draft";
    };
    const history = () => [{ ...world.project }];
    const revision = () => [{ submission_number: 1, parent_submission_id: null, correction_submission_id: null }];

    Object.assign(fake.rpc, {
        student_load_project: load,
        guest_load_project: load,
        student_save_project_locked: save,
        guest_save_project_locked: save,
        student_project_history: history,
        guest_project_history: history,
        student_get_revision_info: revision,
        guest_get_revision_info: revision,
        student_get_task_by_code: () => [world.found],
        guest_get_task_by_code: () => [world.found],
        claim_submission_edit_lock: () => [world.lock],
        renew_submission_edit_lock: () => world.renewed,
        student_check_edit_request: () => [world.turn],
        student_ask_to_draw: () => world.asked,
        student_answer_edit_request: () => world.answered,
        guest_start_project: () => "map-new",
        student_start_group_project: () => "map-new",
        student_start_follow_on_project: () => "map-new",
        guest_start_follow_on_project: () => "map-new",
        follow_on_start_info: () => world.startInfo && [world.startInfo],
        project_task_links: () => world.links && [world.links],
        student_list_class_roster: () => [
            { id: "student-1", student_name: "Ali" },
            { id: "student-2", student_name: "Bea" }
        ]
    });

    window.alert = text => { window.said = text; };
}

const BROKEN = { message: "The database is down" };
const change = (page, changes) =>
    page.evaluate(value => { Object.assign(window.world, value); }, changes);
const fail = (page, ...names) =>
    page.evaluate(([list, error]) => {
        list.forEach(name => { window.fakeSupabase.errors[name] = error; });
    }, [names, BROKEN]);
const calls = (page, name) =>
    page.evaluate(rpc => window.fakeSupabase.calls
        .filter(call => call.rpc === rpc)
        .map(call => call.args), name);
const token = page => page.evaluate(() => EDITOR_TOKEN);
const openMap = page => page.evaluate(() => currentSubmission?.id);
const status = page => page.locator("#statusBar");
const cloud = page => page.locator("#cloudStatus");
const banner = page => page.locator("#editLockTitle");

const LEARNERS = [
    { who: "a Roster student", identity: "registered", kind: "student", id: { p_student_id: "student-1" } },
    { who: "a Guest", identity: "guest", kind: "guest", id: {} }
];

for (const { who, identity, kind, id } of LEARNERS) {
    test.describe(`${who}'s Project`, () => {
        async function open(page) {
            const errors = await openApp(page, setUp);
            await openProjectAsLearner(page, "map-1", identity);
            return errors;
        }

        test("opens, and this device becomes the Editor", async ({ page }) => {
            const errors = await open(page);

            await expect(page.locator("#taskTitle")).toHaveText("My school");
            await expect(status(page)).toHaveText("You are drawing. Your work saves automatically.");
            expect(await calls(page, `${kind}_load_project`)).toEqual([{ p_submission_id: "map-1", ...id }]);
            expect(await calls(page, "claim_submission_edit_lock")).toEqual([
                { p_submission_id: "map-1", p_editor_token: await token(page) }
            ]);
            expect(await calls(page, "follow_on_fill_empty_project")).toEqual([{ p_submission_id: "map-1" }]);
            expect(await calls(page, `${kind}_get_review`)).toContainEqual({ p_submission_id: "map-1", ...id });
            expect(errors).toEqual([]);
        });

        for (const name of [`${kind}_load_project`, "claim_submission_edit_lock"]) {
            test(`says why when it can't be opened: ${name}`, async ({ page }) => {
                await openApp(page, setUp);
                await fail(page, name);
                await openProjectAsLearner(page, "map-1", identity);

                await expect(page.locator("#studentProfilePage")).toBeVisible();
                await expect(page.locator("#studentTaskError")).toHaveText("The database is down");
            });
        }

        test("still opens when its Review and links can't be loaded", async ({ page }) => {
            await openApp(page, setUp);
            await fail(page, `${kind}_get_review`, "project_task_links", "follow_on_fill_empty_project",
                `${kind}_get_revision_info`);
            await openProjectAsLearner(page, "map-1", identity);

            await expect(status(page)).toHaveText("You are drawing. Your work saves automatically.");
        });

        test("says so when there is no such Project", async ({ page }) => {
            await openApp(page, setUp);
            await page.evaluate(name => { window.fakeSupabase.rpc[name] = () => []; }, `${kind}_load_project`);
            await openProjectAsLearner(page, "map-1", identity);

            await expect(page.locator("#studentTaskError")).toHaveText("This project could not be opened.");
        });

        test("saves what was drawn", async ({ page }) => {
            await open(page);
            await page.evaluate(() => mapState.add("hazard", { id: 1, x: 100, y: 100, name: "Wet floor" }));
            const before = (await calls(page, `${kind}_save_project_locked`)).length;
            await page.evaluate(() => saveStudentMap());

            const [saved] = (await calls(page, `${kind}_save_project_locked`)).slice(before);
            expect(saved).toEqual({
                p_submission_id: "map-1",
                ...id,
                p_map_data: await page.evaluate(() => JSON.parse(JSON.stringify(mapState.toSave()))),
                p_submit: false,
                p_editor_token: await token(page)
            });
            expect(saved.p_map_data.hazards).toHaveLength(1);
            await expect(status(page)).toHaveText("✓ Saved to your project.");
            await expect(cloud(page)).toHaveText("Saved");
        });

        test("can be handed in, which locks it", async ({ page }) => {
            await open(page);
            await page.evaluate(() => submitToTeacher());

            const saved = (await calls(page, `${kind}_save_project_locked`)).at(-1);
            expect(saved).toMatchObject({ p_submission_id: "map-1", ...id, p_submit: true, p_editor_token: await token(page) });
            await expect(status(page)).toHaveText("✓ Handed in. Your teacher can mark it now.");
            await expect(banner(page)).toHaveText("Handed in — waiting for your teacher.");
            expect(await calls(page, "claim_submission_edit_lock")).toHaveLength(1);
        });

        for (const [doing, action, words, state] of [
            ["saving", "saveStudentMap", "Save failed. Please check your connection and try again.", "Save failed"],
            ["handing in", "submitToTeacher", "Could not submit the map. Please try again.", "Submit failed"]
        ]) {
            const breakWith = (page, message) =>
                page.evaluate(([name, text]) => {
                    window.fakeSupabase.errors[name] = { message: text };
                }, [`${kind}_save_project_locked`, message]);

            test(`says so when ${doing} fails, and it can still be drawn on`, async ({ page }) => {
                await open(page);
                await breakWith(page, "The database is down");
                await page.evaluate(name => window[name](), action);

                await expect(status(page)).toHaveText(words);
                await expect(cloud(page)).toHaveText(state);
                expect(await page.evaluate(() => isStudentEditingAllowed())).toBe(true);
            });

            test(`becomes View-only when another device took over before ${doing}`, async ({ page }) => {
                await open(page);
                await breakWith(page, "EDIT_LOCK_REQUIRED");
                await page.evaluate(name => window[name](), action);

                await expect(status(page)).toHaveText("Another device has taken over editing this project.");
                expect(await page.evaluate(() => isStudentEditingAllowed())).toBe(false);
            });

            test(`locks when it was already handed in before ${doing}`, async ({ page }) => {
                await open(page);
                await breakWith(page, "PROJECT_HANDED_IN");
                await page.evaluate(() => { window.world.project.status = "submitted"; });
                await page.evaluate(name => window[name](), action);

                await expect(banner(page)).toHaveText("Handed in — waiting for your teacher.");
            });
        }

        test("a View-only device can't save or hand in", async ({ page }) => {
            await openApp(page, setUp);
            await change(page, { lock: { acquired: false, holder_name: "Bea" } });
            await openProjectAsLearner(page, "map-1", identity);

            await expect(banner(page)).toHaveText("Bea is drawing.");
            await page.evaluate(() => saveStudentMap());
            await page.evaluate(() => submitToTeacher());
            expect(await drawLandmark(page)).toBe(0);
            expect(await calls(page, `${kind}_save_project_locked`)).toEqual([]);
        });

        test("a View-only device follows the Editor's map until it is handed in", async ({ page }) => {
            await openApp(page, setUp);
            await change(page, { lock: { acquired: false, holder_name: "Bea" } });
            await openProjectAsLearner(page, "map-1", identity);

            await page.evaluate(async () => {
                Object.assign(window.world.project, {
                    updated_at: "2026-11-20T01:00:00Z",
                    map_data: { shapes: [], routes: [], hazards: [{ id: 1, x: 100, y: 100, name: "Wet floor" }] }
                });
                await followEditorMap();
            });
            expect(await page.evaluate(() => mapState.hazards.length)).toBe(1);

            await page.evaluate(async () => {
                window.world.project.status = "submitted";
                await followEditorMap();
            });
            await expect(banner(page)).toHaveText("Handed in — waiting for your teacher.");
        });

        test("the Editor's turn is renewed, and lost when it can't be", async ({ page }) => {
            await open(page);
            await page.evaluate(() => renewCurrentEditLock());
            expect(await calls(page, "renew_submission_edit_lock")).toEqual([
                { p_submission_id: "map-1", p_editor_token: await token(page) }
            ]);
            expect(await page.evaluate(() => isStudentEditingAllowed())).toBe(true);

            await change(page, { renewed: false });
            await page.evaluate(() => renewCurrentEditLock());
            await expect(status(page)).toContainText("The editing lock expired or was taken by another device.");
            expect(await page.evaluate(() => isStudentEditingAllowed())).toBe(false);
        });

        test("one failed check keeps the Editor's turn, and a second loses it", async ({ page }) => {
            await open(page);
            await fail(page, "renew_submission_edit_lock");
            await page.evaluate(() => renewCurrentEditLock());
            expect(await page.evaluate(() => isStudentEditingAllowed())).toBe(true);
            await page.evaluate(() => renewCurrentEditLock());
            await expect(status(page)).toContainText("could not confirm that this device still owns the editing lock");
        });

        test("leaving it gives up the Editor's turn", async ({ page }) => {
            await open(page);
            const editor = await token(page);
            await page.evaluate(() => returnToStudentProfile());

            await expect(page.locator("#studentProfilePage")).toBeVisible();
            expect(await calls(page, "release_submission_edit_lock")).toEqual([
                { p_submission_id: "map-1", p_editor_token: editor }
            ]);
        });

        test("leaving it works even when the turn can't be given up", async ({ page }) => {
            const errors = await open(page);
            await fail(page, "release_submission_edit_lock");
            await page.evaluate(() => returnToStudentProfile());

            await expect(page.locator("#studentProfilePage")).toBeVisible();
            expect(errors).toEqual([]);
        });

        test("My Projects says why when it can't be loaded", async ({ page }) => {
            await open(page);
            await fail(page, `${kind}_project_history`);
            await page.evaluate(() => returnToStudentProfile());

            await expect(page.locator("#studentProjectsList")).toContainText("The database is down");
            expect((await calls(page, `${kind}_project_history`)).at(-1) ?? {}).toEqual(id);
        });
    });
}

test.describe("Edit Requests in a Group", () => {
    const editor = { lock: { acquired: true }, turn: { state: "editing" } };
    const viewer = { lock: { acquired: false, holder_name: "Bea" }, turn: { state: "viewing", editor_name: "Bea" } };

    async function open(page, state) {
        await openApp(page, setUp);
        await change(page, state);
        await openProjectAsLearner(page, "map-1");
    }

    const args = async page => ({ p_submission_id: "map-1", p_editor_token: await token(page) });

    test("a View-only student asks to draw, then cancels", async ({ page }) => {
        await open(page, viewer);
        await page.click("#askToDrawButton");
        await expect(banner(page)).toHaveText("Waiting for Bea to answer…");
        expect(await calls(page, "student_ask_to_draw")).toEqual([await args(page)]);

        await page.click("#cancelEditRequestButton");
        await expect(banner(page)).toHaveText("Bea is drawing.");
        expect(await calls(page, "student_cancel_edit_request")).toEqual([await args(page)]);
    });

    test("still waits when the request can't be cancelled", async ({ page }) => {
        await open(page, viewer);
        await page.click("#askToDrawButton");
        await fail(page, "student_cancel_edit_request");
        await page.click("#cancelEditRequestButton");
        await expect(page.locator("#cancelEditRequestButton")).toBeEnabled();
        await expect(banner(page)).toHaveText("Waiting for Bea to answer…");
    });

    test("is told when someone else asked first", async ({ page }) => {
        await open(page, { ...viewer, asked: "taken" });
        await page.click("#askToDrawButton");
        await expect(page.locator("#editLockMessage")).toHaveText("Someone already asked. Wait for Bea to answer.");
    });

    test("is told when the request can't be sent", async ({ page }) => {
        await open(page, viewer);
        await fail(page, "student_ask_to_draw");
        await page.click("#askToDrawButton");
        await expect(page.locator("#editLockMessage")).toHaveText("Could not send your request. Please try again.");
    });

    test("starts drawing straight away when nobody is", async ({ page }) => {
        await open(page, { ...viewer, asked: "free" });
        await change(page, { lock: { acquired: true } });
        await page.click("#askToDrawButton");
        await expect(status(page)).toHaveText("You are drawing. Your work saves automatically.");
    });

    test("starts drawing when it becomes their turn", async ({ page }) => {
        await open(page, viewer);
        await change(page, editor);
        await page.evaluate(() => checkEditRequest());
        await expect(status(page)).toHaveText("Your turn — you're drawing now. Your work saves automatically.");
        expect(await calls(page, "student_check_edit_request")).toContainEqual(await args(page));
    });

    const incoming = { state: "incoming", requester_name: "Bea", seconds_left: 25 };

    test("the Editor saves and hands over", async ({ page }) => {
        await open(page, { ...editor, turn: incoming });
        await page.evaluate(() => checkEditRequest());
        await expect(page.locator("#editRequestPromptTitle")).toHaveText("Bea wants to draw.");
        await page.click("#handOverButton");

        await expect(status(page)).toHaveText("Bea is drawing now. Ask to draw to get a turn back.");
        expect(await calls(page, "student_answer_edit_request")).toEqual([{ ...await args(page), p_hand_over: true }]);
        expect(await calls(page, "student_save_project_locked")).not.toHaveLength(0);
        expect(await page.evaluate(() => isStudentEditingAllowed())).toBe(false);
    });

    test("the Editor says not now", async ({ page }) => {
        await open(page, { ...editor, turn: incoming, answered: "refused" });
        await page.evaluate(() => checkEditRequest());
        await page.click("#notNowButton");
        await expect(status(page)).toHaveText("You kept drawing.");
        expect(await calls(page, "student_answer_edit_request")).toEqual([{ ...await args(page), p_hand_over: false }]);
    });

    test("the Editor can try again when the answer can't be sent", async ({ page }) => {
        await open(page, { ...editor, turn: incoming });
        await fail(page, "student_answer_edit_request");
        await page.evaluate(() => checkEditRequest());
        await page.click("#notNowButton");
        await expect(status(page)).toHaveText("Could not answer. Please try again.");
        await expect(page.locator("#notNowButton")).toBeEnabled();
    });
});

test.describe("starting a Project", () => {
    async function open(page, identity, changes = {}) {
        await openApp(page, setUp);
        await change(page, changes);
        await page.evaluate(async type => {
            currentIdentityType = type;
            if (type === "guest") {
                currentGuestProfile = { guest_id: "guest-1", guest_name: "Guest", class_name: "Guest" };
            } else {
                currentStudentProfile = { student_id: "student-1", student_name: "Ali", class_name: "TG1", class_id: "class-1" };
                currentStudentRoster = [{ id: "student-1", student_name: "Ali" }, { id: "student-2", student_name: "Bea" }];
            }
            startupModal.hidden = true;
            await returnToStudentProfile();
        }, identity);
        await page.locator(".profile-start-card input[type=text]").fill("ABC123");
        await page.locator(".profile-start-card .primary-button").click();
    }

    test("a Roster student starts with their Group", async ({ page }) => {
        await open(page, "registered");
        await page.locator('#groupMembersList input[value="student-2"]').check();
        await page.click("#startGroupTaskButton");

        await expect.poll(() => openMap(page)).toBe("map-new");
        expect(await calls(page, "student_start_group_project")).toEqual([
            { p_task_code: "ABC123", p_student_id: "student-1", p_member_ids: ["student-2"] }
        ]);
    });

    test("a Roster student is told when it can't start, and can try again", async ({ page }) => {
        await open(page, "registered");
        await fail(page, "student_start_group_project");
        await page.click("#startGroupTaskButton");
        await expect(page.locator("#groupError")).toHaveText("The database is down");
        await expect(page.locator("#startGroupTaskButton")).toBeEnabled();
    });

    test("a Guest starts on their own", async ({ page }) => {
        await open(page, "guest");
        await expect.poll(() => openMap(page)).toBe("map-new");
        expect(await calls(page, "guest_start_project")).toEqual([{ p_task_code: "ABC123" }]);
    });

    test("a Guest is told when it can't start", async ({ page }) => {
        await openApp(page, setUp);
        await fail(page, "guest_start_project");
        await page.evaluate(async () => {
            currentIdentityType = "guest";
            currentGuestProfile = { guest_id: "guest-1", guest_name: "Guest", class_name: "Guest" };
            await openTaskFromCode("ABC123");
        }).catch(() => {});
        await expect.poll(() => page.evaluate(() => studentTaskError.textContent)).toBe("The database is down");
    });

    for (const [identity, name, args] of [
        ["registered", "student_start_follow_on_project", { p_task_code: "ABC123", p_student_id: "student-1", p_member_ids: [] }],
        ["guest", "guest_start_follow_on_project", { p_task_code: "ABC123" }]
    ]) {
        test(`a Follow-on Task starts from the earlier map (${identity})`, async ({ page }) => {
            await open(page, identity, {
                startInfo: { earlier_submission_id: "map-0", earlier_status: "submitted", earlier_task_title: "First map" }
            });
            await expect.poll(() => openMap(page)).toBe("map-new");
            expect(await calls(page, name)).toEqual([args]);
            expect(await calls(page, "follow_on_start_info")).toEqual([
                { p_task_code: "ABC123", p_student_id: identity === "guest" ? null : "student-1" }
            ]);
        });
    }

    test("starts as usual before the Follow-on Task step is run in the database", async ({ page }) => {
        await openApp(page, setUp);
        await page.evaluate(async () => {
            window.fakeSupabase.errors.follow_on_start_info = { code: "PGRST202", message: "no function" };
            currentIdentityType = "guest";
            currentGuestProfile = { guest_id: "guest-1", guest_name: "Guest", class_name: "Guest" };
            await openTaskFromCode("ABC123");
        });
        await expect.poll(() => openMap(page)).toBe("map-new");
    });
});

test.describe("a Follow-on Task's map", () => {
    const links = { earlier_task_title: "First map", earlier_submission_id: "map-0", next_task_code: null };

    async function open(page, identity = "registered", changes = { links }) {
        await openApp(page, setUp);
        await change(page, changes);
        await openProjectAsLearner(page, "map-1", identity);
        await expect.poll(async () => (await calls(page, "project_task_links")).length).toBe(1);
    }

    for (const { who, identity, kind, id } of LEARNERS) {
        test(`${who} can look at the earlier map and its feedback`, async ({ page }) => {
            await open(page, identity);
            await page.evaluate(name => {
                window.fakeSupabase.rpc[name] = () => [{ teacher_feedback: "Add the gate.", teacher_annotations: [] }];
            }, `${kind}_get_review`);
            await page.getByRole("button", { name: "Feedback on First map" }).click();

            await expect(page.locator("#earlierMapModal")).toBeVisible();
            await expect(page.locator("#earlierMapFeedback")).toContainText("Add the gate.");
            expect((await calls(page, `${kind}_load_project`)).at(-1)).toEqual({ p_submission_id: "map-0", ...id });
            expect(await calls(page, "project_task_links")).toEqual([{ p_submission_ids: ["map-1"] }]);
        });
    }

    test("a student adds a groupmate, or is told why not", async ({ page }) => {
        await open(page);
        await page.evaluate(() => {
            window.fakeSupabase.rpc.student_list_follow_on_free = () => [{ student_id: "student-3", student_name: "Cam" }];
        });
        await page.getByRole("button", { name: "Add a groupmate" }).click();
        await page.getByLabel("Cam").check();
        expect(await calls(page, "student_list_follow_on_free")).toEqual([
            { p_task_code: "ABC123", p_student_id: "student-1" }
        ]);

        await fail(page, "student_add_groupmate");
        await page.click("#confirmAddGroupmateButton");
        await expect(page.locator("#addGroupmateError")).toHaveText("The database is down");

        await page.evaluate(() => { delete window.fakeSupabase.errors.student_add_groupmate; });
        await page.click("#confirmAddGroupmateButton");
        await expect(page.locator("#addGroupmateModal")).toBeHidden();
        expect((await calls(page, "student_add_groupmate")).at(-1)).toEqual(
            { p_submission_id: "map-1", p_student_id: "student-1", p_new_member_id: "student-3" }
        );
    });
});

for (const { who, identity, kind, id } of LEARNERS) {
    test.describe(`${who}'s Revised Map`, () => {
        async function open(page) {
            await openApp(page, setUp);
            await page.evaluate(name => {
                window.world.project.status = "submitted";
                Object.assign(window.fakeSupabase.rpc, {
                    [`${name}_get_review`]: ({ p_submission_id }) => p_submission_id === "map-1"
                        ? [{ teacher_feedback: "Add the gate.", teacher_annotations: [] }]
                        : null,
                    review_verdict: () => "returned",
                    task_has_follow_on: () => false,
                    [`${name}_start_corrections`]: () => "map-2"
                });
            }, kind);
            await openProjectAsLearner(page, "map-1", identity);
            await expect(page.getByRole("button", { name: "Start Corrections" })).toBeVisible();
        }

        test("is started from the Returned map", async ({ page }) => {
            await open(page);
            await page.getByRole("button", { name: "Start Corrections" }).click();
            await expect.poll(() => openMap(page)).toBe("map-2");
            expect(await calls(page, `${kind}_start_corrections`)).toEqual([{ p_submission_id: "map-1", ...id }]);
            expect(await calls(page, `${kind}_get_revision_info`)).toContainEqual({ p_submission_id: "map-1", ...id });
            expect(await calls(page, "review_verdict")).toContainEqual({ p_submission_id: "map-1" });
            expect(await calls(page, "task_has_follow_on")).toContainEqual({ p_submission_id: "map-1" });
        });

        test("says why when it can't be started", async ({ page }) => {
            await open(page);
            await fail(page, `${kind}_start_corrections`);
            await page.getByRole("button", { name: "Start Corrections" }).click();
            await expect.poll(() => page.evaluate(() => window.said)).toBe("The database is down");
            await expect(page.getByRole("button", { name: "Start Corrections" })).toBeEnabled();
        });
    });
}
