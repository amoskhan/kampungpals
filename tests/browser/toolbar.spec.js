const { test, expect } = require("@playwright/test");
const { openApp, openProjectAsLearner } = require("./app");

// A map with one Landmark, one Path, one Road and one Hazard. tools is what
// the Task has switched off.
function setUp(tools) {
    const all = {
        move: true, shapes: true, freehand: true, path: true, road: true,
        colour: true, transform: true, layers: true, hazard: true, download: true
    };
    Object.assign(window.fakeSupabase.rpc, {
        student_load_project: () => [{
            submission_id: "map-1", task_id: "task-1", task_title: "School map", task_code: "MAP1",
            instructions: "", reference_path: null, allowed_tools: { ...all, ...tools }, status: "draft",
            updated_at: "2026-11-21T00:00:00Z", submitted_at: null,
            map_data: {
                shapes: [{ id: 1, type: "rectangle", x: 300, y: 300, width: 120, height: 80, rotation: 0, fill: "#ffffff", name: "Hall" }],
                routes: [
                    { id: 1, kind: "path", name: "Walk", width: 6, points: [{ x: 100, y: 100 }, { x: 200, y: 100 }] },
                    { id: 2, kind: "road", name: "Main Road", width: 20, points: [{ x: 100, y: 500 }, { x: 400, y: 500 }] }
                ],
                hazards: [{ id: 1, x: 600, y: 200, name: "Wet floor" }]
            },
            group_members: [{ student_name: "Ali" }]
        }],
        claim_submission_edit_lock: () => [{ acquired: true }],
        renew_submission_edit_lock: () => true,
        student_save_project_locked: () => "draft"
    });
}

async function open(page, tools = {}) {
    const errors = await openApp(page, setUp, tools);
    await openProjectAsLearner(page, "map-1");
    return errors;
}

const visible = (page, scope) =>
    page.evaluate(selector =>
        [...document.querySelectorAll(`${selector} button`)]
            .filter(button => !button.hidden)
            .map(button => button.getAttribute("aria-label") || button.textContent.trim().replace(/\s+/g, " ")), scope);

const mainTools = page =>
    page.evaluate(() => ({
        add: !shapeMenuButton.hidden,
        draw: ![...floatingToolbar.children][2].hidden,
        symbols: !shapeFlyout.querySelector(".shape-grid").hidden,
        hazard: !hazardTool.hidden,
        freehand: !freehandTool.hidden,
        path: !pathMenuButton.hidden,
        road: !roadMenuButton.hidden
    }));
const EVERYTHING = { add: true, draw: true, symbols: true, hazard: true, freehand: true, path: true, road: true };

test("shows every tool the Task allows", async ({ page }) => {
    const errors = await open(page);
    expect(await mainTools(page)).toEqual(EVERYTHING);
    expect(await page.locator("#floatingToolbar > button").count()).toBe(6);
    expect(errors).toEqual([]);
});

for (const [off, expected] of [
    [["shapes"], { symbols: false }],
    [["hazard"], { hazard: false }],
    [["shapes", "hazard"], { add: false, symbols: false, hazard: false }],
    [["path"], { path: false }],
    [["freehand", "path", "road"], { draw: false, freehand: false, path: false, road: false }]
]) {
    test(`hides what the Task has switched off: ${off.join(", ")}`, async ({ page }) => {
        await open(page, Object.fromEntries(off.map(name => [name, false])));
        expect(await mainTools(page)).toEqual({ ...EVERYTHING, ...expected });
    });
}

for (const [tool, lit] of [
    ["select", ["selectTool"]],
    ["rectangle", ["shapeMenuButton"]],
    ["hazard", ["shapeMenuButton", "hazardTool"]],
    ["freehand", ["draw", "freehandTool"]],
    ["path", ["draw", "pathMenuButton"]],
    ["road", ["draw", "roadMenuButton"]]
]) {
    test(`highlights the tool in use: ${tool}`, async ({ page }) => {
        await open(page);
        const found = await page.evaluate(name => {
            setTool(name);
            const buttons = {
                selectTool, shapeMenuButton, hazardTool, freehandTool, pathMenuButton, roadMenuButton,
                draw: floatingToolbar.children[2]
            };
            return Object.keys(buttons).filter(key => buttons[key].classList.contains("active"));
        }, tool);
        expect(found.sort()).toEqual([...lit].sort());
    });
}

const bar = page => page.locator("#oe-enhance-context-toolbar");
const choose = (page, kind, id) =>
    page.evaluate(([type, key]) => {
        mapState.select(type, key);
        renderAll();
    }, [kind, id]);

test("the toolbar for a selected item is hidden until one is chosen", async ({ page }) => {
    await open(page);
    await expect(bar(page)).toBeHidden();
    await choose(page, "shape", 1);
    await expect(bar(page)).toBeVisible();
    await page.evaluate(() => { mapState.selectNothing(); renderAll(); });
    await expect(bar(page)).toBeHidden();
});

for (const [name, kind, id, tools, buttons, more] of [
    ["a Landmark", "shape", 1, {}, ["Edit", "Copy selected item", "Rotate and resize", "More selected item actions"], ["Colour selected landmark", "Send selected landmark to back", "Bring selected landmark to front", "Delete selected"]],
    ["a Path", "route", 1, {}, ["Edit", "Copy selected item", "Extend selected path or road", "Resize selected path or road", "More selected item actions"], ["Delete selected"]],
    ["a Road", "route", 2, {}, ["Edit", "Copy selected item", "Extend selected path or road", "Resize selected path or road", "More selected item actions"], ["Delete selected"]],
    ["a Hazard", "hazard", 1, {}, ["Edit", "Copy selected item", "More selected item actions"], ["Delete selected"]],
    ["a Landmark, with colour, layers and resizing off", "shape", 1, { colour: false, layers: false, transform: false }, ["Edit", "Copy selected item", "More selected item actions"], ["Delete selected"]],
    ["a Path, with Paths off", "route", 1, { path: false }, ["Edit", "Copy selected item", "More selected item actions"], ["Delete selected"]]
]) {
    test(`offers the right actions for ${name}`, async ({ page }) => {
        await open(page, tools);
        await choose(page, kind, id);
        const clean = list => list.map(text => text.replace(/^\W+/, ""));
        expect(clean(await visible(page, "#oe-enhance-context-toolbar"))).toEqual(buttons);
        expect(clean(await visible(page, "#oe-enhance-context-flyout")).filter(text => text && text !== "×")).toEqual(more);
    });
}

test("offers Paste once something is copied, and pastes it", async ({ page }) => {
    await open(page);
    await choose(page, "hazard", 1);
    await page.getByRole("button", { name: "Copy selected item" }).click();
    await page.getByRole("button", { name: "Paste copied item" }).click();
    expect(await page.evaluate(() => mapState.hazards.length)).toBe(2);
});

test("offers no actions on a View-only device", async ({ page }) => {
    await open(page);
    await choose(page, "shape", 1);
    await page.evaluate(() => { handleLostEditLock("Bea is drawing."); renderAll(); });
    await expect(bar(page)).toBeHidden();
    await expect(page.locator("#floatingToolbar")).toBeHidden();
});

test("the toolbar is ready before a map is opened", async ({ page }) => {
    const errors = await openApp(page, setUp, {});
    expect(await page.evaluate(() => selectTool.classList.contains("active"))).toBe(true);
    await expect(page.locator("#studentLoginButton")).toBeVisible();
    await expect(page.locator("#cloudStatus")).toHaveText("Ready");
    expect(errors).toEqual([]);
});
