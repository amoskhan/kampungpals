const { test, expect } = require("@playwright/test");
const { openApp, openProjectAsLearner } = require("./app");

/*
Drawing on a map as a student: what each change does to the map, that undo and
redo work, and what is saved. The map starts with two Landmarks, a Path, a Road
and a Hazard. arg can replace the map, the Task's tools, or make this device
View-only.
*/
const MAP = {
    shapes: [
        { id: 1, type: "rectangle", x: 300, y: 300, width: 120, height: 80, rotation: 0, fill: "#ffffff", name: "Hall", meaning: "Building" },
        { id: 2, type: "circle", x: 900, y: 300, width: 100, height: 100, rotation: 0, fill: "#ffffff", name: "Pond", meaning: "Water" }
    ],
    routes: [
        { id: 1, kind: "path", name: "Walk", colour: "#3f75a8", width: 6, points: [{ x: 100, y: 100 }, { x: 250, y: 100 }] },
        { id: 2, kind: "road", name: "Main Road", colour: "#777777", width: 20, points: [{ x: 100, y: 560 }, { x: 400, y: 560 }] }
    ],
    hazards: [{ id: 1, x: 700, y: 180, name: "Wet floor", note: "After rain" }],
    nextShapeId: 3, nextRouteId: 3, nextHazardId: 2
};

function setUp({ map, tools, viewOnly }) {
    window.saved = [];
    window.project = {
        submission_id: "map-1", task_id: "task-1", task_title: "School map", task_code: "MAP1",
        instructions: "", reference_path: null, status: "draft",
        allowed_tools: {
            move: true, shapes: true, freehand: true, path: true, road: true,
            colour: true, transform: true, layers: true, hazard: true, download: true, ...tools
        },
        updated_at: "2026-11-21T00:00:00Z", submitted_at: null,
        map_data: map,
        group_members: [{ student_name: "Ali" }]
    };
    Object.assign(window.fakeSupabase.rpc, {
        student_load_project: () => [window.project],
        claim_submission_edit_lock: () => [{ acquired: !viewOnly, holder_name: viewOnly ? "Siti" : null }],
        renew_submission_edit_lock: () => true,
        student_save_project_locked: args => {
            window.saved.push(JSON.parse(JSON.stringify(args)));
            return "draft";
        }
    });
}

async function open(page, arg = {}) {
    await page.setViewportSize({ width: 1500, height: 1000 });
    const errors = await openApp(page, setUp, { map: MAP, ...arg });
    await openProjectAsLearner(page, "map-1");
    return errors;
}

// The whole map as it would be saved, without waiting for a save.
const map = page => page.evaluate(() => {
    const { shapes, routes, hazards } = serialiseMap();
    return JSON.parse(JSON.stringify({ shapes, routes, hazards }));
});
const undoButton = page => page.locator("#undoButton");
const redoButton = page => page.locator("#redoButton");
const status = page => page.locator("#statusBar");

// The newest map sent to the database.
async function lastSaved(page) {
    await expect.poll(() => page.evaluate(() => window.saved.length), { timeout: 5000 }).toBeGreaterThan(0);
    return page.evaluate(() => {
        const { p_map_data } = window.saved.at(-1);
        return { shapes: p_map_data.shapes, routes: p_map_data.routes, hazards: p_map_data.hazards };
    });
}

// Where a spot on the map is on the screen.
async function spot(page, x, y) {
    return page.evaluate(([x, y]) => {
        const box = canvas.getBoundingClientRect();
        return {
            x: box.left + x / CANVAS_WIDTH * box.width,
            y: box.top + y / CANVAS_HEIGHT * box.height
        };
    }, [x, y]);
}

async function click(page, x, y) {
    const at = await spot(page, x, y);
    await page.mouse.click(at.x, at.y);
}

async function drag(page, ...points) {
    const [from, ...rest] = points;
    let at = await spot(page, ...from);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (const point of rest) {
        at = await spot(page, ...point);
        await page.mouse.move(at.x, at.y, { steps: 5 });
    }
    await page.mouse.up();
}

/*
Checks one change: that it is one undo step, that undo and redo go back and
forth exactly, and that each is saved. Returns the map after the change.
*/
async function oneStep(page, change, { steps = 1 } = {}) {
    const before = await map(page);
    await change();
    const after = await map(page);
    expect(after).not.toEqual(before);
    expect(await lastSaved(page)).toEqual(after);

    for (let step = 0; step < steps; step += 1) {
        await expect(undoButton(page)).toBeEnabled();
        await undoButton(page).click();
    }
    await expect(status(page)).toHaveText("Undo complete.");
    expect(await map(page)).toEqual(before);
    await expect(undoButton(page)).toBeDisabled();
    await expect.poll(() => lastSaved(page), { timeout: 5000 }).toEqual(before);

    for (let step = 0; step < steps; step += 1) {
        await redoButton(page).click();
    }
    await expect(status(page)).toHaveText("Redo complete.");
    expect(await map(page)).toEqual(after);
    await expect(redoButton(page)).toBeDisabled();
    await expect.poll(() => lastSaved(page), { timeout: 5000 }).toEqual(after);
    return after;
}

const HALL = [330, 320];
const WALK = [170, 100];

// Presses a button in the selected item's ••• menu.
async function more(page, button) {
    await page.click("#oe-enhance-context-more");
    await page.click(button);
}

test.describe("changing a Landmark's colour", () => {
    test("from the swatches can be undone", async ({ page }) => {
        const errors = await open(page);
        await click(page, ...HALL);
        const after = await oneStep(page, async () => {
            await more(page, "#colourMenuButton");
            await page.locator("#colourSwatches [data-colour]").nth(2).click();
        });
        expect(after.shapes[0].fill).not.toBe("#ffffff");
        expect(errors).toEqual([]);
    });

    test("twice from the swatches is two undo steps", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        await oneStep(page, async () => {
            await more(page, "#colourMenuButton");
            await page.locator("#colourSwatches [data-colour]").nth(2).click();
            await page.locator("#colourSwatches [data-colour]").nth(4).click();
        }, { steps: 2 });
    });
});
